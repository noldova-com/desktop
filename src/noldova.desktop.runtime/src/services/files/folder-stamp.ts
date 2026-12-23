/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import "@noldova/context.core";

export class FolderStamp {
  public static read(folder: string): string | null {
    if (!existsSync(folder))
      return null;
    return readdirSync(folder).sort().map(t => FolderStamp.readEntry(folder, t)).join("\n");
  }

  private static readEntry(folder: string, name: string): string {
    try {
      const entry = statSync(path.join(folder, name), { throwIfNoEntry: false });
      return `${name} ${String(entry?.ino ?? 0)} ${String(entry?.mtimeMs ?? 0)}`;
    }
    catch (error) {
      return `${name} ${String(error)}`;
    }
  }
}
