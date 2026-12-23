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

import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import type { IDailyBackupRepair } from "../../interfaces/i-daily-backup-repair.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import type { BackupChecks } from "./backup-checks.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupHold } from "./backup-hold.js";
import { BackupRetention } from "./backup-retention.js";
import { LetGoLosses } from "./let-go-losses.js";

export class DailyRepair {
  private readonly folder: string;
  private readonly series: string;
  private readonly repair: IDailyBackupRepair | null;
  private readonly moment: Date;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private readonly losses: LetGoLosses;

  public constructor(folder: string, series: string, repair: IDailyBackupRepair | null, moment: Date, signal: AbortSignal, diagnostics: Writable) {
    this.folder = folder;
    this.series = series;
    this.repair = repair;
    this.moment = moment;
    this.signal = signal;
    this.diagnostics = diagnostics;
    this.losses = new LetGoLosses(folder, series);
  }

  public async prepareAsync(checks: BackupChecks): Promise<boolean> {
    if (await this.isFullAsync()) {
      await this.retryAsync(checks);
      if ((await this.listAsync()).filter(t => t.isShown).length >= Resources.heldBackupLimit)
        return false;
    }
    if (Object.isNull(this.repair))
      await this.noteNotComparedAsync();
    else
      await this.holdAsync(await this.listFreeAsync());
    return true;
  }

  public async runAsync(copy: string, checks: BackupChecks): Promise<void> {
    const name = BackupFileName.parse(path.basename(copy), this.series);
    if (Object.isNull(this.repair) || Object.isNull(name))
      return;
    for (const hold of (await this.listAsync()).filter(t => t.file !== copy && t.isTriedAgainAt(this.moment) && t.repairedFrom !== name.stamp))
      await this.settleAsync(hold, copy, name.stamp, this.repair, checks);
  }

  private async isFullAsync(): Promise<boolean> {
    const holds = await this.listAsync();
    if (holds.filter(t => t.isSettled).length >= Resources.heldBackupLimit)
      return true;
    return !Object.isNull(this.repair) && holds.length + await this.countUnprotectedAsync(await this.listFreeAsync()) > Resources.heldBackupLimit;
  }

  private async retryAsync(checks: BackupChecks): Promise<void> {
    const [newest, ...older] = await this.listFreeAsync();
    if (Object.isNull(this.repair) || Object.isUndefined(newest))
      return;
    await this.holdAsync(older);
    if (!await this.isSoundAsync(newest, checks)) {
      await this.holdAsync([newest]);
      await this.noteNotComparedAsync();
      return;
    }
    await this.runAsync(newest, checks);
    await checks.runInTurnAsync(() => BackupRetention.keepOnlyAsync(newest, this.series, this.diagnostics));
  }

  private async holdAsync(files: readonly string[]): Promise<void> {
    for (const file of files)
      await BackupHold.markAsync(file);
  }

  private async noteNotComparedAsync(): Promise<void> {
    for (const hold of (await this.listAsync()).filter(t => !t.isShown))
      await hold.noteAsync(this.moment, null);
  }

  private listAsync(): Promise<readonly BackupHold[]> {
    return BackupHold.listAsync(this.folder, this.series);
  }

  private async listFreeAsync(): Promise<readonly string[]> {
    const held = (await this.listAsync()).map(t => t.file);
    const letGo = await this.losses.readAsync();
    return (await BackupRetention.listCheckedAsync(this.folder, [this.series]))
      .filter(t => !letGo.has(t.name)).map(t => path.join(this.folder, t.name)).filter(t => !held.includes(t));
  }

  private async countUnprotectedAsync(files: readonly string[]): Promise<number> {
    let count = 0;
    for (const file of files)
      if (!await FilePresence.existsAsync(`${file}${Resources.restoredSuffix}`))
        count++;
    return count;
  }

  private async settleAsync(hold: BackupHold, copy: string, stamp: string, repair: IDailyBackupRepair, checks: BackupChecks): Promise<void> {
    const missing = await checks.compareAsync(repair.script, copy, hold.file, this.signal);
    this.signal.throwIfAborted();
    if (missing === String.empty) {
      await BackupHold.releaseAsync(hold.file);
      return;
    }
    if (Object.isNull(missing) || !await this.isSoundAsync(hold.file, checks)) {
      if (!hold.isShown)
        await hold.noteAsync(this.moment, null);
      return;
    }
    const loss = DailyRepair.digest(missing);
    if ((await this.losses.readAsync()).has(loss)) {
      await BackupHold.releaseAsync(hold.file);
      return;
    }
    const isRepaired = await this.repairAsync(hold.file, missing, repair) && hold.repairedLoss !== loss;
    this.signal.throwIfAborted();
    if (isRepaired) {
      await hold.noteRepairAsync(stamp, loss);
      return;
    }
    if (Object.isNull(hold.loss) && await this.isCoveredAsync(hold, loss, copy, repair, checks)) {
      await BackupHold.releaseAsync(hold.file);
      return;
    }
    await hold.noteAsync(this.moment, loss);
    if (hold.loss !== loss)
      this.diagnostics.write(Resources.formatDailyBackupHeld(hold.file));
    if (hold.tries + 1 >= Resources.dailyBackupRepairTries)
      this.diagnostics.write(Resources.formatDailyBackupGivenUp(hold.file));
  }

  private async isCoveredAsync(hold: BackupHold, loss: string, copy: string, repair: IDailyBackupRepair, checks: BackupChecks): Promise<boolean> {
    for (const other of (await this.listAsync()).filter(t => t.file !== hold.file && t.loss === loss)) {
      if (!await this.isSoundAsync(other.file, checks))
        continue;
      const missing = await checks.compareAsync(repair.script, copy, other.file, this.signal);
      this.signal.throwIfAborted();
      if (!Object.isNull(missing) && DailyRepair.digest(missing) === loss)
        return true;
    }
    return false;
  }

  private async isSoundAsync(file: string, checks: BackupChecks): Promise<boolean> {
    try {
      return Object.isNull(await checks.checkCopyAsync(file, this.signal));
    }
    catch (error) {
      this.signal.throwIfAborted();
      if (!(error instanceof BackupVerificationException))
        throw error;
      return false;
    }
  }

  private static digest(missing: string): string {
    return createHash(Resources.heldLossDigestAlgorithm).update(missing).digest(Resources.hexEncoding);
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
