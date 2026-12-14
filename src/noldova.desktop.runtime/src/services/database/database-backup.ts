/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { unlinkSync, writeFileSync } from "node:fs";
import { link, open, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { StartupCancelledException } from "../../exceptions/startup-cancelled.exception.js";
import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { StartProgress } from "../lifetime/start-progress.js";
import { BackupVerification } from "./backup-verification.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";

export class DatabaseBackup {
  public static async createAsync(
    source: DatabaseSync,
    folder: string,
    name: string,
    waitMilliseconds: number = Resources.backupGuardWaitMilliseconds,
    series: string | null = null,
    diagnostics: Writable = process.stderr,
    progress: StartProgress = StartProgress.none): Promise<string> {
    await FolderCreation.createAsync(folder);
    await BackupSpace.requireAsync(source.location(), folder);
    const guard = await BackupGuard.holdAsync(folder, waitMilliseconds);
    let target: string;
    try {
      target = await DatabaseBackup.copyAsync(source, path.join(folder, name), progress);
      await BackupRecord.writeAsync(target, diagnostics);
    }
    finally {
      guard.release();
    }
    if (!Object.isNull(series))
      await BackupRetention.trimSeriesAsync(target, series, diagnostics);
    return target;
  }

  public static async linkAsync(
    backup: string,
    name: string,
    waitMilliseconds: number = Resources.backupGuardWaitMilliseconds,
    diagnostics: Writable = process.stderr): Promise<string | null> {
    const folder = path.dirname(backup);
    const target = path.join(folder, name);
    try {
      const guard = await BackupGuard.holdAsync(folder, waitMilliseconds);
      try {
        if (!await FilePresence.existsAsync(target))
          for (const suffix of Resources.backupSideSuffixes)
            await rm(`${target}${suffix}`, { force: true });
        await link(backup, target);
        await rm(`${backup}${Resources.recordSuffix}`, { force: true });
        await BackupRecord.writeAsync(backup, diagnostics);
        await BackupRecord.writeAsync(target, diagnostics);
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatUpdateBackupNotLinked(backup, target, String(error)));
      return null;
    }
    return target;
  }

  public static async removeLeftoversAsync(
    folder: string,
    diagnostics: Writable = process.stderr,
    waitMilliseconds: number = Resources.backupSweepWaitMilliseconds): Promise<readonly string[]> {
    let guard: BackupGuard | null = null;
    try {
      if (!await FilePresence.existsAsync(folder))
        return [];
      guard = await BackupGuard.holdAloneAsync(folder, waitMilliseconds);
      return Object.isNull(guard) ? [] : await DatabaseBackup.removeEachAsync(folder, await readdir(folder), diagnostics);
    }
    catch (error) {
      diagnostics.write(Resources.formatLeftoversNotChecked(folder, String(error)));
      return [];
    }
    finally {
      guard?.release();
    }
  }

  public static verify(file: string): void {
    let results: unknown[];
    try {
      const check = new DatabaseSync(file, { readOnly: true });
      try {
        results = check.prepare(Resources.integrityCheckStatement).all().map(t => t[Resources.integrityCheckColumn]);
      }
      finally {
        check.close();
      }
    }
    catch (error) {
      throw new BackupVerificationException(new ExceptionOptions(error));
    }
    BackupVerification.requireVerified(results);
  }

  private static async checkCopyAsync(file: string, progress: StartProgress): Promise<void> {
    if (Object.isNull(progress.file))
      return BackupVerification.verifyAsync(file);
    const id = randomUUID();
    const permit = `${progress.file}.${id}`;
    writeFileSync(permit, String.empty, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    progress.report(`${Resources.verifyActivity} ${id}`);
    try {
      await BackupVerification.verifyAsync(file);
    }
    finally {
      progress.report();
      try {
        unlinkSync(permit);
      }
      catch (error) {
        if (!SystemErrorCode.is(error, Resources.missingFileCode))
          throw error;
        await rm(`${permit}${Resources.quitSuffix}`, { force: true });
        throw new StartupCancelledException();
      }
    }
  }

  private static async removeEachAsync(folder: string, names: readonly string[], diagnostics: Writable): Promise<readonly string[]> {
    const removed: string[] = [];
    for (const name of names.filter(t => Resources.databaseFileSuffixes.some(u => t.endsWith(`${Resources.backupExtension}${Resources.temporarySuffix}${u}`))).sort())
      try {
        await rm(path.join(folder, name), { force: true });
        removed.push(name);
      }
      catch (error) {
        diagnostics.write(Resources.formatLeftoverNotRemoved(path.join(folder, name), String(error)));
      }
    return removed;
  }

  private static async copyAsync(source: DatabaseSync, target: string, progress: StartProgress): Promise<string> {
    const temporary = `${target}${Resources.temporarySuffix}`;
    await (await open(temporary, Resources.exclusiveWriteFlag, Resources.privateFileMode)).close();
    try {
      progress.report(Resources.copyActivity);
      await DatabaseIo.runAsync(temporary, () => backup(source, temporary, { rate: Resources.backupPagesPerStep, progress: () => progress.report(Resources.copyActivity) }));
      DatabaseIo.run(temporary, () => {
        const copy = new DatabaseSync(temporary);
        try {
          copy.exec(Resources.rollbackJournalStatement);
        }
        finally {
          copy.close();
        }
      });
      await DatabaseBackup.checkCopyAsync(temporary, progress);
      if (!await FilePresence.existsAsync(target))
        for (const suffix of Resources.backupSideSuffixes)
          await rm(`${target}${suffix}`, { force: true });
      await link(temporary, target);
      return target;
    }
    finally {
      for (const suffix of Resources.databaseFileSuffixes)
        await rm(`${temporary}${suffix}`, { force: true });
    }
  }
}
