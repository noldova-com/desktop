/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import { DailyLoss } from "../../models/daily-loss.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { OneStepFile } from "../files/one-step-file.js";
import type { BackupChecks } from "./backup-checks.js";
import type { BackupFileName } from "./backup-file-name.js";
import { BackupRecord } from "./backup-record.js";
import { DailyBaseline } from "./daily-baseline.js";
import { DailyReading } from "./daily-reading.js";
import { DailyRemoval } from "./daily-removal.js";
import { DailySeries } from "./daily-series.js";
import { DailyVerdict } from "./daily-verdict.js";
import { JudgedBackup } from "./judged-backup.js";
import { KnownFile } from "./known-file.js";

export class DailyJudgement {
  private readonly folder: string;
  private readonly owner: string;
  private readonly repair: IDailyBackupRepair | null;
  private readonly checks: BackupChecks;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private readonly pauseAsync: () => Promise<void>;
  private readonly readings: Map<string, DailyReading> = new Map();
  private repairable: readonly JudgedBackup[] = [];

  public constructor(folder: string, owner: string, repair: IDailyBackupRepair | null, checks: BackupChecks, signal: AbortSignal, diagnostics: Writable,
    pauseAsync: () => Promise<void> = () => Promise.resolve()) {
    this.folder = folder;
    this.owner = owner;
    this.repair = repair;
    this.checks = checks;
    this.signal = signal;
    this.diagnostics = diagnostics;
    this.pauseAsync = pauseAsync;
  }

  public async judgeCopyAsync(copy: string): Promise<DailyVerdict> {
    const series = await this.readSeriesAsync();
    const verdict = await this.judgeAsync(series, series.names, DailyBaseline.ofCopy(copy));
    this.repairable = verdict.staying;
    return verdict;
  }

  public async locateNextAsync(stamp: string): Promise<string> {
    return (await this.readSeriesAsync()).locateNext(stamp, !Object.isNull(this.repair));
  }

  public async findNewestAsync(): Promise<BackupFileName | null> {
    return (await this.findHealthyAsync(await this.readSeriesAsync()))?.name ?? null;
  }

  public async judgeFolderAsync(): Promise<DailyVerdict> {
    const series = await this.readSeriesAsync();
    if (series.names.length < 2)
      return DailyVerdict.decide([]);
    const newest = await this.findHealthyAsync(series);
    const others = series.names.filter(t => t.name !== newest?.name.name);
    const verdict = await this.judgeAsync(series, others, DailyBaseline.ofNewest(newest));
    if (!Object.isNull(newest))
      await this.removeInTurnAsync(verdict.removals, newest.known);
    return verdict;
  }

  public async letGoAsync(wanted: readonly JudgedBackup[]): Promise<readonly JudgedBackup[]> {
    const series = await this.readSeriesAsync();
    const newest = await this.findHealthyAsync(series);
    if (Object.isNull(newest))
      return [];
    const released: JudgedBackup[] = [];
    for (const backup of wanted.filter(t => t.name.name !== newest.name.name)) {
      const current = await this.judgeOneAsync(series, backup.name, DailyBaseline.ofNewest(newest));
      if (Object.isNull(current) || current.id !== backup.id)
        continue;
      await OneStepFile.replaceAsync(`${backup.known.file}${Resources.letGoSuffix}`, `${current.id}${Resources.lineSeparator}`);
      released.push(current);
    }
    await this.removeAsync(released.map(t => new DailyRemoval(t.known, [])), newest.known);
    return released;
  }

  public removeInTurnAsync(removals: readonly DailyRemoval[], baseline: KnownFile): Promise<void> {
    return this.checks.runInTurnAsync(() => this.removeAsync(removals, baseline));
  }

  public async repairAsync(): Promise<void> {
    for (const backup of this.repairable)
      if (!Object.isNull(this.repair) && !Object.isNull(backup.loss))
        await this.repairFromAsync(this.repair, backup.known.file, backup.loss);
  }

