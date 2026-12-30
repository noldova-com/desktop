/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmodSync, mkdirSync, statSync } from "node:fs";
import { stat } from "node:fs/promises";

import type { IFolderProtector } from "../../interfaces/i-folder-protector.js";
import { Resources } from "../../resources.js";
import { SystemCommand } from "../commands/system-command.js";
import { FolderProtectorFactory } from "../discovery/folder-protector-factory.js";
import { FolderCreation } from "../files/folder-creation.js";

export class DataFolder {
  public static close(folder: string, platform: string, isMade: boolean = true): boolean {
    if (platform === Resources.windowsPlatform)
      return true;
    try {
      if (isMade)
        mkdirSync(folder, { recursive: true, mode: Resources.privateFolderMode });
      if (!statSync(folder).isDirectory())
        return false;
      chmodSync(folder, Resources.privateFolderMode);
      return true;
    }
    catch {
      return false;
    }
  }

  public static async closeAsync(folder: string, platform: string, environment: NodeJS.ProcessEnv,
    protector: IFolderProtector = FolderProtectorFactory.create(platform, new SystemCommand(), environment)): Promise<string | null> {
    if (platform === Resources.windowsPlatform)
      return null;
    try {
      await FolderCreation.createAsync(folder, Resources.privateFolderMode);
      await protector.protectAsync(folder);
      const { mode } = await stat(folder);
      return Resources.explainDataFolderRights(folder, mode & Resources.folderMode);
    }
    catch (error) {
      return Resources.formatDataFolderNotClosed(folder, String(error));
    }
  }
}
