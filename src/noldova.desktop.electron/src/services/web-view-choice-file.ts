/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { FolderCreation } from "@noldova/desktop.runtime";

import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";

export class WebViewChoiceFile<TChoice> {
  private readonly folder: string | null;
  private readonly name: string;
  private readonly field: string;
  private readonly read: (value: JsonObject, path: string) => TChoice;
  private readonly write: (choice: TChoice) => JsonObject;
  private readonly formatKey: (choice: TChoice) => string;
  private readonly isKept: (choice: TChoice) => boolean;
  private readonly noteUnread: (error: string) => void;
  private readonly noteUnsaved: (error: string) => void;
  private readonly choices: Map<string, TChoice> = new Map();
  private readonly decided: Set<string> = new Set();
  private removals: readonly ((choice: TChoice) => boolean)[] = [];
  private loading: Promise<void> | null = null;
  private work: Promise<unknown> = Promise.resolve();
  private isUnread: boolean = false;

  public constructor(folder: string | null, name: string, field: string, read: (value: JsonObject, path: string) => TChoice, write: (choice: TChoice) => JsonObject,
    formatKey: (choice: TChoice) => string, isKept: (choice: TChoice) => boolean, noteUnread: (error: string) => void, noteUnsaved: (error: string) => void) {
    this.folder = folder;
    this.name = name;
    this.field = field;
    this.read = read;
    this.write = write;
    this.formatKey = formatKey;
    this.isKept = isKept;
    this.noteUnread = noteUnread;
    this.noteUnsaved = noteUnsaved;
  }

  public get all(): readonly TChoice[] {
    return [...this.choices.values()];
  }

  public loadAsync(): Promise<void> {
    this.loading ??= this.readAsync();
    return this.loading;
  }

  public find(key: string): TChoice | null {
    return this.choices.get(key) ?? null;
  }

  public changeAsync(kept: readonly TChoice[], dropped: readonly string[]): Promise<boolean> {
    for (const key of dropped) {
      this.decided.add(key);
      this.choices.delete(key);
    }
    for (const choice of kept) {
      const key = this.formatKey(choice);
      this.decided.add(key);
      this.choices.set(key, choice);
    }
    return this.saveAsync();
  }

  public removeAsync(isRemoved: (choice: TChoice) => boolean): Promise<boolean> {
    this.remove(isRemoved);
    return this.saveAsync();
  }

  public clearAsync(): Promise<boolean> {
    this.remove(() => true);
    this.isUnread = false;
    return this.saveAsync();
  }

  private remove(isRemoved: (choice: TChoice) => boolean): void {
    this.removals = [...this.removals, isRemoved];
    for (const [key, choice] of this.choices)
      if (isRemoved(choice))
        this.choices.delete(key);
  }

  private take(choice: TChoice): void {
    const key = this.formatKey(choice);
    if (this.decided.has(key))
      return;
    if (this.isKept(choice) && !this.removals.some(t => t(choice)))
      this.choices.set(key, choice);
    else
      this.choices.delete(key);
  }

  private async readAsync(): Promise<void> {
    if (Object.isNull(this.folder))
      return;
    const text = await this.readTextAsync(join(this.folder, this.name));
    if (Object.isNull(text))
      return;
    try {
      for (const choice of JsonReader.parse(text).readObjectArray(this.field).map(t => this.read(t.toJson(), t.path)))
        this.take(choice);
    }
    catch (error) {
      this.noteUnread(String(error));
    }
  }

  private async readTextAsync(file: string): Promise<string | null> {
    try {
      const text = await readFile(file, Resources.textEncoding);
      this.isUnread = false;
      return text;
    }
    catch (error) {
      this.isUnread = !ErrorCode.isOneOf(error, [Resources.missingErrorCode]);
      if (this.isUnread) {
        this.loading = null;
        this.noteUnread(String(error));
      }
      return null;
    }
  }

  private saveAsync(): Promise<boolean> {
    const folder = this.folder;
    if (Object.isNull(folder))
      return Promise.resolve(true);
    const saved = this.work.then(() => this.saveReadAsync(folder)).catch((error: unknown) => {
      this.noteUnsaved(String(error));
      return false;
    });
    this.work = saved;
    return saved;
  }

  private async saveReadAsync(folder: string): Promise<boolean> {
    if (this.isUnread)
      await this.loadAsync();
    if (!this.isUnread)
      await this.writeAsync(folder);
    return !this.isUnread;
  }

  private async writeAsync(folder: string): Promise<void> {
    const file = join(folder, this.name);
    if (this.choices.size === 0) {
      await rm(file, { force: true });
      return;
    }
    const temporary = `${file}${Resources.temporarySuffix}`;
    await FolderCreation.createAsync(folder);
    await writeFile(temporary, JSON.stringify({ [this.field]: this.all.map(t => this.write(t)) }), { mode: Resources.stagedFileMode });
    await rename(temporary, file);
  }
}
