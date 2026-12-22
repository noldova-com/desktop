/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { statfsSync } from "node:fs";
import { link, open, rm } from "node:fs/promises";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BackupSpaceException } from "../../exceptions/backup-space.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import { Resources } from "../../resources.js";
import { FolderCreation } from "../files/folder-creation.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";
import { DatabaseSnapshot } from "./database-snapshot.js";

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
    this.requireFree(await BackupSpace.measureNeededAsync(this.source));
    const series = Resources.formatDailyBackupSeries(owner);
    const target = path.join(this.folder, Resources.formatDailyBackupName(owner, Resources.formatTimestamp(moment)));
    const guard = await BackupGuard.holdAsync(this.folder);
    try {
      const problem = await this.publishAsync(target, checks);
      if (!Object.isNull(problem))
        return problem;
      await BackupRecord.writeAsync(target, this.diagnostics);
      if (Object.isNull(await BackupRetention.findOwnAsync(target))) {
        await rm(target, { force: true });
        throw new RuntimeException(Resources.formatDailyBackupUnrecorded(target));
      }
    }
    finally {
      guard.release();
    }
    await BackupRetention.trimSeriesAsync(target, series, this.diagnostics);
    return null;
  }

  private async publishAsync(target: string, checks: BackupChecks): Promise<string | null> {
    const temporary = `${target}${Resources.temporarySuffix}`;
    await (await open(temporary, Resources.exclusiveWriteFlag, Resources.privateFileMode)).close();
    try {
      await this.copyAsync(temporary);
      const problem = await checks.checkCopyAsync(temporary, this.signal);
      if (!Object.isNull(problem))
        return problem;
      this.signal.throwIfAborted();
      await link(temporary, target);
      for (const suffix of Resources.backupSideSuffixes)
        await rm(`${target}${suffix}`, { force: true });
      return null;
    }
    finally {
      for (const suffix of Resources.databaseFileSuffixes)
        await rm(`${temporary}${suffix}`, { force: true });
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
}
