/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod, copyFile, mkdir, readdir, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { RestoreState } from "../../enums/restore-state.js";
import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import type { Migration } from "../../models/migration.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import type { FileRenamer } from "../files/file-renamer.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupHold } from "./backup-hold.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";
import { MigrationHistory } from "./migration-history.js";
import { RestoreRequest } from "./restore-request.js";
import { RestoreSources } from "./restore-sources.js";

export class DatabaseRestore {
  private readonly file: string;
  private readonly owner: string;
  private readonly backupsFolder: string;
  private readonly renamer: FileRenamer;
  private readonly checkAsync: (file: string) => Promise<string | null>;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private readonly flushFolderAsync: (folder: string) => Promise<void>;
  private readonly folder: string;
  private readonly restoring: string;
  private isCopySound: boolean = false;

  public constructor(file: string, owner: string, backupsFolder: string, renamer: FileRenamer, checkAsync: (file: string) => Promise<string | null>,
    signal: AbortSignal, diagnostics: Writable, flushFolderAsync: (folder: string) => Promise<void> = t => FileFlush.flushFolderAsync(t)) {
    this.file = file;
    this.owner = owner;
    this.backupsFolder = backupsFolder;
    this.renamer = renamer;
    this.checkAsync = checkAsync;
    this.signal = signal;
    this.diagnostics = diagnostics;
    this.flushFolderAsync = flushFolderAsync;
    this.folder = path.dirname(file);
    this.restoring = `${file}${Resources.restoringSuffix}`;
  }

  public async runAsync(migrations: readonly Migration[]): Promise<unknown> {
    let request = await RestoreRequest.readAsync(this.file);
    if (Object.isNull(request))
      return null;
    let failure: unknown = request.state === RestoreState.Returning ? new RestoreUnfinishedException(this.file) : null;
    try {
      while (request.state !== RestoreState.Done && request.state !== RestoreState.Returning)
        request = await this.advanceAsync(request, migrations);
    }
    catch (error) {
      if (this.signal.aborted || error instanceof RestoreUnfinishedException)
        throw new RestoreUnfinishedException(this.file, new ExceptionOptions(error));
      failure = error;
      request = await this.turnBackAsync(request, error);
    }
    if (request.state === RestoreState.Returning)
      request = await this.putBackAsync(request, failure);
    if (!Object.isNull(failure))
      this.diagnostics.write(Resources.formatDatabaseNotRestored(this.file, request.backup, String(failure)));
    await this.cleanUpAsync();
    return failure;
  }

  private async advanceAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<RestoreRequest> {
    if (request.state === RestoreState.Asked) {
      await FilePresence.unlessMissingAsync(rmdir(this.locateFolder(request)));
      await this.stageAsync(request, migrations);
      return await this.enterAsync(request, RestoreState.Moving);
    }
    if (request.state === RestoreState.Moving) {
      await this.requireCopyAsync(this.restoring, request, migrations);
      await this.moveAsideAsync(request);
      return await this.enterAsync(request, RestoreState.Placing);
    }
    await this.placeAsync(request, migrations);
    await this.releaseAsync(request);
    const done = await this.enterAsync(request, RestoreState.Done);
    this.diagnostics.write(Resources.formatDatabaseRestored(this.file, request.backup, this.locateFolder(request)));
    return done;
  }

