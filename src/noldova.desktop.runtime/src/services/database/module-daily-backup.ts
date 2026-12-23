/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import type { IModuleDailyBackup } from "../../interfaces/i-module-daily-backup.js";
import { DailyBackupStatus } from "../../models/daily-backup-status.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupRetention } from "./backup-retention.js";

export class ModuleDailyBackup implements IModuleDailyBackup, Disposable {
  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly wake: (entry: ModuleDailyBackup) => void;
  private readonly listeners: Set<() => void> = new Set();
  private stopping: AbortController = new AbortController();
  private triedAt: Date | null = null;
  private problem: string | null = null;
  private isDamaged: boolean = false;
  private repairValue: IDailyBackupRepair | null = null;

  public readonly owner: string;

  public constructor(owner: string, folder: string, diagnostics: Writable, wake: (entry: ModuleDailyBackup) => void) {
    this.owner = owner;
    this.folder = folder;
    this.diagnostics = diagnostics;
    this.wake = wake;
    this.stopping.abort();
  }

  public get isOn(): boolean {
    return !this.stopping.signal.aborted;
  }

  public get repair(): IDailyBackupRepair | null {
    return this.repairValue;
  }

  public get signal(): AbortSignal {
    return this.stopping.signal;
  }

  public turn(isOn: boolean): void {
    if (isOn === this.isOn)
      return;
    if (!isOn) {
      this.stopping.abort();
      return;
    }
    this.stopping = new AbortController();
    this.triedAt = null;
    this.wake(this);
  }

  public repairWith(repair: IDailyBackupRepair): void {
    this.repairValue = repair;
  }

  public async readStatusAsync(): Promise<DailyBackupStatus> {
    const newest = (await BackupRetention.listCheckedAsync(this.folder, [Resources.formatDailyBackupSeries(this.owner)])).at(0);
    const file = Object.isUndefined(newest) ? null : path.join(this.folder, newest.name);
    const status = Object.isNull(file) ? null : await FilePresence.unlessMissingAsync(lstat(file));
    if (Object.isUndefined(newest) || Object.isNull(status))
      return new DailyBackupStatus(null, null, null, this.problem);
    return new DailyBackupStatus(file, newest.moment.toISOString(), status.size, this.problem);
  }

  public onChanged(listener: () => void): () => void {
    const entry = (): void => listener();
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
    };
  }

  public async isDueAsync(moment: Date): Promise<boolean> {
    if (!this.isOn || this.isDamaged || (!Object.isNull(this.triedAt) && ModuleDailyBackup.isWithin(this.triedAt, moment, Resources.dailyBackupRetryPause)))
      return false;
    const made = await BackupRetention.listCheckedAsync(this.folder, [Resources.formatDailyBackupSeries(this.owner)]);
    return !made.some(t => ModuleDailyBackup.isWithin(t.moment, moment, Resources.dailyBackupPeriod));
  }

  public settle(moment: Date, problem: string | null, isDamaged: boolean = false): void {
    this.triedAt = moment;
    this.problem = problem;
    this.isDamaged = isDamaged;
    for (const listener of this.listeners)
      try {
        listener();
      }
      catch (error) {
        this.diagnostics.write(Resources.formatDailyBackupListenerFailed(this.owner, String(error)));
      }
  }

  public [Symbol.dispose](): void {
    this.turn(false);
    this.listeners.clear();
    this.repairValue = null;
  }

  private static isWithin(earlier: Date, moment: Date, period: number): boolean {
    return Math.abs(moment.getTime() - earlier.getTime()) < period;
  }
}
