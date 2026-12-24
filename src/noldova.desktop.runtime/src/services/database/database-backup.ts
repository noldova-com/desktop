/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { chmod, link, lstat, mkdir, open, readdir, rm, rmdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { StartupCancelledException } from "../../exceptions/startup-cancelled.exception.js";
import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { FileClone } from "../files/file-clone.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { HeldFileRetry } from "../files/held-file-retry.js";
import { StartProgress } from "../lifetime/start-progress.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupVerification } from "./backup-verification.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";
import { DatabaseSnapshot } from "./database-snapshot.js";
import { UncheckedBackup } from "./unchecked-backup.js";
import { UpdateCopy } from "./update-copy.js";

export class DatabaseBackup {
  public static async createAsync(
    source: DatabaseSync,
    folder: string,
    name: string,
    waitMilliseconds: number = Resources.backupGuardWaitMilliseconds,
    series: string | null = null,
    diagnostics: Writable = process.stderr,
    progress: StartProgress = StartProgress.none,
    writeLocked: boolean = false,
    pauseMilliseconds: number = Resources.replaceRetryDelay): Promise<string> {
    await FolderCreation.createAsync(folder);
    const clone = writeLocked ? await DatabaseBackup.findCloneableAsync(source.location()) : null;
    if (Object.isNull(clone))
      await BackupSpace.requireAsync(source.location(), folder);
    const guard = await BackupGuard.holdAsync(folder, waitMilliseconds);
    const target = path.join(folder, name);
    let isChecked: boolean;
    try {
      isChecked = await DatabaseBackup.copyAsync(source, target, progress, clone, diagnostics, waitMilliseconds, pauseMilliseconds);
      if (isChecked)
        await BackupRecord.writeAsync(target, diagnostics);
    }
    finally {
      guard.release();
    }
    if (isChecked && !Object.isNull(series))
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

  private static async findCloneableAsync(file: string | null): Promise<string | null> {
    if (Object.isNull(file))
      return null;
    return ((await FilePresence.unlessMissingAsync(stat(`${file}${Resources.writeAheadLogSuffix}`)))?.size ?? 0) === 0 ? file : null;
  }

  private static async takeUpdateCopyAsync(file: string, target: string, progress: StartProgress, diagnostics: Writable): Promise<boolean> {
    const owner = UncheckedBackup.parse(path.basename(target))?.owner;
    const copy = Object.isUndefined(owner) ? null : await UpdateCopy.findAsync(path.dirname(target), owner, diagnostics);
    if (Object.isNull(copy))
      return false;
    let isTaken = false;
    await DatabaseBackup.runCancellableAsync(progress, async (_id, report) => {
      isTaken = await copy.takeAsync(file, target, report, diagnostics);
    });
    return isTaken;
  }

  private static async runCancellableAsync(progress: StartProgress, actionAsync: (id: string, report: () => void) => Promise<void>): Promise<void> {
    if (Object.isNull(progress.file)) {
      await actionAsync(String.empty, () => progress.report());
      return;
    }
    const id = randomUUID();
    const permit = `${progress.file}.${id}`;
    writeFileSync(permit, String.empty, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    try {
      await actionAsync(id, () => {
        progress.report(`${Resources.copyActivity} ${id}`);
        if (!existsSync(permit))
          throw new StartupCancelledException();
      });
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

  private static async copyAndCheckAsync(source: DatabaseSync, temporary: string, progress: StartProgress, id: string, report: () => void,
    isCloned: boolean, isChecked: boolean, waitMilliseconds: number): Promise<void> {
    report();
    if (!isCloned)
      await DatabaseBackup.copyOnlineAsync(source, temporary, waitMilliseconds, report);
    DatabaseIo.run(temporary, () => {
      const copy = new DatabaseSync(temporary);
      try {
        copy.exec(Resources.rollbackJournalStatement);
      }
      finally {
        copy.close();
      }
    });
    report();
    if (!isChecked)
      return;
    progress.report(`${Resources.verifyActivity} ${id}`);
    await BackupVerification.verifyAsync(temporary);
  }

  private static async copyOnlineAsync(source: DatabaseSync, temporary: string, waitMilliseconds: number, report: () => void): Promise<void> {
    const file = source.location();
    const snapshot = Object.isNull(file) ? null : await DatabaseSnapshot.openAsync(file, waitMilliseconds, report);
    try {
      await DatabaseIo.runAsync(temporary, () => backup(snapshot?.connection ?? source, temporary, { rate: Resources.backupPagesPerStep, progress: report }));
    }
    finally {
      snapshot?.close();
    }
  }

  private static async cloneAsync(file: string, temporary: string, diagnostics: Writable): Promise<boolean> {
    const clone = FileClone.create();
    if (!clone.isSupported)
      return false;
    const folder = `${temporary}${Resources.cloneFolderSuffix}`;
    try {
      await mkdir(folder, { mode: Resources.privateFolderMode });
    }
    catch (error) {
      diagnostics.write(Resources.formatDatabaseNotCloned(file, String(error)));
      return false;
    }
    try {
      const staged = path.join(folder, path.basename(temporary));
      if (!clone.clone(file, staged))
        return false;
      await chmod(staged, Resources.privateFileMode);
      await link(staged, temporary);
      return true;
    }
    catch (error) {
      diagnostics.write(Resources.formatDatabaseNotCloned(file, String(error)));
      return false;
    }
    finally {
      await DatabaseBackup.removeCloneFolderAsync(folder).catch((error: unknown) => {
        diagnostics.write(Resources.formatCloneFolderNotRemoved(folder, String(error)));
      });
    }
  }

  private static async removeCloneFolderAsync(folder: string): Promise<boolean> {
    if (!(await lstat(folder)).isDirectory())
      return false;
    await rm(path.join(folder, path.basename(folder, Resources.cloneFolderSuffix)), { force: true });
    if ((await readdir(folder)).length > 0)
      return false;
    await rmdir(folder);
    return true;
  }

  private static async removeEachAsync(folder: string, names: readonly string[], diagnostics: Writable): Promise<readonly string[]> {
    const removed: string[] = [];
    for (const name of names.filter(t => BackupFileName.isLeftover(t)).sort())
      try {
        if (name.endsWith(Resources.cloneFolderSuffix)) {
          if (!await DatabaseBackup.removeCloneFolderAsync(path.join(folder, name)))
            continue;
        }
        else
          await DatabaseBackup.removeLeftoverAsync(path.join(folder, name), diagnostics);
        removed.push(name);
      }
      catch (error) {
        diagnostics.write(Resources.formatLeftoverNotRemoved(path.join(folder, name), String(error)));
      }
    return removed;
  }

  private static async removeLeftoverAsync(file: string, diagnostics: Writable): Promise<void> {
    if (!file.endsWith(Resources.temporarySuffix)) {
      await rm(file, { force: true });
      return;
    }
    const backup = file.slice(0, -Resources.temporarySuffix.length);
    const status = await FilePresence.unlessMissingAsync(lstat(backup, { bigint: true }));
    const isRecorded = !Object.isNull(status) && await BackupRecord.matchesAsync(backup, status);
    await rm(file, { force: true });
    if (!isRecorded)
      return;
    await rm(`${backup}${Resources.recordSuffix}`, { force: true });
    await BackupRecord.writeAsync(backup, diagnostics);
  }

  private static async copyAsync(source: DatabaseSync, target: string, progress: StartProgress, clone: string | null, diagnostics: Writable,
    waitMilliseconds: number, pauseMilliseconds: number): Promise<boolean> {
    const temporary = `${target}${Resources.temporarySuffix}`;
    const isCloned = !Object.isNull(clone) && await DatabaseBackup.cloneAsync(clone, temporary, diagnostics);
    const isChecked = !isCloned || Object.isNull(UncheckedBackup.parse(path.basename(target)));
    if (!isCloned) {
      if (!Object.isNull(clone)) {
        if (await DatabaseBackup.takeUpdateCopyAsync(clone, target, progress, diagnostics))
          return true;
        await BackupSpace.requireAsync(clone, path.dirname(target));
      }
      await (await open(temporary, Resources.exclusiveWriteFlag, Resources.privateFileMode)).close();
    }
    try {
      await DatabaseBackup.runCancellableAsync(progress, (id, report) =>
        DatabaseBackup.copyAndCheckAsync(source, temporary, progress, id, report, isCloned, isChecked, waitMilliseconds));
      if (!await FilePresence.existsAsync(target)) {
        for (const suffix of Resources.backupSideSuffixes)
          await rm(`${target}${suffix}`, { force: true });
        if (!isChecked)
          await writeFile(`${target}${Resources.uncheckedSuffix}`, String.empty, { mode: Resources.privateFileMode });
      }
      await link(temporary, target);
      return isChecked;
    }
    finally {
      for (const suffix of Resources.databaseFileSuffixes)
        await DatabaseBackup.discardAsync(`${temporary}${suffix}`, diagnostics, pauseMilliseconds);
    }
  }

  private static async discardAsync(file: string, diagnostics: Writable, pauseMilliseconds: number): Promise<void> {
    try {
      await HeldFileRetry.runAsync(() => rm(file, { force: true }), pauseMilliseconds);
    }
    catch (error) {
      diagnostics.write(Resources.formatTemporaryBackupNotRemoved(file, String(error)));
    }
  }
}
