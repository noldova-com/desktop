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

import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import type { Migration } from "../../models/migration.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import type { FileRenamer } from "../files/file-renamer.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";
import { MigrationHistory } from "./migration-history.js";
import { RestoreRequest } from "./restore-request.js";

export class DatabaseRestore {
  private readonly file: string;
  private readonly owner: string;
  private readonly backupsFolder: string;
  private readonly renamer: FileRenamer;
  private readonly checkAsync: (file: string) => Promise<string | null>;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private readonly folder: string;
  private readonly restoring: string;

  public constructor(file: string, owner: string, backupsFolder: string, renamer: FileRenamer, checkAsync: (file: string) => Promise<string | null>,
    signal: AbortSignal, diagnostics: Writable) {
    this.file = file;
    this.owner = owner;
    this.backupsFolder = backupsFolder;
    this.renamer = renamer;
    this.checkAsync = checkAsync;
    this.signal = signal;
    this.diagnostics = diagnostics;
    this.folder = path.dirname(file);
    this.restoring = `${file}${Resources.restoringSuffix}`;
  }

  public async runAsync(migrations: readonly Migration[]): Promise<unknown> {
    const request = await RestoreRequest.readAsync(this.file);
    if (Object.isNull(request))
      return null;
    const aside = Resources.formatDamagedFolderName(this.file, request.stamp);
    try {
      if (await FilePresence.existsAsync(this.restoring))
        await this.requireSoundAsync(this.restoring);
      else if (!await this.isDoneAsync(aside))
        await this.stageAsync(request, migrations);
      if (await FilePresence.existsAsync(this.restoring))
        await this.exchangeAsync(aside);
    }
    catch (error) {
      if (this.signal.aborted)
        throw new RestoreUnfinishedException(this.file, new ExceptionOptions(error));
      await this.putBackAsync(aside, error);
      await rm(this.restoring, { force: true });
      await RestoreRequest.removeAsync(this.file);
      this.diagnostics.write(Resources.formatDatabaseNotRestored(this.file, request.backup, String(error)));
      return error;
    }
    await RestoreRequest.removeAsync(this.file);
    this.diagnostics.write(Resources.formatDatabaseRestored(this.file, request.backup, aside));
    return null;
  }

  private async isDoneAsync(aside: string): Promise<boolean> {
    return await FilePresence.existsAsync(this.file) && await FilePresence.existsAsync(path.join(aside, path.basename(this.file)));
  }

  private async stageAsync(request: RestoreRequest, migrations: readonly Migration[]): Promise<void> {
    const backup = path.join(this.backupsFolder, request.backup);
    const temporary = `${this.restoring}${Resources.temporarySuffix}`;
    await BackupSpace.requireAsync(backup, this.folder);
    try {
      await this.copyAsync(backup, temporary);
      DatabaseIo.run(temporary, () => this.mark(temporary, request.madeAt, migrations));
      await this.requireSoundAsync(temporary);
      await FileFlush.flushAsync(temporary);
      await this.renamer.renameAsync(temporary, this.restoring);
      await FileFlush.flushFolderAsync(this.folder);
    }
    finally {
      for (const suffix of Resources.databaseFileSuffixes)
        await rm(`${temporary}${suffix}`, { force: true });
    }
  }

  private async requireSoundAsync(file: string): Promise<void> {
    const problem = await this.checkAsync(file);
    if (!Object.isNull(problem))
      throw new BackupVerificationException(new ExceptionOptions(problem));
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
      connection.exec(Resources.rollbackJournalStatement);
      MigrationHistory.prepare(connection, Resources.formatModuleDatabaseName(this.owner), migrations);
      connection.exec(Resources.createRestoredStatement);
      connection.exec(Resources.clearRestoredStatement);
      connection.prepare(Resources.insertRestoredStatement).run(madeAt.toISOString());
    }
    finally {
      connection.close();
    }
  }

  private async exchangeAsync(aside: string): Promise<void> {
    await mkdir(aside, { recursive: true, mode: Resources.privateFolderMode });
    for (const suffix of Resources.databaseFileSuffixes)
      await this.moveAsync(`${this.file}${suffix}`, this.locateAside(aside, suffix));
    await FileFlush.flushFolderAsync(aside);
    await FileFlush.flushFolderAsync(this.folder);
    await this.renamer.renameAsync(this.restoring, this.file);
    await FileFlush.flushFolderAsync(this.folder);
  }

  private async putBackAsync(aside: string, cause: unknown): Promise<void> {
    try {
      for (const suffix of [...Resources.databaseFileSuffixes].reverse())
        await this.moveAsync(this.locateAside(aside, suffix), `${this.file}${suffix}`);
      if ((await FilePresence.unlessMissingAsync(readdir(aside)))?.length === 0)
        await rmdir(aside);
      await FileFlush.flushFolderAsync(this.folder);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatDatabaseNotPutBack(this.file, aside, String(error)));
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(cause));
    }
    if (!await FilePresence.existsAsync(this.file))
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(cause));
  }

  private async moveAsync(from: string, to: string): Promise<void> {
    if (!await FilePresence.existsAsync(from))
      return;
    if (await FilePresence.existsAsync(to))
      throw new RestoreUnfinishedException(this.file);
    await this.renamer.renameAsync(from, to);
  }

  private locateAside(aside: string, suffix: string): string {
    return path.join(aside, `${path.basename(this.file)}${suffix}`);
  }
}
