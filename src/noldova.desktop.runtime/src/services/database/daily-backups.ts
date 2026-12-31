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
import { BackupsFolderException } from "../../exceptions/backups-folder.exception.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FilePresence } from "../files/file-presence.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupTurns } from "./backup-turns.js";
import { DailyCopy } from "./daily-copy.js";
import { DailyJudgement } from "./daily-judgement.js";
import { DatabaseDamage } from "./database-damage.js";
import { ModuleDailyBackup } from "./module-daily-backup.js";

export class DailyBackups {
  private readonly directory: DataDirectory;
  private readonly diagnostics: Writable;
  private readonly meetDamage: (owner: string, file: string, problem: string) => void;
  private readonly now: () => Date;
  private readonly isIdle: () => boolean;
  private readonly entries: Map<string, ModuleDailyBackup> = new Map();
  private readonly turns: Map<string, BackupTurns> = new Map();
  private readonly waiting: Set<ModuleDailyBackup> = new Set();
  private checks: BackupChecks | null = null;
  private timer: NodeJS.Timeout | undefined = undefined;
  private starting: NodeJS.Timeout | undefined = undefined;
  private isReady: boolean = false;
  private hasEnded: boolean = false;

  public constructor(
    directory: DataDirectory,
    diagnostics: Writable,
    meetDamage: (owner: string, file: string, problem: string) => void,
    now: () => Date,
    isIdle: () => boolean = () => true) {
    this.directory = directory;
    this.diagnostics = diagnostics;
    this.meetDamage = meetDamage;
    this.now = now;
    this.isIdle = isIdle;
  }

  public open(owner: string): ModuleDailyBackup {
    const entry = new ModuleDailyBackup(owner, this.directory.backupsFolder, this.diagnostics, t => this.check(t),
      t => Object.isNull(this.checks) ? null : this.createJudgement(t, this.checks, this.checks.signal), this.takeTurnsOf(owner));
    this.entries.set(owner, entry);
    return entry;
  }

  public start(checks: BackupChecks): void {
    clearInterval(this.timer);
    this.hasEnded = false;
    this.checks = checks;
    this.timer = setInterval(() => this.checkAll(), Resources.dailyBackupCheckInterval).unref();
    clearTimeout(this.starting);
    this.starting = setTimeout(() => this.judge(), Resources.dailyJudgementPause).unref();
    this.checkAll();
  }

  public judge(): void {
    this.isReady = true;
    this.checkAll();
  }

  public end(): void {
    clearInterval(this.timer);
    clearTimeout(this.starting);
    this.isReady = false;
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

  private takeTurnsOf(owner: string): BackupTurns {
    const turns = this.turns.get(owner) ?? new BackupTurns();
    this.turns.set(owner, turns);
    return turns;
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
    try {
      if (await entry.isDueAsync(moment))
        await this.makeAsync(entry, file, moment, checks, signal);
      else if (entry.isOn && this.isReady && !entry.hasJudged && this.isIdle())
        await this.judgeFolderAsync(entry, checks, signal);
    }
    catch (error) {
      if (signal.aborted)
        return;
      if (!Object.isNull(DatabaseDamage.codeOf(error))) {
        this.settleDamaged(entry, file, moment, String(error));
        return;
      }
      this.diagnostics.write(Resources.formatDailyBackupNotMade(file, String(error)));
      entry.settle(moment, DailyBackups.describe(error));
    }
  }

  private async makeAsync(entry: ModuleDailyBackup, file: string, moment: Date, checks: BackupChecks, signal: AbortSignal): Promise<void> {
    await BackupRetention.tellUnreadableAsync(this.directory.backupsFolder, entry.owner, this.diagnostics);
    const judgement = this.createJudgement(entry, checks, signal);
    const copy = new DailyCopy(file, this.directory.backupsFolder, entry.owner, Resources.formatTimestamp(moment), signal, this.diagnostics);
    try {
      const problem = await copy.makeAsync(checks);
      if (!Object.isNull(problem)) {
        this.settleDamaged(entry, file, moment, problem);
        return;
      }
      await entry.turns.takeAsync(() => this.settleAsync(entry, judgement, copy, moment));
    }
    finally {
      await copy.endAsync();
    }
    await judgement.repairAsync();
  }

  private async settleAsync(entry: ModuleDailyBackup, judgement: DailyJudgement, copy: DailyCopy, moment: Date): Promise<void> {
    const verdict = await judgement.judgeCopyAsync(copy.file);
    if (verdict.staying.length > Resources.heldBackupLimit) {
      await copy.endAsync();
      entry.keep((await judgement.judgeFolderAsync()).staying);
      entry.stop(moment, await judgement.findNewestAsync());
      return;
    }
    const published = await copy.publishAsync(await judgement.locateNextAsync(copy.stamp));
    await copy.endAsync();
    await judgement.removeInTurnAsync(verdict.removals, published);
    entry.keep(verdict.staying);
    entry.settle(moment, null);
  }

  private async judgeFolderAsync(entry: ModuleDailyBackup, checks: BackupChecks, signal: AbortSignal): Promise<void> {
    const yielding = new AbortController();
    const judgement = this.createJudgement(entry, checks, AbortSignal.any([signal, yielding.signal]), async () => {
      if (await this.isAnyDueAsync())
        yielding.abort();
    });
    try {
      await BackupRetention.tellUnreadableAsync(this.directory.backupsFolder, entry.owner, this.diagnostics);
      await entry.turns.takeAsync(async () => entry.keep((await judgement.judgeFolderAsync()).staying));
      entry.tell();
    }
    catch (error) {
      if (signal.aborted)
        return;
      if (yielding.signal.aborted)
        this.checkAll();
      else
        this.diagnostics.write(Resources.formatDailyBackupsNotJudged(entry.owner, String(error)));
    }
  }

  private async isAnyDueAsync(): Promise<boolean> {
    for (const entry of this.entries.values())
      if (await entry.isDueAsync(this.now()))
        return true;
    return false;
  }

  private createJudgement(entry: ModuleDailyBackup, checks: BackupChecks, signal: AbortSignal, pauseAsync?: () => Promise<void>): DailyJudgement {
    return new DailyJudgement(this.directory.backupsFolder, entry.owner, entry.repair, checks, signal, this.diagnostics, pauseAsync);
  }

  private settleDamaged(entry: ModuleDailyBackup, file: string, moment: Date, problem: string): void {
    this.meetDamage(entry.owner, file, problem);
    entry.settle(moment, Resources.dailyBackupDatabaseDamaged, true);
  }

  private static describe(error: unknown): string {
    if (error instanceof BackupSpaceException)
      return Resources.formatDailyBackupSpace(error.folder, error.neededBytes, error.freeBytes);
    return error instanceof BackupsFolderException ? Resources.backupsFolderUnreadable : Resources.dailyBackupFailed;
  }
}
