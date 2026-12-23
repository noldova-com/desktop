/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";

export class BackupRetention {
  public static async trimAsync(folder: string, kept: readonly string[], moment: Date, diagnostics: Writable, activeModules: ReadonlySet<string>): Promise<void> {
    const owners = new Set([Resources.reservedModuleId, ...activeModules]);
    await BackupRetention.removeOlderAsync(folder, names => BackupRetention.listSeries(names, owners), kept, Resources.formatTimestamp(moment), diagnostics);
  }

  public static async trimSeriesAsync(file: string, series: string, diagnostics: Writable): Promise<void> {
    const name = BackupFileName.parse(path.basename(file), series);
    if (!Object.isNull(name))
      await BackupRetention.removeOlderAsync(path.dirname(file), () => [series], [file], name.stamp, diagnostics);
  }

  public static async removeUnfinishedAsync(folder: string, series: string, diagnostics: Writable): Promise<void> {
    const guard = await BackupGuard.holdAloneAsync(folder);
    if (Object.isNull(guard)) {
      diagnostics.write(Resources.formatOlderBackupsBusy(folder));
      return;
    }
    try {
      const names = await readdir(folder);
      for (const name of names.filter(t => !Object.isNull(BackupFileName.parse(t, series)) && !BackupRetention.isKept(names, t))) {
        const file = path.join(folder, name);
        if ((await lstat(file)).isFile() && !await BackupRecord.isRecordedAsync(file))
          await BackupRetention.removeAsync(file, [String.empty, ...Resources.backupSideSuffixes], diagnostics);
      }
    }
    finally {
      guard.release();
    }
  }

  public static async findNewestAsync(folder: string, owner: string): Promise<string | null> {
    const newest = (await BackupRetention.listOwnCheckedAsync(folder, owner)).at(0);
    return Object.isUndefined(newest) ? null : path.join(folder, newest.name);
  }

  public static listOwnCheckedAsync(folder: string, owner: string): Promise<readonly BackupFileName[]> {
    return BackupRetention.listCheckedAsync(
      folder, [`${owner}${Resources.backupInfix}`, Resources.formatUpdateBackupSeries(owner), Resources.formatDailyBackupSeries(owner)]);
  }

  public static async listCheckedAsync(folder: string, series: readonly string[]): Promise<readonly BackupFileName[]> {
    const found: BackupFileName[] = [];
    for (const name of await FilePresence.unlessMissingAsync(readdir(folder)) ?? [])
      for (const parsed of series.map(t => BackupFileName.parse(name, t)))
        if (!Object.isNull(parsed) && await BackupRetention.isVerifiedAsync(path.join(folder, name)))
          found.push(parsed);
    return found.sort((a, b) => b.compare(a));
  }

  public static async findOwnAsync(file: string): Promise<BigIntStats | null> {
    const status = await lstat(file, { bigint: true });
    return status.isFile() && status.nlink <= 1n && await BackupRecord.matchesAsync(file, status) ? status : null;
  }

  public static async removeUnneededAsync(file: string, days: number, diagnostics: Writable): Promise<void> {
    const folder = path.dirname(file);
    const guard = await BackupGuard.holdAloneAsync(folder);
    if (Object.isNull(guard)) {
      diagnostics.write(Resources.formatOlderBackupsBusy(folder));
      return;
    }
    try {
      const status = await BackupRetention.findOwnAsync(file);
      if (Object.isNull(status) || await FilePresence.existsAsync(`${file}${Resources.restoredSuffix}`))
        return;
      await BackupRetention.removeAsync(file, [String.empty, ...Resources.backupSideSuffixes], diagnostics);
      if (!await FilePresence.existsAsync(file))
        diagnostics.write(Resources.formatUnneededBackupRemoved(file, Number(status.size), days));
    }
    finally {
      guard.release();
    }
  }

  public static async listRecordedAsync(folder: string, series: string): Promise<readonly string[]> {
    const names = await readdir(folder);
    const files: string[] = [];
    for (const backup of names.map(t => BackupFileName.parse(t, series)).filter(t => !Object.isNull(t)).sort((a, b) => a.compare(b))) {
      const file = path.join(folder, backup.name);
      if ((await FilePresence.unlessMissingAsync(lstat(file)))?.isFile() === true && await BackupRecord.isRecordedAsync(file) && !await BackupRecord.isUnreadableAsync(file))
        files.push(file);
    }
    return files;
  }

  public static async removeCoveredAsync(folder: string, files: readonly string[], diagnostics: Writable): Promise<void> {
    if (files.length === 0)
      return;
    const guard = await BackupGuard.holdAloneAsync(folder);
    if (Object.isNull(guard)) {
      diagnostics.write(Resources.formatOlderBackupsBusy(folder));
      return;
    }
    try {
      for (const file of files) {
        await BackupRetention.removeAsync(file, [Resources.heldSuffix, Resources.letGoSuffix], diagnostics);
        await BackupRetention.removeAsync(file, [String.empty, ...Resources.backupSideSuffixes], diagnostics);
      }
    }
    finally {
      guard.release();
    }
  }

