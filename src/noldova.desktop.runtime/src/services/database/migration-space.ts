/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import type { MigrationException } from "../../exceptions/migration.exception.js";
import { MigrationSpaceException } from "../../exceptions/migration-space.exception.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupSpace } from "./backup-space.js";

export class MigrationSpace {
  public static async describeAsync(failure: MigrationException, file: string, leftBytes: number, copyFolder: string | null): Promise<MigrationSpaceException> {
    const databaseFolder = path.dirname(file);
    const folder = await MigrationSpace.findFullFolderAsync(databaseFolder, leftBytes);
    const used = await BackupSpace.measureNeededAsync(file);
    const free = await BackupSpace.measureFreeAsync(folder);
    const isCopied = folder === databaseFolder && !Object.isNull(copyFolder) && await MigrationSpace.isSameDriveAsync(copyFolder, databaseFolder);
    const needed = Math.max(used, free + Resources.minimumMigrationSpaceBytes) + (isCopied ? used : 0);
    return new MigrationSpaceException(failure.migrationId, file, folder, needed, free, new ExceptionOptions(failure));
  }

  public static async findTemporaryFolderAsync(platform: string = process.platform, environment: NodeJS.ProcessEnv = process.env): Promise<string | null> {
    const isWindows = platform === Resources.windowsPlatform;
    const named = (isWindows ? Resources.windowsTemporaryVariables : Resources.posixTemporaryVariables).flatMap(t => environment[t] ?? []);
    for (const folder of isWindows ? named : [...named, ...Resources.posixTemporaryFolders])
      if ((await FilePresence.unlessMissingAsync(stat(folder)))?.isDirectory())
        return folder;
    return null;
  }

  private static async findFullFolderAsync(databaseFolder: string, leftBytes: number): Promise<string> {
    if (leftBytes < Resources.minimumMigrationSpaceBytes)
      return databaseFolder;
    const temporary = await MigrationSpace.findTemporaryFolderAsync();
    return Object.isNull(temporary) || await MigrationSpace.isSameDriveAsync(temporary, databaseFolder) ? databaseFolder : temporary;
  }

  private static async isSameDriveAsync(first: string, second: string): Promise<boolean> {
    return (await stat(first)).dev === (await stat(second)).dev;
  }
}
