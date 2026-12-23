/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import { DailyLoss } from "../../models/daily-loss.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupHold } from "./backup-hold.js";
import { BackupRetention } from "./backup-retention.js";
import { JudgedBackup } from "./judged-backup.js";
import type { ModuleDailyBackup } from "./module-daily-backup.js";

export class DailyJudgement {
  private readonly entry: ModuleDailyBackup;
  private readonly folder: string;
  private readonly series: string;
  private readonly repair: IDailyBackupRepair | null;
  private readonly checks: BackupChecks;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private kept: readonly JudgedBackup[] = [];
  private covered: readonly string[] = [];
  private fullCountValue: number | null = null;

  public constructor(entry: ModuleDailyBackup, folder: string, checks: BackupChecks, signal: AbortSignal, diagnostics: Writable) {
    this.entry = entry;
    this.folder = folder;
    this.series = Resources.formatDailyBackupSeries(entry.owner);
    this.repair = entry.repair;
    this.checks = checks;
    this.signal = signal;
    this.diagnostics = diagnostics;
  }

  public get fullCount(): number | null {
    return this.fullCountValue;
  }

  public async judgeAsync(copy: string): Promise<boolean> {
    const holds = await BackupHold.listAsync(this.folder, this.series);
    const older = await BackupRetention.listRecordedAsync(this.folder, this.series);
    const judged: JudgedBackup[] = [];
    for (const hold of holds)
      if (!Object.isNull(this.repair) || !hold.isWhole)
        judged.push(await this.compareAsync(copy, hold.file, hold));
    for (const file of older.filter(t => !holds.some(u => u.file === t)))
      judged.push(await this.compareAsync(copy, file, null));
    await this.entry.takeTurnAsync(() => this.holdAsync(judged));
    return Object.isNull(this.fullCountValue);
  }

  public removeCoveredAsync(): Promise<void> {
    return this.checks.runInTurnAsync(() => this.entry.takeTurnAsync(() => BackupRetention.removeCoveredAsync(this.folder, this.covered, this.diagnostics)));
  }

  public async repairAsync(): Promise<void> {
    for (const backup of this.kept)
      if (!Object.isNull(this.repair) && !Object.isNull(backup.loss) && !backup.isLetGo)
        await this.repairFromAsync(this.repair, backup.file, backup.loss);
  }

  private async compareAsync(copy: string, file: string, hold: BackupHold | null): Promise<JudgedBackup> {
    if (Object.isNull(this.repair) && Object.isNull(hold))
      return new JudgedBackup(file, hold, true, Resources.heldUnreadable, null);
    const isSound = await this.isSoundAsync(file, hold);
    const missing = isSound && !Object.isNull(this.repair) ? await this.checks.compareAsync(this.repair.script, copy, file, this.signal) : null;
    this.signal.throwIfAborted();
    if (missing === String.empty)
      return new JudgedBackup(file, hold, true, Resources.heldUnreadable, null);
    const content = await this.checks.digestAsync(file, this.signal) ?? Resources.heldUnreadable;
    this.signal.throwIfAborted();
    return new JudgedBackup(file, hold, false, content, Object.isNull(missing) ? null : new DailyLoss(missing));
  }

  private async holdAsync(judged: readonly JudgedBackup[]): Promise<void> {
    const kept: JudgedBackup[] = [];
    const covered: string[] = [];
    for (const backup of judged) {
      if (!await FilePresence.existsAsync(backup.file))
        continue;
      const loss = backup.loss?.id;
      if (backup.isCovered || (!Object.isUndefined(loss) && kept.some(t => t.loss?.id === loss)))
        covered.push(backup.file);
      else
        kept.push(backup);
    }
    const count = kept.filter(t => !t.isLetGo).length;
    const isFull = count > Resources.heldBackupLimit && kept.some(t => Object.isNull(t.hold));
    const last = isFull ? judged.at(-1) : null;
    for (const backup of (isFull ? judged : kept).filter(t => t !== last && (kept.includes(t) || Object.isNull(t.hold))))
      await this.holdOneAsync(backup);
    this.kept = kept;
    this.covered = covered;
    this.fullCountValue = isFull ? count - 1 : null;
  }

  private async holdOneAsync(backup: JudgedBackup): Promise<void> {
    await BackupHold.writeAsync(backup.file, backup.hold, backup.content, backup.loss);
    if (!Object.isNull(backup.loss) && backup.hold?.loss !== backup.loss.id)
      this.diagnostics.write(Resources.formatDailyBackupHeld(backup.file));
  }

  private async isSoundAsync(file: string, hold: BackupHold | null): Promise<boolean> {
    try {
      const problem = await this.checks.checkCopyAsync(file, this.signal);
      if (!Object.isNull(problem) && hold?.isCompared !== false)
        this.diagnostics.write(Resources.formatHeldBackupDamaged(file, problem));
      return Object.isNull(problem);
    }
    catch {
      this.signal.throwIfAborted();
      return false;
    }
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
