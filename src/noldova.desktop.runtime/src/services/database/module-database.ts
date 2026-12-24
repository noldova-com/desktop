/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { DatabaseDamagedException } from "../../exceptions/database-damaged.exception.js";
import type { IModuleDatabase } from "../../interfaces/i-module-database.js";
import type { Migration } from "../../models/migration.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { StartProgress } from "../lifetime/start-progress.js";
import { DatabaseDamage } from "./database-damage.js";
import { MigratedDatabase } from "./migrated-database.js";

export class ModuleDatabase extends MigratedDatabase implements IModuleDatabase {
  private static readonly findNoBackupAsync: () => Promise<string | null> = () => Promise.resolve(null);

  private findBackupAsync: () => Promise<string | null> = ModuleDatabase.findNoBackupAsync;

  public static async openAsync(
    directory: DataDirectory,
    moduleId: string,
    migrations: readonly Migration[],
    moment: Date = new Date(),
    diagnostics: Writable = process.stderr,
    made: string[] = [],
    progress: StartProgress = StartProgress.none,
    displayName: string = moduleId,
    onDamaged: (damage: DatabaseDamagedException) => void = () => undefined,
    findBackupAsync: () => Promise<string | null> = ModuleDatabase.findNoBackupAsync): Promise<ModuleDatabase> {
    const file = directory.locateModuleDatabase(moduleId);
    await FolderCreation.createAsync(path.dirname(file));
    const damage = new DatabaseDamage(displayName, file, onDamaged);
    try {
      const [connection, applied] = await MigratedDatabase.migrateAsync(
        file,
        Resources.formatModuleDatabaseName(moduleId),
        migrations,
        directory.backupsFolder,
        moduleId,
        moment,
        diagnostics,
        made,
        progress);
      const database = new ModuleDatabase(connection, applied, t => damage.describe(t));
      database.findBackupAsync = () => damage.isMet ? findBackupAsync() : ModuleDatabase.findNoBackupAsync();
      return database;
    }
    catch (error) {
      throw damage.describe(error);
    }
  }

  public get restoredFrom(): Date | null {
    if (Object.isUndefined(this.read(Resources.findRestoredStatement)))
      return null;
    const madeAt = this.read(Resources.readRestoredStatement)?.[Resources.backupMadeAtColumn];
    return Object.isString(madeAt) ? new Date(madeAt) : null;
  }

  public settleRestored(): void {
    this.run(Resources.dropRestoredStatement);
  }

  public async findRestorableAsync(): Promise<Date | null> {
    const madeAt = await this.findBackupAsync();
    return Object.isNull(madeAt) ? null : new Date(madeAt);
  }
}
