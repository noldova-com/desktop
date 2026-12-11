/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, open, readdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupGuard } from "./backup-guard.js";

export class BackupRetention {
  public static async trimAsync(folder: string, owners: Iterable<string>, kept: readonly string[], moment: Date, diagnostics: Writable): Promise<void> {
    const series = [...owners].flatMap(t => [Resources.formatBackupSeries(t), Resources.formatUpdateBackupSeries(t)]);
    await BackupRetention.removeOlderAsync(folder, series, kept, Resources.formatTimestamp(moment), diagnostics);
  }

  public static async trimSeriesAsync(file: string, series: string, diagnostics: Writable): Promise<void> {
    const name = BackupFileName.parse(path.basename(file), series);
    if (!Object.isNull(name))
      await BackupRetention.removeOlderAsync(path.dirname(file), [series], [file], name.stamp, diagnostics);
  }

  public static async isBackupAsync(file: string): Promise<boolean> {
    const status = await FilePresence.unlessMissingAsync(lstat(file));
    if (Object.isNull(status) || !status.isFile())
      return false;
    const header = Buffer.from(Resources.databaseHeader);
    const handle = await open(file, Resources.readFlag);
    try {
      const read = await handle.read(Buffer.alloc(header.length), 0, header.length, 0);
      return read.bytesRead === header.length && read.buffer.equals(header);
    }
    finally {
      await handle.close();
    }
  }

  private static async removeOlderAsync(
    folder: string,
    series: readonly string[],
    kept: readonly string[],
    through: string,
    diagnostics: Writable): Promise<void> {
    try {
      if (!await FilePresence.existsAsync(folder))
        return;
      const guard = await BackupGuard.holdAloneAsync(folder);
      if (Object.isNull(guard)) {
        diagnostics.write(Resources.formatOlderBackupsBusy(folder));
        return;
      }
      try {
        const names = await readdir(folder);
        const resolved = kept.map(t => path.resolve(t));
        for (const start of series)
          await BackupRetention.removeSeriesAsync(folder, names, start, resolved, through, diagnostics);
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupsNotChecked(folder, String(error)));
    }
  }

  private static async removeSeriesAsync(
    folder: string,
    names: readonly string[],
    series: string,
    kept: readonly string[],
    through: string,
    diagnostics: Writable): Promise<void> {
    const backups: BackupFileName[] = [];
    for (const name of names) {
      const parsed = BackupFileName.parse(name, series);
      if (!Object.isNull(parsed) && parsed.stamp <= through && await BackupRetention.isBackupAsync(path.join(folder, name)))
        backups.push(parsed);
    }
    const keepers = backups.filter(t => kept.includes(path.resolve(folder, t.name)));
    const keep = keepers.length > 0 ? keepers : backups.sort((a, b) => b.compare(a)).slice(0, Resources.keptBackupCount);
    for (const backup of backups.filter(t => !keep.includes(t)))
      try {
        for (const suffix of [...Resources.databaseFileSuffixes, Resources.sourceRecordSuffix])
          await rm(path.join(folder, `${backup.name}${suffix}`), { force: true });
      }
      catch (error) {
        diagnostics.write(Resources.formatOlderBackupNotRemoved(path.join(folder, backup.name), String(error)));
      }
  }
}
