/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FilePresence } from "../files/file-presence.js";

export class AppDatabases {
  private readonly directory: DataDirectory;

  public constructor(directory: DataDirectory) {
    this.directory = directory;
  }

  public async includesAsync(file: BigIntStats): Promise<boolean> {
    const databases = await this.locateAsync();
    const found = await Promise.all(databases.flatMap(t => Resources.databaseFileSuffixes.map(u => AppDatabases.readAsync(`${t}${u}`))));
    return found.some(t => !Object.isNull(t) && t.dev === file.dev && t.ino === file.ino);
  }

  private async locateAsync(): Promise<readonly string[]> {
    const { ownershipDatabase, shellDatabase, backupsFolder, modulesFolder } = this.directory;
    const modules = await FilePresence.unlessMissingAsync(readdir(modulesFolder)) ?? [];
    return [
      ownershipDatabase, shellDatabase, path.join(backupsFolder, Resources.backupGuardFileName),
      ...modules.map(t => path.join(modulesFolder, t, `${t}${Resources.moduleDatabaseExtension}`))
    ];
  }

  private static async readAsync(file: string): Promise<BigIntStats | null> {
    try {
      return await stat(file, { bigint: true });
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes))
        throw error;
      return null;
    }
  }
}