  private removeAsync(removals: readonly DailyRemoval[], baseline: KnownFile): Promise<void> {
    return DailyRemoval.runAsync(this.folder, Resources.formatDailyBackupSeries(this.owner), removals, baseline, this.diagnostics);
  }

  private async judgeAsync(series: DailySeries, names: readonly BackupFileName[], baseline: DailyBaseline): Promise<DailyVerdict> {
    const judged: JudgedBackup[] = [];
    for (const name of names) {
      const backup = await this.judgeOneAsync(series, name, baseline);
      if (!Object.isNull(backup))
        judged.push(backup);
    }
    const verdict = DailyVerdict.decide(judged);
    for (const backup of verdict.staying.filter(t => !Object.isNull(t.loss)))
      this.diagnostics.write(Resources.formatDailyBackupHeld(backup.known.file));
    return verdict;
  }

  private async judgeOneAsync(series: DailySeries, name: BackupFileName, baseline: DailyBaseline): Promise<JudgedBackup | null> {
    const file = series.locate(name);
    const isNewer = baseline.isBefore(name);
    if (!isNewer && (Object.isNull(this.repair) || (name.isProtected && !baseline.isProtected))) {
      const known = await KnownFile.readAsync(file);
      if (Object.isNull(known))
        return null;
      const isPromised = series.isProtected || Object.isNull(baseline.file);
      return isPromised ? JudgedBackup.ofUnread(name, known, Resources.heldNotCompared) : JudgedBackup.ofReplaced(name, known);
    }
    const reading = await this.readAsync(series, name);
    if (Object.isNull(reading))
      return null;
    if (isNewer || Object.isNull(this.repair) || Object.isNull(reading.content) || Object.isNull(baseline.file))
      return JudgedBackup.ofUnread(name, reading.known, reading.problem);
    const missing = await this.checks.compareAsync(this.repair.script, baseline.file, file, this.signal);
    this.signal.throwIfAborted();
    if (Object.isNull(missing))
      return JudgedBackup.ofUnread(name, reading.known, Resources.heldNotCompared);
    const letGo = await FilePresence.unlessMissingAsync(readFile(`${file}${Resources.letGoSuffix}`, Resources.utf8Encoding));
    return JudgedBackup.ofCompared(name, reading.known, reading.content, new DailyLoss(missing), letGo?.trimEnd() ?? null);
  }

  private async findHealthyAsync(series: DailySeries): Promise<DailyReading | null> {
    const checked: BackupFileName[] = [];
    const others: BackupFileName[] = [];
    for (const name of series.names.toReversed())
      (await this.isCheckedAsync(series.locate(name)) ? checked : others).push(name);
    for (const name of [...checked, ...others]) {
      const reading = await this.readAsync(series, name);
      if (!Object.isNull(reading) && !Object.isNull(reading.content))
        return reading;
    }
    return null;
  }

  private async readAsync(series: DailySeries, name: BackupFileName): Promise<DailyReading | null> {
    const known = this.readings.get(name.name);
    if (!Object.isUndefined(known))
      return known;
    await this.pauseAsync();
    this.signal.throwIfAborted();
    const reading = await DailyReading.readAsync(name, series.locate(name), this.checks, this.signal, this.diagnostics);
    if (!Object.isNull(reading))
      this.readings.set(name.name, reading);
    return reading;
  }

  private async isCheckedAsync(file: string): Promise<boolean> {
    const known = await KnownFile.readAsync(file);
    const record = await BackupRecord.readAsync(file);
    record.tellProblem(this.diagnostics);
    return !Object.isNull(known) && record.matches(known.status);
  }

  private readSeriesAsync(): Promise<DailySeries> {
    return DailySeries.readAsync(this.folder, this.owner);
  }

  private async repairFromAsync(repair: IDailyBackupRepair, file: string, loss: DailyLoss): Promise<void> {
    this.signal.throwIfAborted();
    try {
      await repair.repairAsync(file, loss.text, this.signal);
    }
    catch {
      if (!this.signal.aborted)
        this.diagnostics.write(Resources.formatDailyBackupNotRepaired(file));
    }
  }
}
