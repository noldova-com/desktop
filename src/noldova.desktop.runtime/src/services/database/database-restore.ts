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
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { Migration } from "../../models/migration.js";
import { RestoreOutcome } from "../../models/restore-outcome.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import type { FileRenamer } from "../files/file-renamer.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupHold } from "./backup-hold.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";
import { MigrationHistory } from "./migration-history.js";
import { RestoreCopy } from "./restore-copy.js";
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
  private isCopySound: boolean = false;
  private isCleanedUp: boolean = false;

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
  }

  public async runAsync(migrations: readonly Migration[]): Promise<RestoreOutcome> {
    let request = await RestoreRequest.readAsync(this.file);
    if (Object.isNull(request))
      return new RestoreOutcome(null, []);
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
    return new RestoreOutcome(failure, await this.cleanUpAsync(request));
  }

  public async finishAsync(): Promise<void> {
    if (!this.isCleanedUp)
      return;
    try {
      await RestoreRequest.removeAsync(this.file);
      await this.flushFolderAsync(this.folder);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatRestoreNotCleanedUp(this.file, String(error)));
    }
  }

  private async advanceAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<RestoreRequest> {
    if (request.state === RestoreState.Asked) {
      await FilePresence.unlessMissingAsync(rmdir(this.locateFolder(request)));
      return await this.enterAsync(request.withCopy(await this.stageAsync(request, migrations)), RestoreState.Moving);
    }
    if (request.state === RestoreState.Moving) {
      await this.requireCopyAsync(this.locateCopy(request), request, migrations);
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

  private async stageAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<string | null> {
    const backup = path.join(this.backupsFolder, request.backup);
    const copy = this.locateCopy(request);
    await this.removeCopyAsync(copy);
    await BackupSpace.requireAsync(backup, this.folder);
    await RestoreSources.markAsync(backup, request.stamp, this.flushFolderAsync);
    try {
      await this.copyAsync(backup, copy);
      DatabaseIo.run(copy, () => this.mark(copy, request.madeAt, migrations));
      await FileFlush.flushAsync(copy);
      const made = await RestoreCopy.readAsync(copy);
      await this.requireCopyAsync(copy, request.withCopy(made), migrations);
      await this.flushFolderAsync(this.folder);
      return made;
    }
    catch (error) {
      await this.removeCopyAsync(copy);
      throw error;
    }
  }

  private async requireCopyAsync(file: string, request: RestoreRequest, migrations: readonly Migration[]): Promise<void> {
    if (!await this.isOwnAsync(file, request))
      throw new RuntimeException(Resources.restoredCopyUnknown);
    if (this.isCopySound)
      return;
    DatabaseIo.run(file, () => this.requireKnown(file, migrations));
    const problem = await this.checkAsync(file);
    if (!Object.isNull(problem))
      throw new BackupVerificationException(new ExceptionOptions(problem));
    this.isCopySound = true;
  }

  private async isOwnAsync(file: string, request: RestoreRequest): Promise<boolean> {
    return !Object.isNull(request.copy) && await RestoreCopy.readAsync(file) === request.copy;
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

  private requireKnown(file: string, migrations: readonly Migration[]): void {
    const connection = new DatabaseSync(file, { readOnly: true });
    try {
      this.requireHistory(connection, migrations);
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
    await this.setAsideAsync(request, await this.listTakenAsync(request));
    for (const suffix of Resources.databaseFileSuffixes)
      await this.moveAsync(`${this.file}${suffix}`, this.locateAside(request, suffix));
    await this.flushFolderAsync(aside);
    await this.flushFolderAsync(this.folder);
  }

  private async placeAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<void> {
    const copy = this.locateCopy(request);
    const isPlaced = await this.isOwnAsync(this.file, request);
    await this.setAsideAsync(request, Resources.databaseFileSuffixes.filter(t => t.length > 0 || !isPlaced).map(t => `${this.file}${t}`));
    await this.requireCopyAsync(isPlaced ? this.file : copy, request, migrations);
    if (!isPlaced)
      await this.moveAsync(copy, this.file);
    await this.flushFolderAsync(this.folder);
  }

  private async turnBackAsync(request: RestoreRequest, cause: unknown): Promise<RestoreRequest> {
    try {
      if (request.state === RestoreState.Asked) {
        await this.requireDatabaseAsync();
        return await this.enterAsync(request, RestoreState.Done);
      }
      if (request.state === RestoreState.Placing) {
        if (await this.isOwnAsync(this.file, request)) {
          await this.setAsideAsync(request, [this.locateCopy(request)]);
          await this.moveAsync(this.file, this.locateCopy(request));
        }
        await this.setAsideAsync(request, Resources.databaseFileSuffixes.map(t => `${this.file}${t}`));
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
      await this.setAsideAsync(request, await this.listTakenAsync(request));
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

  private async cleanUpAsync(request: RestoreRequest): Promise<readonly string[]> {
    try {
      const copy = this.locateCopy(request);
      if (Object.isNull(request.copy) || await this.isOwnAsync(copy, request))
        await this.removeCopyAsync(copy);
      else
        await this.setAsideAsync(request, Resources.databaseFileSuffixes.map(t => `${copy}${t}`));
      const found = await this.listFoundAsync(request);
      this.isCleanedUp = true;
      return found;
    }
    catch (error) {
      this.diagnostics.write(Resources.formatRestoreNotCleanedUp(this.file, String(error)));
      return [];
    }
  }

  private async removeCopyAsync(copy: string): Promise<void> {
    for (const suffix of Resources.databaseFileSuffixes)
      await rm(`${copy}${suffix}`, { force: true });
  }

  private async listTakenAsync(request: RestoreRequest): Promise<readonly string[]> {
    const taken: string[] = [];
    for (const suffix of Resources.databaseFileSuffixes)
      if (await FilePresence.existsAsync(this.locateAside(request, suffix)))
        taken.push(`${this.file}${suffix}`);
    return taken;
  }

  private async setAsideAsync(request: RestoreRequest, files: readonly string[]): Promise<void> {
    const found = await DatabaseRestore.listPresentAsync(files);
    if (found.length === 0)
      return;
    const folder = await this.chooseFoundFolderAsync(request, found);
    await mkdir(folder, { recursive: true, mode: Resources.privateFolderMode });
    for (const file of found)
      await this.moveAsync(file, path.join(folder, path.basename(file)));
    await this.flushFolderAsync(folder);
    await this.flushFolderAsync(this.folder);
    this.diagnostics.write(Resources.formatFoundFilesMoved(this.file, folder));
  }

  private async chooseFoundFolderAsync(request: RestoreRequest, files: readonly string[]): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      const folder = Resources.formatFoundFolderName(this.file, request.stamp, attempt);
      if ((await DatabaseRestore.listPresentAsync(files.map(t => path.join(folder, path.basename(t))))).length === 0)
        return folder;
    }
  }

  private async listFoundAsync(request: RestoreRequest): Promise<readonly string[]> {
    const folders: string[] = [];
    for (let attempt = 1; ; attempt++) {
      const folder = Resources.formatFoundFolderName(this.file, request.stamp, attempt);
      if (!await FilePresence.existsAsync(folder))
        return folders;
      folders.push(folder);
    }
  }

  private static async listPresentAsync(files: readonly string[]): Promise<readonly string[]> {
    const present: string[] = [];
    for (const file of files)
      if (await FilePresence.existsAsync(file))
        present.push(file);
    return present;
  }

  private async moveAsync(from: string, to: string): Promise<void> {
    if (!await FilePresence.existsAsync(from))
      return;
    if (await FilePresence.existsAsync(to))
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.formatRestoreBlocked(to)));
    await this.renamer.renameAsync(from, to);
  }

  private async requireDatabaseAsync(): Promise<void> {
    if (!await FilePresence.existsAsync(this.file))
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.restoreWithoutDatabase));
  }

  private locateCopy(request: RestoreRequest): string {
    return Resources.formatRestoringName(this.file, request.stamp);
  }

  private locateFolder(request: RestoreRequest): string {
    return Resources.formatDamagedFolderName(this.file, request.stamp);
  }

  private locateAside(request: RestoreRequest, suffix: string): string {
    return path.join(this.locateFolder(request), `${path.basename(this.file)}${suffix}`);
  }
}
