/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, rename, stat } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync, type SQLInputValue, type SQLOutputValue, type StatementResultingChanges } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ArgumentException, ExceptionOptions } from "@noldova/context.exceptions";

import { UnknownSchemaFailure } from "../../enums/unknown-schema-failure.js";
import { DatabaseBusyException } from "../../exceptions/database-busy.exception.js";
import { MigrationException } from "../../exceptions/migration.exception.js";
import { UnknownSchemaException } from "../../exceptions/unknown-schema.exception.js";
import type { Migration } from "../../models/migration.js";
import { NewFileFlush } from "../../models/new-file-flush.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { BackgroundSaves } from "./background-saves.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseBackup } from "./database-backup.js";
import { DatabaseFlush } from "./database-flush.js";
import { StartProgress } from "../lifetime/start-progress.js";
import { DatabaseIo } from "./database-io.js";
import { MigrationSpace } from "./migration-space.js";

export class MigratedDatabase implements Disposable {
  private static readonly flushes: WeakMap<DatabaseSync, NewFileFlush> = new WeakMap();
  private static readonly backups: WeakMap<DatabaseSync, string> = new WeakMap();

  private readonly connection: DatabaseSync;
  private readonly flush: NewFileFlush | null;
  private readonly file: string;
  private saves: BackgroundSaves | null = null;
  private synchronousStatement: string = Resources.openSynchronousStatement;

  public readonly appliedMigrations: readonly string[];
  public readonly backup: string | null;

  protected constructor(connection: DatabaseSync, appliedMigrations: readonly string[]) {
    this.connection = connection;
    this.appliedMigrations = [...appliedMigrations];
    const backup = MigratedDatabase.backups.get(connection);
    this.backup = Object.isUndefined(backup) ? null : backup;
    this.flush = MigratedDatabase.flushes.get(connection) ?? null;
    this.file = connection.location() ?? Resources.memoryDatabaseLocation;
  }

  public read(statement: string, ...values: SQLInputValue[]): Record<string, SQLOutputValue> | undefined {
    return DatabaseIo.run(this.file, () => {
      const prepared = this.connection.prepare(statement);
      this.flushNewFile();
      return prepared.get(...values);
    });
  }

  public readAll(statement: string, ...values: SQLInputValue[]): Record<string, SQLOutputValue>[] {
    return DatabaseIo.run(this.file, () => {
      const prepared = this.connection.prepare(statement);
      this.flushNewFile();
      return prepared.all(...values);
    });
  }

  public run(statement: string, ...values: SQLInputValue[]): StatementResultingChanges {
    return DatabaseIo.run(this.file, () => {
      const prepared = this.connection.prepare(statement);
      this.flushNewFile();
      return prepared.run(...values);
    });
  }

  public runUnflushed(statement: string, ...values: SQLInputValue[]): StatementResultingChanges {
    return DatabaseIo.run(this.file, () => {
      const prepared = this.connection.prepare(statement);
      this.flushNewFile();
      if (this.connection.isTransaction)
        return prepared.run(...values);
      this.connection.exec(Resources.unflushedSynchronousStatement);
      try {
        return prepared.run(...values);
      }
      finally {
        this.connection.exec(this.synchronousStatement);
      }
    });
  }

  public transaction<T>(action: () => T & ([T] extends [PromiseLike<unknown>] ? never : unknown)): T {
    return DatabaseIo.run(this.file, () => {
      this.flushNewFile();
      this.connection.exec(Resources.beginMigrationStatement);
      let result: T;
      try {
        result = action();
      }
      catch (error) {
        this.connection.exec(Resources.rollbackStatement);
        throw error;
      }
      if (Object.isObject(result) && Resources.thenProperty in result && Object.isFunction(result[Resources.thenProperty])) {
        this.connection.exec(Resources.rollbackStatement);
        throw new ArgumentException(Resources.transactionNotSynchronous, Resources.actionParameterName);
      }
      this.connection.exec(Resources.commitStatement);
      return result;
    });
  }

