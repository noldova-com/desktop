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

export class AppDatabases {
  private readonly directory: DataDirectory;

  public constructor(directory: DataDirectory) {
    this.directory = directory;
  }

  public async includesAsync(file: BigIntStats): Promise<boolean> {
    const databases = await this.locateAsync();
    const found = await Promise.all(databases.flatMap(t => Resources.databaseFileSuffixes.map(u => AppDatabases.unlessMissingAsync(stat(`${t}${u}`, { bigint: true })))));
    return found.some(t => !Object.isNull(t) && t.dev === file.dev && t.ino === file.ino);
  }

  private async locateAsync(): Promise<readonly string[]> {
    const { ownershipDatabase, shellDatabase, backupsFolder, modulesFolder } = this.directory;
    const modules = await AppDatabases.listAsync(modulesFolder);
    const databases = await Promise.all(modules.map(t => AppDatabases.locateInAsync(path.join(modulesFolder, t))));
    return [
      ownershipDatabase, shellDatabase, path.join(backupsFolder, Resources.backupGuardFileName),
      ...databases.flat()
    ];
  }

  private static async locateInAsync(folder: string): Promise<readonly string[]> {
    const names = await AppDatabases.listAsync(folder);
    return names.filter(t => t.endsWith(Resources.moduleDatabaseExtension)).map(t => path.join(folder, t));
  }

  private static async listAsync(folder: string): Promise<readonly string[]> {
    return await AppDatabases.unlessMissingAsync(readdir(folder)) ?? [];
  }

  private static async unlessMissingAsync<T>(operation: Promise<T>): Promise<T | null> {
    try {
      return await operation;
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes))
        throw error;
      return null;
    }
  }
}
