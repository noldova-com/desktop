/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { Resources } from "../resources.js";

export class WindowList {
  private readonly store: IDeviceFileStore;
  private readonly log: (text: string) => void;
  private readonly isKept: boolean;
  private keys: string[] = [Resources.mainWindow];
  private writing: Promise<void> = Promise.resolve();

  public constructor(store: IDeviceFileStore, log: (text: string) => void, isKept: boolean) {
    this.store = store;
    this.log = log;
    this.isKept = isKept;
  }

  public get all(): readonly string[] {
    return this.keys.length === 0 ? [Resources.mainWindow] : [...this.keys];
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
      const saved = (await this.store.readAsync())?.[Resources.windowsField];
      const keys = Array.isArray(saved) ? saved.filter(t => Object.isString(t) && Resources.windowKeyPattern.test(t)) : [];
      this.keys = [...new Set(keys)];
    }
    catch (error) {
      this.log(Resources.formatWindowListUnreadable(String(error)));
    }
    return this.all;
  }

  public add(key: string): void {
    this.keep([...this.keys.filter(t => t !== key), key]);
  }

  public focus(key: string): void {
    if (this.keys.at(-1) !== key)
      this.add(key);
  }

  public remove(key: string): void {
    this.keep(this.keys.filter(t => t !== key));
  }

  public settleAsync(): Promise<void> {
    return this.writing;
  }

  private keep(keys: string[]): void {
    this.keys = keys;
    if (!this.isKept)
      return;
    const value = { [Resources.windowsField]: [...keys] };
    this.writing = this.writing.then(() => this.store.writeAsync(value)).catch((error: unknown) => this.log(Resources.formatWindowListUnkept(String(error))));
  }
}
