/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import type { DatabaseSync, SQLInputValue, StatementResultingChanges } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { DataDirectoryState } from "../../enums/data-directory-state.js";
import { PreShellDataException } from "../../exceptions/pre-shell-data.exception.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import type { Migration } from "../../models/migration.js";
import { Resources } from "../../resources.js";
import { DataDirectoryInspector } from "../data-directory/data-directory-inspector.js";
import type { OwnershipLock } from "../ownership/ownership-lock.js";
import { StartProgress } from "../lifetime/start-progress.js";
import { MigratedDatabase } from "./migrated-database.js";
import { ShellSaves } from "./shell-saves.js";

export class ShellDatabase extends MigratedDatabase {
  private readonly threads: ShellSaves;

  private constructor(connection: DatabaseSync, file: string, appliedMigrations: readonly string[], diagnostics: Writable) {
    super(connection, appliedMigrations);
    this.threads = new ShellSaves(connection, file, diagnostics);
  }

  public get shellSaves(): IShellSaves {
    return this.threads;
  }

  public override run(statement: string, ...values: SQLInputValue[]): StatementResultingChanges {
    const result = super.run(statement, ...values);
    this.threads.note();
    return result;
  }

  public static async openAsync(
    lock: OwnershipLock,
    migrations: readonly Migration[],
    moment: Date = new Date(),
    diagnostics: Writable = process.stderr,
    progress: StartProgress = StartProgress.none): Promise<ShellDatabase> {
    lock.requireHeld();
    const directory = lock.dataDirectory;
    const inspection = await DataDirectoryInspector.inspectAsync(directory);
    if (inspection.state === DataDirectoryState.PreShell)
      throw new PreShellDataException(directory.root, inspection.entries);

    const [connection, applied] = await MigratedDatabase.migrateAsync(
      directory.shellDatabase,
      Resources.shellDatabaseName,
      migrations,
      directory.backupsFolder,
      Resources.reservedModuleId,
      moment,
      diagnostics,
      [],
      progress);
    return new ShellDatabase(connection, directory.shellDatabase, applied, diagnostics);
  }
}
