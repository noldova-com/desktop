/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type BigIntStats, existsSync, readdirSync, statSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "./file-presence.js";

export class FolderStamp {
  public static read(folder: string): string | null {
    if (!existsSync(folder))
      return null;
    try {
      return FolderStamp.join(readdirSync(folder).map(t => FolderStamp.readEntry(folder, t)));
    }
    catch (error) {
      if (!SystemErrorCode.is(error, Resources.missingFileErrorCode))
        throw error;
      return null;
    }
  }

  public static async readAsync(folder: string): Promise<string | null> {
    const names = await FilePresence.unlessMissingAsync(readdir(folder));
    return Object.isNull(names) ? null : FolderStamp.join(await Promise.all(names.map(t => FolderStamp.readEntryAsync(folder, t))));
  }

  private static readEntry(folder: string, name: string): string {
    try {
      return FolderStamp.format(name, statSync(path.join(folder, name), { bigint: true, throwIfNoEntry: false }));
    }
    catch (error) {
      return `${name} ${String(error)}`;
    }
  }

  private static async readEntryAsync(folder: string, name: string): Promise<string> {
    try {
      return FolderStamp.format(name, await FilePresence.unlessMissingAsync(stat(path.join(folder, name), { bigint: true })) ?? undefined);
    }
    catch (error) {
      return `${name} ${String(error)}`;
    }
  }

  private static format(name: string, entry: BigIntStats | undefined): string {
    return `${name} ${String(entry?.ino ?? 0)} ${String(entry?.mtimeNs ?? 0)}`;
  }

  private static join(entries: readonly string[]): string {
    return [...entries].sort().join("\n");
  }
}
