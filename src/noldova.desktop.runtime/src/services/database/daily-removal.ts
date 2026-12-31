/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";
import { BackupRetention } from "./backup-retention.js";
import type { KnownFile } from "./known-file.js";

export class DailyRemoval {
  private readonly backup: KnownFile;
  private readonly survivors: readonly KnownFile[];

  public constructor(backup: KnownFile, survivors: readonly KnownFile[]) {
    this.backup = backup;
    this.survivors = survivors;
  }

  public static async runAsync(folder: string, series: string, removals: readonly DailyRemoval[], baseline: KnownFile, diagnostics: Writable): Promise<void> {
    if (removals.length === 0)
      return;
    try {
      for (const file of new Set([baseline, ...removals.flatMap(t => t.survivors)].map(t => t.file)))
        await FileFlush.flushAsync(file);
      await FileFlush.flushFolderAsync(folder);
      const guard = await BackupGuard.holdAloneAsync(folder);
      if (Object.isNull(guard)) {
        diagnostics.write(Resources.formatOlderBackupsBusy(folder));
        return;
      }
      try {
        const record = await BackupRecord.readAsync(baseline.file);
        record.tellProblem(diagnostics);
        const isChecked = record.matches(baseline.status);
        for (const removal of removals)
          if (await removal.isSafeAsync(baseline))
            await BackupRetention.removeDailyAsync(removal.backup.file, isChecked, diagnostics);
        await BackupRetention.removeOrphansAsync(folder, await readdir(folder), series, diagnostics);
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupsNotChecked(folder, String(error)));
    }
  }

  private async isSafeAsync(baseline: KnownFile): Promise<boolean> {
    const staying = [baseline, ...this.survivors];
    if (staying.some(t => t.file === this.backup.file))
      return false;
    for (const known of [this.backup, ...staying])
      if (!await known.isUnchangedAsync())
        return false;
    return true;
  }
}
