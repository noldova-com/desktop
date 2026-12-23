/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { appendFile, lstat, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import { Resources } from "../../resources.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupRetention } from "./backup-retention.js";

export class DailyRepair {
  private readonly target: string;
  private readonly series: string;
  private readonly repair: IDailyBackupRepair | null;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;

  public constructor(target: string, series: string, repair: IDailyBackupRepair | null, signal: AbortSignal, diagnostics: Writable) {
    this.target = target;
    this.series = series;
    this.repair = repair;
    this.signal = signal;
    this.diagnostics = diagnostics;
  }

  public async holdAsync(): Promise<void> {
    for (const file of await this.listOlderAsync())
      await (Object.isNull(this.repair) ? DailyRepair.releaseAsync(file) : DailyRepair.markAsync(file, String.empty));
  }

  public async runAsync(checks: BackupChecks): Promise<boolean> {
    let isHeld = false;
    if (!Object.isNull(this.repair))
      for (const file of await this.listOlderAsync())
        isHeld = await this.settleAsync(file, await this.isWholeAsync(file, this.repair, checks)) || isHeld;
    await checks.runInTurnAsync(() => BackupRetention.keepOnlyAsync(this.target, this.series, this.diagnostics));
    return isHeld;
  }

  private async listOlderAsync(): Promise<readonly string[]> {
    const folder = path.dirname(this.target);
    return (await BackupRetention.listCheckedAsync(folder, [this.series])).map(t => path.join(folder, t.name)).filter(t => t !== this.target);
  }

  private async isWholeAsync(file: string, repair: IDailyBackupRepair, checks: BackupChecks): Promise<boolean> {
    const missing = await checks.compareAsync(repair.script, this.target, file, this.signal);
    this.signal.throwIfAborted();
    if (Object.isNull(missing))
      return false;
    if (missing.length === 0)
      return true;
    let isWhole = false;
    try {
      isWhole = await repair.repairAsync(file, missing, this.signal);
    }
    catch (error) {
      if (!this.signal.aborted)
        this.diagnostics.write(Resources.formatDailyBackupNotRepaired(file, String(error)));
    }
    if (!isWhole)
      this.signal.throwIfAborted();
    return isWhole;
  }

  private async settleAsync(file: string, isWhole: boolean): Promise<boolean> {
    if (isWhole) {
      await DailyRepair.releaseAsync(file);
      return false;
    }
    await DailyRepair.markAsync(file, Resources.heldMark);
    const tries = (await lstat(`${file}${Resources.heldSuffix}`)).size;
    if (tries < Resources.dailyBackupRepairTries) {
      this.diagnostics.write(Resources.formatDailyBackupHeld(file, tries));
      return true;
    }
    this.diagnostics.write(Resources.formatDailyBackupGivenUp(file));
    await DailyRepair.releaseAsync(file);
    return false;
  }

  private static markAsync(file: string, mark: string): Promise<void> {
    return appendFile(`${file}${Resources.heldSuffix}`, mark, { mode: Resources.privateFileMode });
  }

  private static releaseAsync(file: string): Promise<void> {
    return rm(`${file}${Resources.heldSuffix}`, { force: true });
  }
}