  public async reclaimSpaceAsync(): Promise<void> {
    try {
      for (let steps = Math.ceil(this.countFreePages() / Resources.reclaimPagesPerStep); steps > 0; steps--) {
        this.readAll(Resources.formatIncrementalVacuum(Resources.reclaimPagesPerStep));
        await new Promise<void>(resolve => {
          setImmediate(resolve);
        });
      }
    }
    catch (error) {
      if (MigratedDatabase.hasCode(error, Resources.busyErrorCode))
        throw new DatabaseBusyException(this.file);
      throw error;
    }
    if (this.read(Resources.truncateLogStatement)?.[Resources.busyColumn] === Resources.checkpointBusy)
      throw new DatabaseBusyException(this.file);
  }

  public saveInBackground(diagnostics: Writable = process.stderr): void {
    if (!Object.isNull(this.saves))
      return;
    DatabaseIo.run(this.file, () => {
      this.flushNewFile();
      this.connection.exec(Resources.unflushedSynchronousStatement);
      this.connection.exec(Resources.keepLogStatement);
    });
    this.synchronousStatement = Resources.unflushedSynchronousStatement;
    this.saves = new BackgroundSaves(this.file, () => this.saveDirectlyAsync(), diagnostics);
  }

  public async readyToSaveAsync(): Promise<void> {
    await this.saves?.readyAsync();
  }

  public async savedAsync(): Promise<void> {
    await this.saves?.savedAsync();
  }

  public close(): void {
    if (!this.connection.isOpen)
      return;
    this.flush?.background.stop();
    this.saves?.stop(() => this.flushSaves());
    MigratedDatabase.closeConnection(this.connection, !Object.isNull(this.flush) && !this.flush.isFileFlushed);
  }

  public [Symbol.dispose](): void {
    this.close();
  }

  protected static async migrateAsync(
    file: string,
    name: string,
    migrations: readonly Migration[],
    backupsFolder: string,
    backupOwner: string,
    moment: Date,
    diagnostics: Writable,
    made: string[],
    progress: StartProgress = StartProgress.none): Promise<[DatabaseSync, readonly string[]]> {
    await DatabaseBackup.removeLeftoversAsync(backupsFolder, diagnostics);
    const hasLog = await MigratedDatabase.measureAsync(`${file}${Resources.writeAheadLogSuffix}`) > 0;
    const isNew = await MigratedDatabase.prepareFileAsync(file, moment, diagnostics);
    const connection = DatabaseIo.run(file, () => new DatabaseSync(file, { timeout: Resources.databaseBusyTimeout }));
    let appliedCount = 0;
    try {
      connection.exec(isNew ? Resources.creatingSynchronousStatement : Resources.migratingSynchronousStatement);
      connection.exec(Resources.secureDeleteStatement);
      if (isNew)
        connection.exec(Resources.incrementalAutoVacuumStatement);
      connection.exec(Resources.writeAheadLogStatement);
      if (isNew)
        connection.exec(Resources.keepLogStatement);
      const applied = MigratedDatabase.prepareHistory(connection, name, migrations);
      const pending = migrations.slice(applied.length);
      appliedCount = applied.length;
      if (applied.length > 0 && pending.length > 0) {
        MigratedDatabase.emptyLog(connection);
        connection.exec(Resources.beginMigrationStatement);
        const position = applied.length + 1;
        const backup = Resources.formatBackupName(backupOwner, position, Resources.formatTimestamp(moment));
        const series = Resources.formatBackupSeries(backupOwner, position);
        const reader = new DatabaseSync(file, { readOnly: true });
        let created: string;
        try {
          created = await DatabaseBackup.createAsync(reader, backupsFolder, backup, Resources.backupGuardWaitMilliseconds, series, diagnostics, progress, true);
        }
        finally {
          reader.close();
        }
        MigratedDatabase.backups.set(connection, created);
        made.push(created);
      }
      for (const migration of pending) {
        progress.reportUnmeasured(Resources.migrateActivity);
        MigratedDatabase.apply(connection, name, migration, appliedCount + 1, isNew);
        appliedCount++;
        progress.report();
      }
      MigratedDatabase.useIncrementalVacuum(connection, file, diagnostics, isNew);
      connection.exec(Resources.openSynchronousStatement);
      if (isNew)
        connection.exec(Resources.emptyLogAtTimesStatement);
      if (isNew || hasLog) {
        const flush = new NewFileFlush(file, isNew, new DatabaseFlush(isNew ? Resources.databaseBusyTimeout : 0));
        MigratedDatabase.flushes.set(connection, flush);
        setImmediate(() => void MigratedDatabase.flushAsync(connection, flush, diagnostics));
      }
      return [connection, migrations.map(t => t.id)];
    }
    catch (error) {
      if (!(error instanceof MigrationException) || !MigratedDatabase.hasCode(error.cause, Resources.fullErrorCode)) {
        MigratedDatabase.closeConnection(connection, isNew || hasLog);
        throw DatabaseIo.describe(error, file);
      }
      let leftBytes: number;
      try {
        leftBytes = await BackupSpace.measureFreeAsync(path.dirname(file));
      }
      finally {
        MigratedDatabase.closeConnection(connection, isNew || hasLog);
      }
      throw await MigrationSpace.describeAsync(error, file, leftBytes, appliedCount > 0 ? backupsFolder : null);
    }
  }

