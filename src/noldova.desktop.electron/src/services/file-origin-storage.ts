/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import type { BrowserWindowConstructorOptions } from "electron";

import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import { StorageEntry } from "../models/storage-entry.js";
import { Resources } from "../resources.js";
import type { DeviceState } from "./device-state.js";

export class FileOriginStorage {
  private static readonly READ: string =
    "JSON.stringify(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map(t => [t, localStorage.getItem(t)]))";
  private static readonly PAIR: number = 2;

  private readonly createWindow: (options: BrowserWindowConstructorOptions) => IMainProcessWindow;
  private readonly address: string;
  private readonly deviceState: DeviceState;
  private readonly log: (text: string) => void;
  private hasNoted: boolean = false;
  private reading: Promise<readonly StorageEntry[] | null> | null = null;

  public constructor(createWindow: (options: BrowserWindowConstructorOptions) => IMainProcessWindow, address: string, deviceState: DeviceState, log: (text: string) => void) {
    this.createWindow = createWindow;
    this.address = address;
    this.deviceState = deviceState;
    this.log = log;
  }

  public readAsync(): Promise<readonly StorageEntry[] | null> {
    this.reading ??= this.readOnceAsync().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  private static toEntries(text: unknown): readonly StorageEntry[] {
    const value: JsonValue = JsonReader.parseValue(Object.isString(text) ? text : String.empty);
    if (!Array.isArray(value))
      throw new TypeError(Resources.fileOriginStorageNotList);
    const entries: StorageEntry[] = [];
    for (const entry of value) {
      if (!Array.isArray(entry) || entry.length !== FileOriginStorage.PAIR)
        continue;
      const [key, stored] = entry;
      if (Object.isString(key) && Object.isString(stored))
        entries.push(new StorageEntry(key, stored));
    }
    return entries;
  }

  private async noteGivenAsync(): Promise<void> {
    if (this.hasNoted)
      return;
    this.hasNoted = true;
    const state = await this.deviceState.readAsync();
    if (state[Resources.fileOriginStorageStateKey] === true)
      this.log(Resources.windowStorageNotKept);
    else
      await this.deviceState.rememberAsync(Resources.fileOriginStorageStateKey, true);
  }

  private async readOnceAsync(): Promise<readonly StorageEntry[] | null> {
    let window: IMainProcessWindow | null = null;
    try {
      window = this.createWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true } });
      await window.loadURL(this.address);
      const entries = FileOriginStorage.toEntries(await window.webContents.executeJavaScript(FileOriginStorage.READ));
      void this.noteGivenAsync();
      return entries;
    }
    catch (error: unknown) {
      this.log(Resources.formatFileOriginStorageUnread(String(error)));
      return null;
    }
    finally {
      if (!Object.isNull(window) && !window.isDestroyed())
        window.close();
    }
  }
}