  private async releaseAsync(request: RestoreRequest): Promise<void> {
    const backup = path.join(this.backupsFolder, request.backup);
    try {
      await BackupHold.releaseAsync(backup);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatBackupNotReleased(backup, String(error)));
    }
  }

  private async enterAsync(request: RestoreRequest, state: RestoreState): Promise<RestoreRequest> {
    const next = request.withState(state);
    try {
      await next.writeAsync(this.file, this.renamer, this.flushFolderAsync);
    }
    catch (error) {
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(error));
    }
    return next;
  }

  private async stageAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<void> {
    const backup = path.join(this.backupsFolder, request.backup);
    const temporary = `${this.restoring}${Resources.temporarySuffix}`;
    await BackupSpace.requireAsync(backup, this.folder);
    try {
      await this.copyAsync(backup, temporary);
      DatabaseIo.run(temporary, () => this.mark(temporary, request.madeAt, migrations));
      await this.requireCopyAsync(temporary, request, migrations);
      await FileFlush.flushAsync(temporary);
      await RestoreSources.markAsync(backup, request.stamp);
      await this.renamer.renameAsync(temporary, this.restoring);
      await this.flushFolderAsync(this.folder);
    }
    finally {
      for (const suffix of Resources.databaseFileSuffixes)
        await rm(`${temporary}${suffix}`, { force: true });
    }
  }

  private async requireCopyAsync(file: string, request: RestoreRequest, migrations: readonly Migration[]): Promise<void> {
    if (this.isCopySound)
      return;
    const madeAt = DatabaseIo.run(file, () => this.readMark(file, migrations));
    if (madeAt !== request.madeAt.toISOString()) {
      const options = new ExceptionOptions(Resources.restoredCopyUnknown);
      throw file === this.file ? new RestoreUnfinishedException(file, options) : new BackupVerificationException(options);
    }
    const problem = await this.checkAsync(file);
    if (!Object.isNull(problem))
      throw new BackupVerificationException(new ExceptionOptions(problem));
    this.isCopySound = true;
  }

  private async copyAsync(backup: string, temporary: string): Promise<void> {
    const guard = await BackupGuard.holdAsync(this.backupsFolder);
    try {
      await copyFile(backup, temporary);
    }
    finally {
      guard.release();
    }
    await chmod(temporary, Resources.privateFileMode);
  }

  private mark(file: string, madeAt: Date, migrations: readonly Migration[]): void {
    const connection = new DatabaseSync(file);
    try {
      this.requireHistory(connection, migrations);
      connection.exec(Resources.rollbackJournalStatement);
      connection.exec(Resources.createRestoredStatement);
      connection.exec(Resources.clearRestoredStatement);
      connection.prepare(Resources.insertRestoredStatement).run(madeAt.toISOString());
    }
    finally {
      connection.close();
    }
  }

  private readMark(file: string, migrations: readonly Migration[]): unknown {
    const connection = new DatabaseSync(file, { readOnly: true });
    try {
      this.requireHistory(connection, migrations);
      return Object.isUndefined(connection.prepare(Resources.findRestoredStatement).get())
        ? null
        : connection.prepare(Resources.readRestoredStatement).get()?.[Resources.backupMadeAtColumn];
    }
    finally {
      connection.close();
    }
  }

  private requireHistory(connection: DatabaseSync, migrations: readonly Migration[]): void {
    const applied = MigrationHistory.read(connection, Resources.formatModuleDatabaseName(this.owner), migrations);
    if (Object.isNull(applied) || (applied.length === 0 && migrations.length > 0))
      throw new BackupVerificationException(new ExceptionOptions(Resources.restoredCopyEmpty));
  }

  private async moveAsideAsync(request: RestoreRequest): Promise<void> {
    const aside = this.locateFolder(request);
    await mkdir(aside, { recursive: true, mode: Resources.privateFolderMode });
    for (const suffix of Resources.databaseFileSuffixes)
      await this.moveAsync(`${this.file}${suffix}`, this.locateAside(request, suffix));
    await this.flushFolderAsync(aside);
    await this.flushFolderAsync(this.folder);
  }

  private async placeAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<void> {
    for (const suffix of Resources.databaseFileSuffixes.filter(t => t.length > 0))
      await this.requireFreeAsync(`${this.file}${suffix}`);
    const isStaged = await FilePresence.existsAsync(this.restoring);
    await this.requireCopyAsync(isStaged ? this.restoring : this.file, request, migrations);
    if (isStaged)
      await this.moveAsync(this.restoring, this.file);
    await this.flushFolderAsync(this.folder);
  }

  private async turnBackAsync(request: RestoreRequest, cause: unknown): Promise<RestoreRequest> {
    try {
      if (request.state === RestoreState.Asked) {
        await this.requireDatabaseAsync();
        return await this.enterAsync(request, RestoreState.Done);
      }
      if (request.state === RestoreState.Placing && !await FilePresence.existsAsync(this.restoring)) {
        await this.moveAsync(this.file, this.restoring);
        await this.flushFolderAsync(this.folder);
      }
      return await this.enterAsync(request, RestoreState.Returning);
    }
    catch (error) {
      throw this.stay(request, error, cause);
    }
  }

  private async putBackAsync(request: RestoreRequest, cause: unknown): Promise<RestoreRequest> {
    try {
      for (const suffix of [...Resources.databaseFileSuffixes].reverse())
        await this.moveAsync(this.locateAside(request, suffix), `${this.file}${suffix}`);
      if ((await FilePresence.unlessMissingAsync(readdir(this.locateFolder(request))))?.length === 0)
        await rmdir(this.locateFolder(request));
      await this.requireDatabaseAsync();
      await this.flushFolderAsync(this.folder);
      return await this.enterAsync(request, RestoreState.Done);
    }
    catch (error) {
      throw this.stay(request, error, cause);
    }
  }

  private stay(request: RestoreRequest, error: unknown, cause: unknown): RestoreUnfinishedException {
    this.diagnostics.write(Resources.formatDatabaseNotPutBack(this.file, this.locateFolder(request), String(error)));
    return new RestoreUnfinishedException(this.file, new ExceptionOptions(cause));
  }

  private async cleanUpAsync(): Promise<void> {
    try {
      await rm(this.restoring, { force: true });
      await RestoreRequest.removeAsync(this.file);
      await this.flushFolderAsync(this.folder);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatRestoreNotCleanedUp(this.file, String(error)));
    }
  }

  private async moveAsync(from: string, to: string): Promise<void> {
    if (!await FilePresence.existsAsync(from))
      return;
    await this.requireFreeAsync(to);
    await this.renamer.renameAsync(from, to);
  }

  private async requireFreeAsync(file: string): Promise<void> {
    if (await FilePresence.existsAsync(file))
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.formatRestoreBlocked(file)));
  }

  private async requireDatabaseAsync(): Promise<void> {
    if (!await FilePresence.existsAsync(this.file))
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.restoreWithoutDatabase));
  }

  private locateFolder(request: RestoreRequest): string {
    return Resources.formatDamagedFolderName(this.file, request.stamp);
  }

  private locateAside(request: RestoreRequest, suffix: string): string {
    return path.join(this.locateFolder(request), `${path.basename(this.file)}${suffix}`);
  }
}
