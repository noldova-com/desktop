/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BackupSpaceException } from "../../exceptions/backup-space.exception.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FilePresence } from "../files/file-presence.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupRetention } from "./backup-retention.js";
import { DailyCopy } from "./daily-copy.js";
import { DailyRepair } from "./daily-repair.js";
import { DatabaseDamage } from "./database-damage.js";
import { ModuleDailyBackup } from "./module-daily-backup.js";

export class DailyBackups {
  private readonly directory: DataDirectory;
  private readonly diagnostics: Writable;
  private readonly meetDamage: (owner: string, file: string, problem: string) => void;
  private readonly now: () => Date;
  private readonly entries: Map<string, ModuleDailyBackup> = new Map();
  private readonly waiting: Set<ModuleDailyBackup> = new Set();
  private checks: BackupChecks | null = null;
  private timer: NodeJS.Timeout | undefined = undefined;
  private hasEnded: boolean = false;

  public constructor(
    directory: DataDirectory,
    diagnostics: Writable,
    meetDamage: (owner: string, file: string, problem: string) => void,
    now: () => Date = () => new Date()) {
    this.directory = directory;
    this.diagnostics = diagnostics;
    this.meetDamage = meetDamage;
    this.now = now;
  }

  public open(owner: string): ModuleDailyBackup {
    const entry = new ModuleDailyBackup(owner, this.directory.backupsFolder, this.diagnostics, t => this.check(t));
    this.entries.set(owner, entry);
    return entry;
  }

  public start(checks: BackupChecks): void {
    clearInterval(this.timer);
    this.hasEnded = false;
    this.checks = checks;
    this.timer = setInterval(() => this.checkAll(), Resources.dailyBackupCheckInterval).unref();
    this.checkAll();
  }

  public end(): void {
    clearInterval(this.timer);
    this.hasEnded = true;
    this.checks = null;
    for (const entry of this.entries.values())
      entry[Symbol.dispose]();
  }

  public async isAwaitedAsync(owner: string, name: string): Promise<boolean> {
    if (this.hasEnded)
      return true;
    if (this.entries.get(owner)?.isOn !== true)
      return false;
    const folder = this.directory.backupsFolder;
    return !await FilePresence.existsAsync(path.join(folder, `${name}${Resources.coveredSuffix}`))
      || (await BackupRetention.listCheckedAsync(folder, [Resources.formatDailyBackupSeries(owner)])).length === 0;
  }

  private checkAll(): void {
    for (const entry of this.entries.values())
      this.check(entry);
  }

  private check(entry: ModuleDailyBackup): void {
    if (Object.isNull(this.checks) || !entry.isOn || this.waiting.has(entry))
      return;
    const checks = this.checks;
    this.waiting.add(entry);
    checks.run(async () => {
      this.waiting.delete(entry);
      await this.runAsync(entry, checks);
    });
  }

  private async runAsync(entry: ModuleDailyBackup, checks: BackupChecks): Promise<void> {
    const file = this.directory.locateModuleDatabase(entry.owner);
    const signal = AbortSignal.any([entry.signal, checks.signal]);
    const moment = this.now();
    const target = path.join(this.directory.backupsFolder, Resources.formatDailyBackupName(entry.owner, Resources.formatTimestamp(moment)));
    try {
      if (!await entry.isDueAsync(moment))
        return;
      signal.throwIfAborted();
      const series = Resources.formatDailyBackupSeries(entry.owner);
      const repair = new DailyRepair(this.directory.backupsFolder, series, entry.repair, moment, signal, this.diagnostics);
      if (await repair.isFullAsync()) {
        await repair.retryAsync(checks);
        if (await repair.isFullAsync()) {
          entry.settle(moment, null, false, Resources.dailyBackupPeriod);
          return;
        }
      }
      await repair.holdAsync();
      const problem = await new DailyCopy(file, this.directory.backupsFolder, signal, this.diagnostics).makeAsync(entry.owner, target, checks);
      if (!Object.isNull(problem)) {
        this.settleDamaged(entry, file, moment, problem);
        return;
      }
      await repair.runAsync(target, checks);
      await checks.runInTurnAsync(() => BackupRetention.keepOnlyAsync(target, series, this.diagnostics));
      entry.settle(moment, null);
    }
    catch (error) {
      if (signal.aborted)
        return;
      if (!Object.isNull(DatabaseDamage.codeOf(error))) {
        this.settleDamaged(entry, file, moment, String(error));
        return;
      }
      this.diagnostics.write(Resources.formatDailyBackupNotMade(file, String(error)));
      entry.settle(moment, error instanceof BackupSpaceException ? error.message : Resources.dailyBackupFailed);
    }
  }

  private settleDamaged(entry: ModuleDailyBackup, file: string, moment: Date, problem: string): void {
    this.meetDamage(entry.owner, file, problem);
    entry.settle(moment, Resources.dailyBackupDatabaseDamaged, true);
  }
}
