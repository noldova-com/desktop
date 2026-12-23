/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:fs";
import { lstat, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";

export class BackupHold {
  public readonly file: string;
  public readonly madeAt: string;
  public readonly size: number;
  public readonly isSettled: boolean;
  public readonly loss: string | null;
  public readonly repairedLoss: string | null;
  public readonly repairedFrom: string | null;
  public readonly tries: number;

  private readonly triedAt: Date | null;

  private constructor(file: string, backup: BackupFileName, size: number, text: string) {
    this.file = file;
    this.madeAt = backup.moment.toISOString();
    this.size = size;
    const lines = [...text.matchAll(Resources.heldLinePattern)];
    const known = lines.filter(t => t[2] !== Resources.heldUnknownLoss && !BackupHold.isRepair(t));
    const last = known.at(-1);
    const newest = lines.at(-1);
    const repair = !Object.isUndefined(newest) && BackupHold.isRepair(newest) ? newest : null;
    this.isSettled = lines.length > 0;
    this.repairedLoss = Object.isNull(repair) ? null : String(repair[2]).slice(Resources.heldRepairedPrefix.length);
    this.repairedFrom = Object.isNull(repair) ? null : String(repair[1]);
    this.tries = known.length;
    this.loss = Object.isUndefined(last) ? null : String(last[2]);
    this.triedAt = Object.isUndefined(last) ? null : BackupFileName.parseStamp(String(last[1]));
  }

  public static async listAsync(folder: string, series: string): Promise<readonly BackupHold[]> {
    const names = await FilePresence.unlessMissingAsync(readdir(folder)) ?? [];
    const held = names.filter(t => names.includes(`${t}${Resources.heldSuffix}`)).map(t => BackupFileName.parse(t, series)).filter(t => !Object.isNull(t));
    const holds: BackupHold[] = [];
    for (const backup of held.sort((a, b) => a.compare(b))) {
      const file = path.join(folder, backup.name);
      const status = await FilePresence.unlessMissingAsync(lstat(file));
      const text = await FilePresence.unlessMissingAsync(readFile(`${file}${Resources.heldSuffix}`, Resources.utf8Encoding));
      if (!Object.isNull(status) && !Object.isNull(text))
        holds.push(new BackupHold(file, backup, status.size, text));
    }
    return holds;
  }

  public get isRepaired(): boolean {
    return !Object.isNull(this.repairedLoss);
  }

  public get isShown(): boolean {
    return this.isSettled && !this.isRepaired;
  }

  public static async markAsync(file: string): Promise<void> {
    await writeFile(`${file}${Resources.heldSuffix}`, String.empty, { mode: Resources.privateFileMode });
    await FileFlush.flushAsync(`${file}${Resources.heldSuffix}`);
    await FileFlush.flushFolderAsync(path.dirname(file));
  }

  public static describeProblem(holds: readonly BackupHold[]): string | null {
    if (holds.length >= Resources.heldBackupLimit)
      return Resources.dailyBackupsHeldFull;
    if (holds.some(t => Object.isNull(t.loss)))
      return Resources.dailyBackupNotCompared;
    return holds.length > 0 ? Resources.dailyBackupOlderHeld : null;
  }

  public isTriedAgainAt(moment: Date): boolean {
    return this.tries < Resources.dailyBackupRepairTries
      && (Object.isNull(this.triedAt) || Math.abs(moment.getTime() - this.triedAt.getTime()) >= Resources.dailyBackupPeriod);
  }

  public noteAsync(moment: Date, loss: string | null): Promise<void> {
    return this.appendAsync(Resources.formatHeldLine(Resources.formatTimestamp(moment), loss ?? Resources.heldUnknownLoss));
  }

  public noteRepairAsync(copyStamp: string, loss: string): Promise<void> {
    return this.appendAsync(Resources.formatHeldLine(copyStamp, `${Resources.heldRepairedPrefix}${loss}`));
  }

  public static releaseAsync(file: string): Promise<void> {
    return rm(`${file}${Resources.heldSuffix}`, { force: true });
  }

  private async appendAsync(text: string): Promise<void> {
    const handle = await FilePresence.unlessMissingAsync(open(`${this.file}${Resources.heldSuffix}`, constants.O_WRONLY | constants.O_APPEND));
    if (Object.isNull(handle))
      return;
    try {
      await handle.writeFile(text);
    }
    finally {
      await handle.close();
    }
    await FilePresence.unlessMissingAsync(FileFlush.flushAsync(`${this.file}${Resources.heldSuffix}`));
  }

  private static isRepair(line: RegExpExecArray): boolean {
    return String(line[2]).startsWith(Resources.heldRepairedPrefix);
  }
}