  public static async removeHeldAsync(file: string, diagnostics: Writable): Promise<boolean> {
    await BackupRetention.removeAsync(file, [String.empty, ...Resources.backupSideSuffixes], diagnostics);
    return !await FilePresence.existsAsync(file) || await FilePresence.existsAsync(`${file}${Resources.restoredSuffix}`);
  }

  private static async removeOlderAsync(
    folder: string,
    listSeries: (names: readonly string[]) => readonly string[],
    kept: readonly string[],
    through: string,
    diagnostics: Writable): Promise<void> {
    try {
      if (!await FilePresence.existsAsync(folder))
        return;
      const guard = await BackupGuard.holdAloneAsync(folder);
      if (Object.isNull(guard)) {
        diagnostics.write(Resources.formatOlderBackupsBusy(folder));
        return;
      }
      try {
        const names = await readdir(folder);
        const resolved = kept.map(t => path.resolve(t));
        for (const start of listSeries(names))
          await BackupRetention.removeSeriesAsync(folder, names, start, resolved, through, diagnostics);
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupsNotChecked(folder, String(error)));
    }
  }

  private static listSeries(names: readonly string[], owners: ReadonlySet<string>): readonly string[] {
    const series = new Set<string>();
    for (const name of names) {
      const match = Resources.backupSeriesPattern.exec(name);
      if (Object.isNull(match))
        continue;
      const start = String(match[1]);
      const infix = start.endsWith(Resources.dailyBackupInfix) ? Resources.dailyBackupInfix : Resources.backupInfix;
      if (start.endsWith(Resources.updateBackupInfix) || owners.has(start.slice(0, -infix.length)))
        series.add(start);
    }
    return [...series];
  }

  private static async removeSeriesAsync(
    folder: string,
    names: readonly string[],
    series: string,
    kept: readonly string[],
    through: string,
    diagnostics: Writable): Promise<void> {
    const files: BackupFileName[] = [];
    const verified: BackupFileName[] = [];
    for (const name of names) {
      const parsed = BackupFileName.parse(name, series);
      if (Object.isNull(parsed) || parsed.stamp > through || BackupRetention.isKept(names, name))
        continue;
      const file = path.join(folder, name);
      const status = await lstat(file, { bigint: true });
      if (!status.isFile() || await BackupRecord.isUnreadableAsync(file))
        continue;
      files.push(parsed);
      if (await BackupRecord.matchesAsync(file, status))
        verified.push(parsed);
    }
    const own = verified.filter(t => kept.includes(path.resolve(folder, t.name)));
    const newest = verified.sort((a, b) => b.compare(a)).at(0);
    const older = own.length > 0 ? files.filter(t => !own.includes(t)) : files.filter(t => !Object.isUndefined(newest) && t.compare(newest) < 0);
    for (const backup of older)
      await BackupRetention.removeAsync(path.join(folder, backup.name), [String.empty, ...Resources.backupSideSuffixes], diagnostics);
    const orphans = names.filter(t => Resources.backupSideSuffixes.some(u =>
      t.endsWith(u) && !names.includes(t.slice(0, -u.length)) && !Object.isNull(BackupFileName.parse(t.slice(0, -u.length), series))));
    for (const orphan of orphans)
      await BackupRetention.removeAsync(path.join(folder, orphan), [String.empty], diagnostics);
  }

  private static isKept(names: readonly string[], name: string): boolean {
    return [Resources.unreportedSuffix, Resources.heldSuffix, Resources.restoredSuffix].some(t => names.includes(`${name}${t}`));
  }

  private static async isVerifiedAsync(file: string): Promise<boolean> {
    const status = await lstat(file, { bigint: true });
    return status.isFile() && await BackupRecord.matchesAsync(file, status);
  }

  private static async removeAsync(file: string, suffixes: readonly string[], diagnostics: Writable): Promise<void> {
    try {
      for (const suffix of suffixes)
        if (!await BackupRetention.discardAsync(`${file}${suffix}`))
          return;
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupNotRemoved(file, String(error)));
    }
  }

  private static async discardAsync(file: string): Promise<boolean> {
    for (let attempt = 1; ; attempt++) {
      if (await FilePresence.existsAsync(`${file}${Resources.restoredSuffix}`))
        return false;
      try {
        await rm(file, { force: true });
        return true;
      }
      catch (error) {
        if (attempt >= Resources.replaceAttempts || !SystemErrorCode.isAny(error, Resources.busyFileErrorCodes))
          throw error;
      }
      await delay(Resources.replaceRetryDelay);
    }
  }
}
