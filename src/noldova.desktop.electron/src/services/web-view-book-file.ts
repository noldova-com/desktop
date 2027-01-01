/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import "@noldova/context.core";
import { FolderCreation } from "@noldova/desktop.runtime";

import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";

export class WebViewBookFile {
  private readonly file: string | null;
  private readonly take: (text: string) => void;
  private readonly format: () => string | null;
  private readonly noteUnread: (error: unknown) => void;
  private readonly noteUnsaved: (error: unknown) => void;
  private loading: Promise<void> | null = null;
  private work: Promise<unknown> = Promise.resolve();
  private isUnread: boolean = false;
  private isMalformed: boolean = false;

  public constructor(file: string | null, take: (text: string) => void, format: () => string | null, noteUnread: (error: unknown) => void, noteUnsaved: (error: unknown) => void) {
    this.file = file;
    this.take = take;
    this.format = format;
    this.noteUnread = noteUnread;
    this.noteUnsaved = noteUnsaved;
  }

  public get isKnown(): boolean {
    return !this.isUnread && !this.isMalformed;
  }

  public loadAsync(): Promise<void> {
    this.loading ??= this.readAsync();
    return this.loading;
  }

  public replace(): void {
    this.isUnread = false;
    this.isMalformed = false;
  }

  public saveAsync(): Promise<boolean> {
    const file = this.file;
    if (Object.isNull(file))
      return Promise.resolve(true);
    const saved = this.work.then(() => this.saveReadAsync(file)).catch((error: unknown) => {
      this.noteUnsaved(error);
      return false;
    });
    this.work = saved;
    return saved;
  }

  private async readAsync(): Promise<void> {
    const text = Object.isNull(this.file) ? null : await this.readTextAsync(this.file);
    if (Object.isNull(text))
      return;
    try {
      this.take(text);
    }
    catch (error) {
      this.isMalformed = true;
      this.noteUnread(error);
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
        this.noteUnread(error);
      }
      return null;
    }
  }

  private async saveReadAsync(file: string): Promise<boolean> {
    if (this.isUnread)
      await this.loadAsync();
    if (!this.isUnread)
      await WebViewBookFile.writeAsync(file, this.format());
    return !this.isUnread;
  }

  private static async writeAsync(file: string, text: string | null): Promise<void> {
    if (Object.isNull(text)) {
      await rm(file, { force: true });
      return;
    }
    const temporary = `${file}${Resources.temporarySuffix}`;
    await FolderCreation.createAsync(dirname(file));
    await writeFile(temporary, text, { mode: Resources.stagedFileMode });
    await rename(temporary, file);
  }
}
