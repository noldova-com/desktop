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

// Reads the localStorage the window's page kept under file://, where it loaded before it had a scheme of its own, so the
// page can take back each key its own origin lacks; a file:// page in the window's session, this file shown as text with
// no script of its own, reads it once for the windows that ask together.
export class FileOriginStorage {
  private static readonly READ: string = "JSON.stringify(Object.entries(localStorage))";
  private static readonly PAIR: number = 2;

  private readonly createWindow: (options: BrowserWindowConstructorOptions) => IMainProcessWindow;
  private readonly address: string;
  private readonly log: (text: string) => void;
  private reading: Promise<readonly StorageEntry[] | null> | null = null;

  public constructor(createWindow: (options: BrowserWindowConstructorOptions) => IMainProcessWindow, address: string, log: (text: string) => void) {
    this.createWindow = createWindow;
    this.address = address;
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

  private async readOnceAsync(): Promise<readonly StorageEntry[] | null> {
    const window = this.createWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true } });
    try {
      await window.loadURL(this.address);
      return FileOriginStorage.toEntries(await window.webContents.executeJavaScript(FileOriginStorage.READ));
    }
    catch (error: unknown) {
      this.log(Resources.formatFileOriginStorageUnread(String(error)));
      return null;
    }
    finally {
      window.close();
    }
  }
}