  private static closeConnection(connection: DatabaseSync, isUnflushed: boolean): void {
    try {
      if (isUnflushed) {
        connection.exec(Resources.fullFlushStatement);
        connection.exec(Resources.openSynchronousStatement);
        connection.exec(Resources.formatBusyTimeout(0));
        connection.prepare(Resources.flushDatabaseStatement).get();
      }
    }
    catch (error) {
      SystemErrorCode.expect(error, Resources.sqliteErrorCode);
    }
    finally {
      connection.close();
    }
  }

  private static emptyLog(connection: DatabaseSync): void {
    try {
      connection.prepare(Resources.truncateLogStatement).get();
    }
    catch (error) {
      if (!MigratedDatabase.hasCode(error, Resources.fullErrorCode))
        throw error;
    }
  }

  private static useIncrementalVacuum(connection: DatabaseSync, file: string, diagnostics: Writable, isNew: boolean): void {
    if (connection.prepare(Resources.readAutoVacuumStatement).get()?.[Resources.autoVacuumColumn] === Resources.incrementalAutoVacuum)
      return;
    try {
      connection.exec(Resources.incrementalAutoVacuumStatement);
      connection.exec(Resources.vacuumStatement);
    }
    catch (error) {
      diagnostics.write(Resources.formatAutoVacuumNotConverted(file, String(error)));
      return;
    }
    if (!isNew)
      connection.prepare(Resources.truncateLogStatement).get();
  }

  private static hasCode(error: unknown, code: number): boolean {
    return Object.isObject(error) && Resources.errorCodeField in error && Number(error[Resources.errorCodeField]) % Resources.sqlitePrimaryCodeModulus === code;
  }

  private static async prepareFileAsync(file: string, moment: Date, diagnostics: Writable): Promise<boolean> {
    const size = await MigratedDatabase.measureAsync(file);
    const hasLog = await MigratedDatabase.measureAsync(`${file}${Resources.writeAheadLogSuffix}`) > 0;
    if (size === 0 && !hasLog)
      return true;
    if (size > 0 && (size > Resources.newDatabaseLimitBytes || (await readFile(file)).some(t => t !== 0) || (hasLog && MigratedDatabase.isReadable(file))))
      return false;

    const folder = Resources.formatUnreadableFolderName(file, Resources.formatTimestamp(moment));
    await mkdir(folder);
    for (const suffix of Resources.databaseFileSuffixes)
      await rename(`${file}${suffix}`, path.join(folder, `${path.basename(file)}${suffix}`)).catch((error: unknown) => {
        if (!SystemErrorCode.is(error, Resources.missingFileErrorCode))
          throw error;
      });
    diagnostics.write(Resources.formatUnreadableDatabaseMoved(file, folder));
    return true;
  }

