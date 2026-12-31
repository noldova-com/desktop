/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmodSync, mkdirSync, statSync } from "node:fs";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FolderAccessFactory } from "../discovery/folder-access-factory.js";
import { PrivateFolder } from "./private-folder.js";

export class DataFolder {
  public static close(folder: string, platform: string, isMade: boolean = true): boolean {
    if (platform === Resources.windowsPlatform)
      return true;
    try {
      const made = isMade ? mkdirSync(folder, { recursive: true, mode: Resources.privateFolderMode }) : undefined;
      const stats = statSync(folder);
      if (!stats.isDirectory())
        return false;
      const rights = stats.mode & Resources.allRightsMask;
      if (!Object.isUndefined(made))
        chmodSync(folder, Resources.privateFolderMode);
      else if (rights !== Resources.privateFolderMode && rights !== Resources.unfinishedFolderMode)
        chmodSync(folder, Resources.unfinishedFolderMode);
      return true;
    }
    catch {
      return false;
    }
  }

  public static async closeAsync(folder: string, platform: string): Promise<string | null> {
    return platform === Resources.windowsPlatform ? null : await new PrivateFolder(folder, FolderAccessFactory.create(platform)).closeAsync();
  }
}
