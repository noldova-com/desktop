/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type BigIntStats, statfsSync } from "node:fs";
import { link, lstat, open, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BackupSpaceException } from "../../exceptions/backup-space.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FolderCreation } from "../files/folder-creation.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupSpace } from "./backup-space.js";
import { CopyFlush } from "./copy-flush.js";
import { DatabaseBackup } from "./database-backup.js";
import { DatabaseIo } from "./database-io.js";
import { DatabaseSnapshot } from "./database-snapshot.js";
import { KnownFile } from "./known-file.js";
import { UncheckedBackup } from "./unchecked-backup.js";

export class DailyCopy {
  private readonly source: string;
  private readonly folder: string;
  private readonly owner: string;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private earlier: readonly string[] = [];
  private guard: BackupGuard | null = null;
  private isBegun: boolean = false;
  private checked: BigIntStats | null = null;

  public readonly stamp: string;
  public readonly file: string;

  public constructor(source: string, folder: string, owner: string, stamp: string, signal: AbortSignal, diagnostics: Writable) {
    this.source = source;
    this.folder = folder;
    this.owner = owner;
    this.stamp = stamp;
    this.file = path.join(folder, Resources.formatDailyCopyName(owner, stamp));
    this.signal = signal;
    this.diagnostics = diagnostics;
  }

  public async makeAsync(checks: BackupChecks): Promise<string | null> {
    await FolderCreation.createAsync(this.folder);
    await checks.runInTurnAsync(async () => {
      await DatabaseBackup.removeLeftoversAsync(this.folder, this.diagnostics);
    });
    this.requireFree(await BackupSpace.measureNeededAsync(this.source));
    this.earlier = (await readdir(this.folder)).filter(t => UncheckedBackup.parse(t)?.owner === this.owner);
    this.guard = await BackupGuard.holdAsync(this.folder);
    await (await open(this.file, Resources.exclusiveWriteFlag, Resources.privateFileMode)).close();
    this.isBegun = true;
    await this.copyAsync();
    await FileFlush.flushAsync(this.file);
    this.checked = await lstat(this.file, { bigint: true });
    const problem = await checks.checkCopyAsync(this.file, this.signal);
    this.signal.throwIfAborted();
    return problem;
  }

  public async publishAsync(target: string): Promise<KnownFile> {
    await DailyCopy.discardAsync(target, Resources.backupSideSuffixes);
    await link(this.file, target);
    let published: KnownFile;
    try {
      await DailyCopy.discardAsync(this.file, Resources.databaseFileSuffixes);
      published = await this.recordAsync(target);
    }
    catch (error) {
      await DailyCopy.discardAsync(target, [String.empty, Resources.recordSuffix]);
      throw error;
    }
    await this.coverAsync();
    return published;
  }

  public async endAsync(): Promise<void> {
    if (Object.isNull(this.guard))
      return;
    try {
      if (this.isBegun)
        await DailyCopy.discardAsync(this.file, Resources.databaseFileSuffixes);
    }
    finally {
      this.guard.release();
      this.guard = null;
    }
  }

  private async recordAsync(target: string): Promise<KnownFile> {
    const status = await lstat(target, { bigint: true });
    if (Object.isNull(this.checked) || !BackupRecord.haveSameContent(this.checked, status))
      throw new RuntimeException(Resources.formatDailyBackupChanged(target));
    await BackupRecord.writeAsync(target, this.diagnostics, status);
    if (Object.isNull(await BackupRetention.findOwnAsync(target)))
      throw new RuntimeException(Resources.formatDailyBackupUnrecorded(target));
    await FileFlush.flushFolderAsync(this.folder);
    return new KnownFile(target, status);
  }

  private async coverAsync(): Promise<void> {
    for (const name of this.earlier)
      try {
        await writeFile(path.join(this.folder, `${name}${Resources.coveredSuffix}`), String.empty, { mode: Resources.privateFileMode });
      }
      catch (error) {
        this.diagnostics.write(Resources.formatBackupNotCovered(path.join(this.folder, name), String(error)));
      }
  }

  private async copyAsync(): Promise<void> {
    const snapshot = await DatabaseSnapshot.openAsync(this.source, Resources.backupGuardWaitMilliseconds, () => this.signal.throwIfAborted());
    try {
      const row = snapshot.connection.prepare(Resources.pageSizeStatement).get();
      const pageSize = Number(row?.[Resources.pageSizeColumn]);
      await CopyFlush.runAsync(this.file, flush => DatabaseIo.runAsync(this.file, async () => {
        await backup(snapshot.connection, this.file, {
          rate: Resources.backupStepBytes / pageSize,
          progress: t => {
            this.checkStep(t.remainingPages * pageSize);
            flush.note((t.totalPages - t.remainingPages) * pageSize);
          }
        });
      }));
    }
    finally {
      snapshot.close();
    }
    DatabaseIo.run(this.file, () => {
      const copy = new DatabaseSync(this.file);
      try {
        copy.exec(Resources.rollbackJournalStatement);
      }
      finally {
        copy.close();
      }
    });
  }

  private checkStep(bytes: number): void {
    this.signal.throwIfAborted();
    this.requireFree(bytes);
  }

  private requireFree(bytes: number): void {
    const needed = bytes + Resources.dailyBackupSpaceReserve;
    const status = statfsSync(this.folder);
    const free = status.bavail * status.bsize;
    if (free < needed)
      throw new BackupSpaceException(this.source, this.folder, needed, free);
  }

  private static async discardAsync(file: string, suffixes: readonly string[]): Promise<void> {
    for (const suffix of suffixes)
      await rm(`${file}${suffix}`, { force: true });
  }
}