  private static measureAsync(file: string): Promise<number> {
    return stat(file).then(t => t.size, (error: unknown) => {
      if (!SystemErrorCode.is(error, Resources.missingFileErrorCode))
        throw error;
      return 0;
    });
  }

  private static isReadable(file: string): boolean {
    try {
      const probe = new DatabaseSync(file, { readOnly: true });
      try {
        probe.prepare(Resources.readTablesStatement).all();
      }
      finally {
        probe.close();
      }
      return true;
    }
    catch (error) {
      SystemErrorCode.expect(error, Resources.sqliteErrorCode);
      return false;
    }
  }

  private static async flushAsync(connection: DatabaseSync, flush: NewFileFlush, diagnostics: Writable): Promise<void> {
    if (flush.isFileFlushed || !connection.isOpen)
      return;
    try {
      await flush.background.runAsync(flush.file, flush.isNew ? Resources.flushDatabaseStatement : Resources.flushWithoutWaitingStatement);
      flush.isFileFlushed = true;
    }
    catch (error) {
      if (connection.isOpen && !flush.isFileFlushed && (flush.isNew || !(error instanceof DatabaseBusyException)))
        diagnostics.write(Resources.formatNewDatabaseNotFlushed(flush.file, String(error)));
    }
  }

  private flushNewFile(): void {
    if (Object.isNull(this.flush) || this.flush.isFileFlushed || this.connection.isTransaction)
      return;
    try {
      new DatabaseFlush(this.flush.isNew ? Resources.databaseBusyTimeout : 0).run(this.connection, this.file);
      this.flush.isFileFlushed = true;
    }
    catch (error) {
      if (this.flush.isNew || !(error instanceof DatabaseBusyException))
        throw error;
    }
  }

  private static prepareHistory(connection: DatabaseSync, name: string, migrations: readonly Migration[]): readonly string[] {
    const tables = connection.prepare(Resources.readTablesStatement).all().map(t => t[Resources.nameColumn]);
    if (!tables.includes(Resources.historyTableName)) {
      if (tables.length > 0)
        throw new UnknownSchemaException(UnknownSchemaFailure.TablesWithoutHistory, name);
      connection.exec(Resources.createHistoryStatement);
      return [];
    }

    const history = connection.prepare(Resources.readHistoryStatement).all();
    if (history.length > migrations.length)
      throw new UnknownSchemaException(UnknownSchemaFailure.HistoryNewer, name);
    const known = migrations.map(t => t.id);
    if (!history.every((t, index) => t[Resources.positionColumn] === index + 1 && t[Resources.idColumn] === known[index]))
      throw new UnknownSchemaException(UnknownSchemaFailure.HistoryNotRecognized, name);
    return known.slice(0, history.length);
  }

  private static apply(connection: DatabaseSync, name: string, migration: Migration, position: number, isNew: boolean): void {
    if (!connection.isTransaction)
      connection.exec(Resources.beginMigrationStatement);
    try {
      for (const statement of migration.statements)
        connection.exec(statement);
      connection.prepare(Resources.insertHistoryStatement).run(position, migration.id);
      if (isNew)
        connection.exec(Resources.keepLogStatement);
      connection.exec(Resources.commitStatement);
    }
    catch (error) {
      if (connection.isTransaction)
        connection.exec(Resources.rollbackStatement);
      throw new MigrationException(name, migration.id, new ExceptionOptions(error));
    }
  }

  private async saveDirectlyAsync(): Promise<void> {
    while (this.connection.isOpen && this.connection.isTransaction)
      await new Promise<void>(resolve => {
        setImmediate(resolve);
      });
    if (!this.connection.isOpen)
      return;
    this.synchronousStatement = Resources.openSynchronousStatement;
    this.connection.exec(Resources.openSynchronousStatement);
    this.connection.exec(Resources.emptyLogAtTimesStatement);
    this.flushSaves();
  }

  private flushSaves(): void {
    DatabaseIo.run(this.file, () => new DatabaseFlush(0).run(this.connection, this.file));
  }

  private countFreePages(): number {
    return Number(this.read(Resources.readFreePagesStatement)?.[Resources.freePagesColumn]);
  }
}
