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

import { BackupsFolderException } from "../../exceptions/backups-folder.exception.js";
import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import type { IModuleDailyBackup } from "../../interfaces/i-module-daily-backup.js";
import { DailyBackupStatus } from "../../models/daily-backup-status.js";
import { HeldBackup } from "../../models/held-backup.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import type { BackupFileName } from "./backup-file-name.js";
import { BackupRetention } from "./backup-retention.js";
import { BackupTurns } from "./backup-turns.js";
import type { DailyJudgement } from "./daily-judgement.js";
import type { JudgedBackup } from "./judged-backup.js";

export class ModuleDailyBackup implements IModuleDailyBackup, Disposable {
  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly wake: (entry: ModuleDailyBackup) => void;
  private readonly createJudgement: (entry: ModuleDailyBackup) => DailyJudgement | null;
  private readonly listeners: Set<() => void> = new Set();
  private stopping: AbortController = new AbortController();
  private triedAt: Date | null = null;
  private pause: number = Resources.dailyBackupRetryPause;
  private problem: string | null = null;
  private isDamaged: boolean = false;
  private repairValue: IDailyBackupRepair | null = null;
  private isStopped: boolean = false;
  private passed: BackupFileName | null = null;
  private kept: readonly JudgedBackup[] = [];
  private hasJudgedValue: boolean = false;

  public readonly owner: string;
  public readonly turns: BackupTurns;

  public constructor(owner: string, folder: string, diagnostics: Writable, wake: (entry: ModuleDailyBackup) => void,
    createJudgement: (entry: ModuleDailyBackup) => DailyJudgement | null, turns: BackupTurns = new BackupTurns()) {
    this.owner = owner;
    this.turns = turns;
    this.folder = folder;
    this.diagnostics = diagnostics;
    this.wake = wake;
    this.createJudgement = createJudgement;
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

  public get hasJudged(): boolean {
    return this.hasJudgedValue;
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
    try {
      return await this.composeStatusAsync();
    }
    catch (error) {
      if (!(error instanceof BackupsFolderException))
        throw error;
      return new DailyBackupStatus(null, null, null, Resources.backupsFolderUnreadable);
    }
  }

  public async letGoAsync(ids: readonly string[]): Promise<boolean> {
    const judgement = this.createJudgement(this);
    if (Object.isNull(judgement) || !this.hasJudgedValue)
      return false;
    let isGone = false;
    await this.turns.takeAsync(async () => {
      const wanted = this.kept.filter(t => ids.some(u => u === t.id));
      const released = wanted.length === 0 ? [] : await judgement.letGoAsync(wanted);
      this.kept = this.kept.filter(t => !released.some(u => u.name.name === t.name.name));
      const unknown = ids.filter(t => !wanted.some(u => u.id === t));
      const isKept = (await this.listKeptAsync()).some(t => ModuleDailyBackup.isPossiblyAny(t, ids, unknown));
      isGone = !isKept && !await ModuleDailyBackup.isAnyLeftAsync(released);
      this.hasJudgedValue = isGone;
    });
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
    if (!this.isOn || this.isDamaged)
      return false;
    const isPaused = !Object.isNull(this.triedAt) && ModuleDailyBackup.isWithin(this.triedAt, moment, this.pause);
    if (isPaused && !(this.isStopped && (await this.listKeptAsync()).length < this.kept.length))
      return false;
    const newest = await this.findNewestAsync();
    return Object.isNull(newest) || !ModuleDailyBackup.isWithin(newest.moment, moment, Resources.dailyBackupPeriod);
  }

  public keep(kept: readonly JudgedBackup[]): void {
    this.kept = kept;
    this.hasJudgedValue = true;
  }

  public settle(moment: Date, problem: string | null, isDamaged: boolean = false): void {
    this.triedAt = moment;
    this.problem = problem;
    this.isDamaged = isDamaged;
    this.pause = Resources.dailyBackupRetryPause;
    this.isStopped = false;
    this.passed = null;
    this.tell();
  }

  public stop(moment: Date, passed: BackupFileName | null): void {
    this.triedAt = moment;
    this.problem = Resources.formatDailyBackupsHeldFull(this.kept.length);
    this.pause = Resources.dailyBackupPeriod;
    this.isStopped = true;
    this.passed = passed;
    this.tell();
  }

  public tell(): void {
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

  private async composeStatusAsync(): Promise<DailyBackupStatus> {
    const kept = await this.listKeptAsync();
    const held = kept.map(t => new HeldBackup(t.id, t.name.moment.toISOString(), Number(t.known.status.size), t.known.file, t.problem));
    const problem = this.problem ?? ModuleDailyBackup.describe(kept);
    const newest = await this.findNewestAsync() ?? this.passed;
    const last = newest ?? this.kept.at(-1)?.name ?? null;
    const stoppedSince = this.isStopped && !Object.isNull(last) ? last.moment.toISOString() : null;
    const file = Object.isNull(newest) ? null : path.join(this.folder, newest.name);
    const status = Object.isNull(file) ? null : await FilePresence.unlessMissingAsync(lstat(file));
    if (Object.isNull(newest) || Object.isNull(status))
      return new DailyBackupStatus(null, null, null, problem, held, stoppedSince);
    return new DailyBackupStatus(file, newest.moment.toISOString(), status.size, problem, held, stoppedSince);
  }

  private async listKeptAsync(): Promise<readonly JudgedBackup[]> {
    const kept: JudgedBackup[] = [];
    for (const backup of this.kept)
      if (await FilePresence.existsAsync(backup.known.file))
        kept.push(backup);
    return kept;
  }

  private async findNewestAsync(): Promise<BackupFileName | null> {
    return (await BackupRetention.listCheckedAsync(this.folder, [Resources.formatDailyBackupSeries(this.owner)])).at(0) ?? null;
  }

  private static isPossiblyAny(backup: JudgedBackup, ids: readonly string[], unknown: readonly string[]): boolean {
    if (Object.isNull(backup.content))
      return unknown.length > 0;
    const content = Resources.formatHeldId(backup.content, String.empty);
    return ids.some(t => t.startsWith(content));
  }

  private static async isAnyLeftAsync(released: readonly JudgedBackup[]): Promise<boolean> {
    for (const backup of released)
      if (await FilePresence.existsAsync(backup.known.file) && !await FilePresence.existsAsync(`${backup.known.file}${Resources.restoredSuffix}`))
        return true;
    return false;
  }

  private static describe(kept: readonly JudgedBackup[]): string | null {
    if (kept.some(t => !Object.isNull(t.problem)))
      return Resources.dailyBackupNotCompared;
    return kept.length > 0 ? Resources.dailyBackupOlderHeld : null;
  }

  private static isWithin(earlier: Date, moment: Date, period: number): boolean {
    return Math.abs(moment.getTime() - earlier.getTime()) < period;
  }
}
