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

import { BackupsFolderException } from "../../exceptions/backups-folder.exception.js";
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

  public static async findNewestAsync(folder: string, owner: string): Promise<string | null> {
    const newest = (await BackupRetention.listOwnCheckedAsync(folder, owner)).at(0);
    return Object.isUndefined(newest) ? null : path.join(folder, newest.name);
  }

  public static async findCheckedMomentAsync(folder: string, owner: string): Promise<Date | null> {
    if (!await FilePresence.existsAsync(folder))
      return null;
    const guard = await BackupGuard.holdWhenFreeAsync(folder);
    try {
      return (await BackupRetention.listOwnCheckedAsync(folder, owner)).at(0)?.moment ?? null;
    }
    finally {
      guard.release();
    }
  }

  public static listOwnCheckedAsync(folder: string, owner: string): Promise<readonly BackupFileName[]> {
    return BackupRetention.listCheckedAsync(folder, BackupRetention.listOwnSeries(owner));
  }

  public static async isFolderReadableAsync(folder: string): Promise<boolean> {
    try {
      await BackupRetention.readNamesAsync(folder);
      return true;
    }
    catch {
      return false;
    }
  }

  public static async tellUnreadableAsync(folder: string, owner: string, diagnostics: Writable): Promise<void> {
    for (const [name] of await BackupRetention.listNamedAsync(folder, BackupRetention.listOwnSeries(owner)))
      await BackupRetention.isUnreadableAsync(path.join(folder, name), diagnostics);
  }

  public static async listCheckedAsync(folder: string, series: readonly string[]): Promise<readonly BackupFileName[]> {
    const found: BackupFileName[] = [];
    for (const [name, parsed] of await BackupRetention.listNamedAsync(folder, series))
      if (await BackupRetention.isVerifiedAsync(path.join(folder, name)))
        found.push(parsed);
    const daily = found.filter(t => t.isDaily).sort((a, b) => b.compareNumber(a));
    const others = found.filter(t => !t.isDaily).sort((a, b) => b.compare(a));
    const listed: BackupFileName[] = [];
    for (const other of others) {
      for (let next = daily.at(0); !Object.isUndefined(next) && next.compare(other) > 0; next = daily.at(0))
        listed.push(...daily.splice(0, 1));
      listed.push(other);
    }
    return [...listed, ...daily];
  }

  public static async findOwnAsync(file: string): Promise<BigIntStats | null> {
    const status = await lstat(file, { bigint: true });
    return status.isFile() && await BackupRecord.matchesAsync(file, status) && await BackupRetention.hasOwnNamesOnlyAsync(file, status) ? status : null;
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
      await BackupRetention.renewLinkedRecordsAsync(folder);
      if (!await FilePresence.existsAsync(file))
        diagnostics.write(Resources.formatUnneededBackupRemoved(file, Number(status.size), days));
    }
    finally {
      guard.release();
    }
  }

  public static async removeDailyAsync(file: string, diagnostics: Writable): Promise<void> {
    if (!await BackupRetention.isUnreadableAsync(file, diagnostics))
      await BackupRetention.removeAsync(file, [String.empty, ...Resources.backupSideSuffixes], diagnostics);
  }

  public static async removeOrphansAsync(folder: string, names: readonly string[], series: string, diagnostics: Writable): Promise<void> {
    const orphans = names.filter(t => Resources.backupSideSuffixes.some(u =>
      t.endsWith(u) && !names.includes(t.slice(0, -u.length)) && !Object.isNull(BackupFileName.parse(t.slice(0, -u.length), series))));
    for (const orphan of orphans)
      await BackupRetention.removeAsync(path.join(folder, orphan), [String.empty], diagnostics);
  }

  private static listOwnSeries(owner: string): readonly string[] {
    return [`${owner}${Resources.backupInfix}`, Resources.formatUpdateBackupSeries(owner), Resources.formatDailyBackupSeries(owner)];
  }

  private static async listNamedAsync(folder: string, series: readonly string[]): Promise<readonly (readonly [string, BackupFileName])[]> {
    const named: (readonly [string, BackupFileName])[] = [];
    for (const name of await BackupRetention.readNamesAsync(folder))
      for (const parsed of series.map(t => BackupFileName.parse(name, t)))
        if (!Object.isNull(parsed))
          named.push([name, parsed]);
    return named;
  }

  private static async readNamesAsync(folder: string): Promise<readonly string[]> {
    try {
      return await FilePresence.unlessMissingAsync(readdir(folder)) ?? [];
    }
    catch (error) {
      throw new BackupsFolderException(folder, error);
    }
  }

  private static async isUnreadableAsync(file: string, diagnostics: Writable): Promise<boolean> {
    const problem = await BackupRecord.findProblemAsync(file);
    if (Object.isNull(problem))
      return false;
    diagnostics.write(Resources.formatBackupRecordUnreadable(file, problem));
    return true;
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
        await BackupRetention.renewLinkedRecordsAsync(folder);
        const names = await readdir(folder);
        const resolved = kept.map(t => path.resolve(t));
        for (const start of listSeries(names))
          await BackupRetention.removeSeriesAsync(folder, names, start, resolved, through, diagnostics);
        await BackupRetention.renewLinkedRecordsAsync(folder);
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupsNotChecked(folder, String(error)));
    }
  }

  private static async hasOwnNamesOnlyAsync(file: string, status: BigIntStats): Promise<boolean> {
    if (status.nlink <= 1n)
      return true;
    const folder = path.dirname(file);
    let count = 0n;
    for (const name of await BackupRetention.listLinkedAsync(folder)) {
      const other = await FilePresence.unlessMissingAsync(lstat(path.join(folder, name), { bigint: true }));
      if (!Object.isNull(other) && BackupRecord.haveSameContent(status, other))
        count++;
    }
    return count === status.nlink;
  }

  private static async listLinkedAsync(folder: string): Promise<readonly string[]> {
    return (await readdir(folder)).filter(t => t.endsWith(Resources.linkedSuffix) && Resources.backupSeriesPattern.test(t))
      .map(t => t.slice(0, -Resources.linkedSuffix.length));
  }

  private static async renewLinkedRecordsAsync(folder: string): Promise<void> {
    for (const name of await BackupRetention.listLinkedAsync(folder)) {
      const file = path.join(folder, name);
      const status = await FilePresence.unlessMissingAsync(lstat(file, { bigint: true }));
      const isReadable = Object.isNull(await BackupRecord.findProblemAsync(file));
      if (!Object.isNull(status) && isReadable && !await BackupRecord.matchesAsync(file, status) && await BackupRecord.describesContentAsync(file, status))
        await BackupRecord.replaceAsync(file, status);
      if (Object.isNull(status) || status.nlink <= 1n)
        await rm(`${file}${Resources.linkedSuffix}`, { force: true });
    }
  }

  private static listSeries(names: readonly string[], owners: ReadonlySet<string>): readonly string[] {
    const series = new Set<string>();
    for (const name of names) {
      const match = Resources.backupSeriesPattern.exec(name);
      if (Object.isNull(match))
        continue;
      const start = String(match[1]);
      if (start.endsWith(Resources.updateBackupInfix) || owners.has(start.slice(0, -Resources.backupInfix.length)))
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
      if (!status.isFile() || await BackupRetention.isUnreadableAsync(file, diagnostics) || await BackupRecord.isMalformedAsync(file))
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
    await BackupRetention.removeOrphansAsync(folder, names, series, diagnostics);
  }

  private static isKept(names: readonly string[], name: string): boolean {
    return [Resources.unreportedSuffix, Resources.restoredSuffix].some(t => names.includes(`${name}${t}`));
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
