/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import type { DatabaseSync, SQLInputValue, SQLOutputValue } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { DatabaseDamagedException } from "../../exceptions/database-damaged.exception.js";
import { DatabaseSpaceException } from "../../exceptions/database-space.exception.js";
import { MigrationSpaceException } from "../../exceptions/migration-space.exception.js";
import type { IModuleDatabase } from "../../interfaces/i-module-database.js";
import type { Migration } from "../../models/migration.js";
import { FolderCreation } from "../files/folder-creation.js";
import { FullDisk } from "../files/full-disk.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { StartProgress } from "../lifetime/start-progress.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseDamage } from "./database-damage.js";
import { MigratedDatabase } from "./migrated-database.js";

export class ModuleDatabase extends MigratedDatabase implements IModuleDatabase {
  private static readonly findNoBackupAsync: () => Promise<string | null> = () => Promise.resolve(null);

  private readonly backupsFolder: string;
  private readonly moduleId: string;
  private readonly findBackupAsync: () => Promise<string | null>;

  private constructor(
    connection: DatabaseSync,
    appliedMigrations: readonly string[],
    describe: (error: unknown) => unknown,
    findBackupAsync: () => Promise<string | null>,
    backupsFolder: string,
    moduleId: string) {
    super(connection, appliedMigrations, describe);
    this.findBackupAsync = findBackupAsync;
    this.backupsFolder = backupsFolder;
    this.moduleId = moduleId;
  }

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
    const damage = new DatabaseDamage(displayName, file, onDamaged);
    try {
      await FolderCreation.createAsync(path.dirname(file));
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
      return new ModuleDatabase(
        connection,
        applied,
        t => damage.describe(t),
        () => damage.isMet ? findBackupAsync() : ModuleDatabase.findNoBackupAsync(),
        directory.backupsFolder,
        moduleId);
    }
    catch (error) {
      throw await ModuleDatabase.explainSpaceAsync(damage.describe(error), directory, file);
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

  public findCheckedBackupAsync(): Promise<Date | null> {
    return BackupRetention.findCheckedMomentAsync(this.backupsFolder, this.moduleId);
  }

  public addFunction(name: string, action: (...values: SQLOutputValue[]) => SQLInputValue): void {
    this.define(name, action);
  }

  private static async explainSpaceAsync(error: unknown, directory: DataDirectory, file: string): Promise<unknown> {
    if (error instanceof DatabaseDamagedException || error instanceof MigrationSpaceException || !FullDisk.isSuspectedFrom(error))
      return error;
    const disk = await FullDisk.findAsync(directory);
    if (Object.isNull(disk))
      return error;
    const needed = Math.max(await BackupSpace.measureNeededAsync(file), disk.neededBytes);
    return new DatabaseSpaceException(file, disk.folder, needed, disk.freeBytes, new ExceptionOptions(error));
  }
}
