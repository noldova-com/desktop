/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import { Resources } from "../../resources.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupHold } from "./backup-hold.js";
import { BackupRetention } from "./backup-retention.js";

export class DailyRepair {
  private readonly folder: string;
  private readonly series: string;
  private readonly repair: IDailyBackupRepair | null;
  private readonly moment: Date;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;

  public constructor(folder: string, series: string, repair: IDailyBackupRepair | null, moment: Date, signal: AbortSignal, diagnostics: Writable) {
    this.folder = folder;
    this.series = series;
    this.repair = repair;
    this.moment = moment;
    this.signal = signal;
    this.diagnostics = diagnostics;
  }

  public async isFullAsync(): Promise<boolean> {
    return (await this.listAsync()).filter(t => t.isSettled).length >= Resources.heldBackupLimit;
  }

  public async holdAsync(): Promise<void> {
    if (Object.isNull(this.repair)) {
      for (const hold of (await this.listAsync()).filter(t => !t.isSettled))
        await hold.noteAsync(this.moment, null);
      return;
    }
    for (const file of await this.listFreeAsync())
      await BackupHold.markAsync(file);
  }

  public async retryAsync(checks: BackupChecks): Promise<void> {
    const newest = (await this.listFreeAsync()).at(0);
    if (!Object.isUndefined(newest))
      await this.runAsync(newest, checks);
  }

  public async runAsync(copy: string, checks: BackupChecks): Promise<void> {
    if (Object.isNull(this.repair))
      return;
    for (const hold of (await this.listAsync()).filter(t => t.isTriedAgainAt(this.moment)))
      await this.settleAsync(hold, copy, this.repair, checks);
  }

  private listAsync(): Promise<readonly BackupHold[]> {
    return BackupHold.listAsync(this.folder, this.series);
  }

  private async listFreeAsync(): Promise<readonly string[]> {
    const held = (await this.listAsync()).map(t => t.file);
    return (await BackupRetention.listCheckedAsync(this.folder, [this.series])).map(t => path.join(this.folder, t.name)).filter(t => !held.includes(t));
  }

  private async settleAsync(hold: BackupHold, copy: string, repair: IDailyBackupRepair, checks: BackupChecks): Promise<void> {
    const missing = await checks.compareAsync(repair.script, copy, hold.file, this.signal);
    this.signal.throwIfAborted();
    if (Object.isNull(missing)) {
      if (!hold.isSettled)
        await hold.noteAsync(this.moment, null);
      return;
    }
    const isWhole = missing.length === 0 || await this.repairAsync(hold.file, missing, repair);
    this.signal.throwIfAborted();
    const loss = createHash(Resources.heldLossDigestAlgorithm).update(missing).digest(Resources.hexEncoding);
    if (isWhole || Object.isNull(hold.loss) && (await this.listAsync()).some(t => t.loss === loss)) {
      await BackupHold.releaseAsync(hold.file);
      return;
    }
    await hold.noteAsync(this.moment, loss);
    if (hold.loss !== loss)
      this.diagnostics.write(Resources.formatDailyBackupHeld(hold.file));
    if (hold.tries + 1 >= Resources.dailyBackupRepairTries)
      this.diagnostics.write(Resources.formatDailyBackupGivenUp(hold.file));
  }

  private async repairAsync(file: string, missing: string, repair: IDailyBackupRepair): Promise<boolean> {
    try {
      return await repair.repairAsync(file, missing, this.signal);
    }
    catch {
      if (!this.signal.aborted)
        this.diagnostics.write(Resources.formatDailyBackupNotRepaired(file));
      return false;
    }
  }
}
