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
import { DatabaseIo } from "./database-io.js";
import { DatabaseSnapshot } from "./database-snapshot.js";
import { UncheckedBackup } from "./unchecked-backup.js";

export class DailyCopy {
  private readonly source: string;
  private readonly folder: string;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;

  public constructor(source: string, folder: string, signal: AbortSignal, diagnostics: Writable) {
    this.source = source;
    this.folder = folder;
    this.signal = signal;
    this.diagnostics = diagnostics;
  }

  public async makeAsync(owner: string, moment: Date, checks: BackupChecks): Promise<string | null> {
    await FolderCreation.createAsync(this.folder);
    const series = Resources.formatDailyBackupSeries(owner);
    await checks.runInTurnAsync(() => BackupRetention.removeUnfinishedAsync(this.folder, series, this.diagnostics));
    this.requireFree(await BackupSpace.measureNeededAsync(this.source));
    const earlier = (await readdir(this.folder)).filter(t => UncheckedBackup.parse(t)?.owner === owner);
    const target = path.join(this.folder, Resources.formatDailyBackupName(owner, Resources.formatTimestamp(moment)));
    const guard = await BackupGuard.holdAsync(this.folder);
    try {
      const problem = await this.publishAsync(target, checks);
      if (!Object.isNull(problem))
        return problem;
      await this.coverAsync(earlier);
    }
    finally {
      guard.release();
    }
    await checks.runInTurnAsync(() => BackupRetention.keepOnlyAsync(target, series, this.diagnostics));
    return null;
  }

  private async publishAsync(target: string, checks: BackupChecks): Promise<string | null> {
    const temporary = `${target}${Resources.temporarySuffix}`;
    await (await open(temporary, Resources.exclusiveWriteFlag, Resources.privateFileMode)).close();
    try {
      await this.copyAsync(temporary);
      await FileFlush.flushAsync(temporary);
      const checked = await lstat(temporary, { bigint: true });
      const problem = await checks.checkCopyAsync(temporary, this.signal);
      if (!Object.isNull(problem))
        return problem;
      this.signal.throwIfAborted();
      await DailyCopy.discardAsync(target, Resources.backupSideSuffixes);
      await link(temporary, target);
      try {
        await DailyCopy.discardAsync(temporary, Resources.databaseFileSuffixes);
        await this.recordAsync(target, checked);
      }
      catch (error) {
        await DailyCopy.discardAsync(target, [String.empty, Resources.recordSuffix]);
        throw error;
      }
      return null;
    }
    finally {
      await DailyCopy.discardAsync(temporary, Resources.databaseFileSuffixes);
    }
  }

  private async recordAsync(target: string, checked: BigIntStats): Promise<void> {
    const status = await lstat(target, { bigint: true });
    if (!BackupRecord.haveSameContent(checked, status))
      throw new RuntimeException(Resources.formatDailyBackupChanged(target));
    await BackupRecord.writeAsync(target, this.diagnostics, status);
    if (Object.isNull(await BackupRetention.findOwnAsync(target)))
      throw new RuntimeException(Resources.formatDailyBackupUnrecorded(target));
    await FileFlush.flushAsync(`${target}${Resources.recordSuffix}`);
    await FileFlush.flushFolderAsync(this.folder);
  }

  private async coverAsync(earlier: readonly string[]): Promise<void> {
    for (const name of earlier)
      try {
        await writeFile(path.join(this.folder, `${name}${Resources.coveredSuffix}`), String.empty, { mode: Resources.privateFileMode });
      }
      catch (error) {
        this.diagnostics.write(Resources.formatBackupNotCovered(path.join(this.folder, name), String(error)));
      }
  }

  private async copyAsync(temporary: string): Promise<void> {
    const snapshot = await DatabaseSnapshot.openAsync(this.source, Resources.backupGuardWaitMilliseconds, () => this.signal.throwIfAborted());
    try {
      const row = snapshot.connection.prepare(Resources.pageSizeStatement).get();
      const pageSize = Number(row?.[Resources.pageSizeColumn]);
      await DatabaseIo.runAsync(temporary, () => backup(snapshot.connection, temporary, {
        rate: Resources.backupPagesPerStep,
        progress: t => this.checkStep(t.remainingPages * pageSize)
      }));
    }
    finally {
      snapshot.close();
    }
    DatabaseIo.run(temporary, () => {
      const copy = new DatabaseSync(temporary);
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
