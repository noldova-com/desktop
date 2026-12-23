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
import type { BackupFileName } from "./backup-file-name.js";
import { BackupHold } from "./backup-hold.js";
import { BackupRetention } from "./backup-retention.js";

export class ModuleDailyBackup implements IModuleDailyBackup, Disposable {
  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly wake: (entry: ModuleDailyBackup) => void;
  private readonly readDigestAsync: (file: string) => Promise<string | null>;
  private readonly listeners: Set<() => void> = new Set();
  private stopping: AbortController = new AbortController();
  private triedAt: Date | null = null;
  private pause: number = Resources.dailyBackupRetryPause;
  private problem: string | null = null;
  private isDamaged: boolean = false;
  private repairValue: IDailyBackupRepair | null = null;
  private isStopped: boolean = false;
  private hasFinishedLettingGo: boolean = false;
  private turns: Promise<void> = Promise.resolve();

  public readonly owner: string;

  public constructor(owner: string, folder: string, diagnostics: Writable, wake: (entry: ModuleDailyBackup) => void,
    readDigestAsync: (file: string) => Promise<string | null>) {
    this.owner = owner;
    this.folder = folder;
    this.diagnostics = diagnostics;
    this.wake = wake;
    this.readDigestAsync = readDigestAsync;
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
    const shown = holds.filter(t => !t.isLetGo);
    const held = shown.map(t => new HeldBackup(t.id, t.madeAt, t.size));
    const problem = this.problem ?? BackupHold.describeProblem(shown);
    const newest = (await this.listCurrentAsync(holds)).at(0) ?? (await this.listCurrentAsync([])).at(0);
    const file = Object.isUndefined(newest) ? null : path.join(this.folder, newest.name);
    const status = Object.isNull(file) ? null : await FilePresence.unlessMissingAsync(lstat(file));
    if (Object.isUndefined(newest) || Object.isNull(status))
      return new DailyBackupStatus(null, null, null, problem, held);
    const madeAt = newest.moment.toISOString();
    return new DailyBackupStatus(file, madeAt, status.size, problem, held, this.isStopped ? madeAt : null);
  }

  public async letGoAsync(ids: readonly string[]): Promise<boolean> {
    let isGone = true;
    await this.takeTurnAsync(async () => {
      for (const hold of (await this.listHoldsAsync()).filter(t => ids.some(u => t.isSameFileAs(u))))
        isGone = ids.some(t => hold.isMeantBy(t)) && await this.removeAsync(hold, () => hold.letGoAsync()) && isGone;
    });
    this.triedAt = null;
    this.tell();
    this.wake(this);
    return isGone;
  }

  public async finishLettingGoAsync(): Promise<void> {
    if (this.hasFinishedLettingGo)
      return;
    this.hasFinishedLettingGo = true;
    await this.takeTurnAsync(async () => {
      for (const hold of (await this.listHoldsAsync()).filter(t => t.isLetGo))
        await this.removeAsync(hold, () => Promise.resolve());
    });
  }

  public async takeTurnAsync(actionAsync: () => Promise<void>): Promise<void> {
    const turn = this.turns.then(() => actionAsync());
    this.turns = turn.catch(() => {});
    await turn;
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
    const made = await this.listCurrentAsync(await this.listHoldsAsync());
    return !made.some(t => ModuleDailyBackup.isWithin(t.moment, moment, Resources.dailyBackupPeriod));
  }

  public settle(moment: Date, problem: string | null, isDamaged: boolean = false, pause: number = Resources.dailyBackupRetryPause): void {
    this.triedAt = moment;
    this.problem = problem;
    this.isDamaged = isDamaged;
    this.pause = pause;
    this.isStopped = false;
    this.hasFinishedLettingGo = false;
    this.tell();
  }

  public stop(moment: Date, heldCount: number): void {
    this.triedAt = moment;
    this.problem = Resources.formatDailyBackupsHeldFull(heldCount);
    this.pause = Resources.dailyBackupPeriod;
    this.isStopped = true;
    this.hasFinishedLettingGo = false;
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

  private listHoldsAsync(): Promise<readonly BackupHold[]> {
    return BackupHold.listAsync(this.folder, Resources.formatDailyBackupSeries(this.owner));
  }

  private async listCurrentAsync(holds: readonly BackupHold[]): Promise<readonly BackupFileName[]> {
    const checked = await BackupRetention.listCheckedAsync(this.folder, [Resources.formatDailyBackupSeries(this.owner)]);
    return checked.filter(t => !holds.some(u => u.file === path.join(this.folder, t.name)));
  }

  private async removeAsync(hold: BackupHold, noteAsync: () => Promise<void>): Promise<boolean> {
    if ((await this.readDigestAsync(hold.file) ?? Resources.heldUnreadable) !== hold.content)
      return false;
    await noteAsync();
    return BackupRetention.removeHeldAsync(hold.file, this.diagnostics);
  }

  private static isWithin(earlier: Date, moment: Date, period: number): boolean {
    return Math.abs(moment.getTime() - earlier.getTime()) < period;
  }
}
