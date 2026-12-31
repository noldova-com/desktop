/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { Resources } from "../resources.js";

export class WindowList {
  private readonly store: IDeviceFileStore;
  private readonly log: (text: string) => void;
  private readonly isKept: boolean;
  private keys: string[] = [Resources.mainWindow];
  private saved: readonly string[] = [];
  private writing: Promise<void> = Promise.resolve();
  private isUnreadValue: boolean = false;
  private readonly removed: Set<string> = new Set();

  public constructor(store: IDeviceFileStore, log: (text: string) => void, isKept: boolean) {
    this.store = store;
    this.log = log;
    this.isKept = isKept;
  }

  public get all(): readonly string[] {
    return this.keys.length === 0 ? [Resources.mainWindow] : [...this.keys];
  }

  public get isUnread(): boolean {
    return this.isUnreadValue;
  }

  public get lastKey(): string {
    return this.keys.at(-1) ?? Resources.mainWindow;
  }

  public static createKey(): string {
    return `${Resources.newWindowPrefix}${randomUUID()}`;
  }

  public async readAsync(): Promise<readonly string[]> {
    if (!this.isKept)
      return this.all;
    try {
      this.keys = await this.loadAsync();
      this.saved = this.keys;
    }
    catch (error) {
      this.isUnreadValue = true;
      this.log(Resources.formatWindowListUnreadable(String(error)));
    }
    return this.all;
  }

  public add(key: string): void {
    this.removed.delete(key);
    this.keep([...this.keys.filter(t => t !== key), key]);
  }

  public focus(key: string): void {
    if (this.keys.at(-1) !== key)
      this.add(key);
  }

  public remove(key: string): void {
    if (this.isUnreadValue)
      this.removed.add(key);
    this.keep(this.keys.filter(t => t !== key));
  }

  public async isSavedAsync(key: string): Promise<boolean> {
    await this.writing;
    if (this.isKept && !this.saved.includes(key) && this.keys.includes(key)) {
      this.keep(this.keys);
      await this.writing;
    }
    return !this.isKept || this.saved.includes(key);
  }

  private keep(keys: string[]): void {
    this.keys = keys;
    if (!this.isKept)
      return;
    this.writing = this.writing.then(() => this.writeAsync()).catch((error: unknown) => this.log(Resources.formatWindowListUnkept(String(error))));
  }

  private async writeAsync(): Promise<void> {
    if (this.isUnreadValue) {
      const kept = await this.loadAsync();
      this.keys = [...kept.filter(t => !this.keys.includes(t) && !this.removed.has(t)), ...this.keys];
      this.isUnreadValue = false;
      this.removed.clear();
    }
    const listed = [...this.keys];
    await this.store.writeAsync({ [Resources.windowsField]: listed }, true);
    this.saved = listed;
  }

  private async loadAsync(): Promise<string[]> {
    try {
      const saved = (await this.store.readAsync())?.[Resources.windowsField];
      const keys = Array.isArray(saved) ? saved.filter(t => Object.isString(t) && Resources.windowKeyPattern.test(t)) : [];
      return [...new Set(keys)];
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.log(Resources.formatWindowListUnreadable(String(error)));
      return [];
    }
  }
}
