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
import { HeldBackup } from "../../models/held-backup.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupHold } from "./backup-hold.js";
import { BackupRetention } from "./backup-retention.js";
import { LetGoLosses } from "./let-go-losses.js";

export class ModuleDailyBackup implements IModuleDailyBackup, Disposable {
  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly wake: (entry: ModuleDailyBackup) => void;
  private readonly listeners: Set<() => void> = new Set();
  private stopping: AbortController = new AbortController();
  private triedAt: Date | null = null;
  private pause: number = Resources.dailyBackupRetryPause;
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
    const holds = await this.listHoldsAsync();
    const held = holds.map(t => new HeldBackup(t.madeAt, t.size));
    const problem = this.problem ?? BackupHold.describeProblem(holds);
    const newest = (await BackupRetention.listCheckedAsync(this.folder, [Resources.formatDailyBackupSeries(this.owner)])).at(0);
    const file = Object.isUndefined(newest) ? null : path.join(this.folder, newest.name);
    const status = Object.isNull(file) ? null : await FilePresence.unlessMissingAsync(lstat(file));
    if (Object.isUndefined(newest) || Object.isNull(status))
      return new DailyBackupStatus(null, null, null, problem, held);
    return new DailyBackupStatus(file, newest.moment.toISOString(), status.size, problem, held);
  }

  public async letGoAsync(madeAt: readonly string[]): Promise<boolean> {
    const losses = new LetGoLosses(this.folder, Resources.formatDailyBackupSeries(this.owner));
    let isGone = true;
    for (const hold of (await this.listHoldsAsync()).filter(t => madeAt.includes(t.madeAt))) {
      await losses.addAsync([path.basename(hold.file), ...Object.isNull(hold.loss) ? [] : [hold.loss]]);
      isGone = await BackupRetention.removeHeldAsync(hold.file, this.diagnostics) && isGone;
    }
    this.triedAt = null;
    this.tell();
    this.wake(this);
    return isGone;
  }

  public onChanged(listener: () => void): () => void {
    const entry = (): void => listener();
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
    };
  }

  public async isDueAsync(moment: Date): Promise<boolean> {
    if (!this.isOn || this.isDamaged || (!Object.isNull(this.triedAt) && ModuleDailyBackup.isWithin(this.triedAt, moment, this.pause)))
      return false;
    const made = await BackupRetention.listCheckedAsync(this.folder, [Resources.formatDailyBackupSeries(this.owner)]);
    return !made.some(t => ModuleDailyBackup.isWithin(t.moment, moment, Resources.dailyBackupPeriod));
  }

  public settle(moment: Date, problem: string | null, isDamaged: boolean = false, pause: number = Resources.dailyBackupRetryPause): void {
    this.triedAt = moment;
    this.problem = problem;
    this.isDamaged = isDamaged;
    this.pause = pause;
    this.tell();
  }

  public [Symbol.dispose](): void {
    this.turn(false);
    this.listeners.clear();
    this.repairValue = null;
  }

  private tell(): void {
    for (const listener of this.listeners)
      try {
        listener();
      }
      catch (error) {
        this.diagnostics.write(Resources.formatDailyBackupListenerFailed(this.owner, String(error)));
      }
  }

  private async listHoldsAsync(): Promise<readonly BackupHold[]> {
    return (await BackupHold.listAsync(this.folder, Resources.formatDailyBackupSeries(this.owner))).filter(t => t.isShown);
  }

  private static isWithin(earlier: Date, moment: Date, period: number): boolean {
    return Math.abs(moment.getTime() - earlier.getTime()) < period;
  }
}
