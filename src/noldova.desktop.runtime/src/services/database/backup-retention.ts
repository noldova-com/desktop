/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupGuard } from "./backup-guard.js";

export class BackupRetention {
  public static async trimAsync(folder: string, owners: Iterable<string>, moment: Date, diagnostics: Writable): Promise<void> {
    let guard: BackupGuard;
    try {
      if (!await FilePresence.existsAsync(folder))
        return;
      guard = await BackupGuard.holdAsync(folder);
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupsNotChecked(folder, String(error)));
      return;
    }
    try {
      const through = Resources.formatTimestamp(moment);
      for (const owner of owners) {
        await BackupRetention.removeOlderAsync(folder, Resources.formatBackupSeries(owner), through, diagnostics);
        await BackupRetention.removeOlderAsync(folder, Resources.formatUpdateBackupSeries(owner), through, diagnostics);
      }
    }
    finally {
      guard.release();
    }
  }

  public static async removeOlderAsync(folder: string, series: string, through: string, diagnostics: Writable): Promise<void> {
    let names: string[];
    try {
      names = await readdir(folder);
    }
    catch (error) {
      diagnostics.write(Resources.formatOlderBackupsNotChecked(folder, String(error)));
      return;
    }
    const dated = names.flatMap(t => {
      const stamp = BackupRetention.stampOf(t, series);
      return Object.isUndefined(stamp) || stamp > through ? [] : [`${stamp}${Resources.folderSeparator}${t}`];
    });
    for (const name of dated.sort().reverse().slice(Resources.keptBackupCount).map(t => t.slice(t.indexOf(Resources.folderSeparator) + 1)))
      try {
        for (const suffix of [...Resources.databaseFileSuffixes].reverse())
          await rm(path.join(folder, `${name}${suffix}`), { force: true });
      }
      catch (error) {
        diagnostics.write(Resources.formatOlderBackupNotRemoved(path.join(folder, name), String(error)));
      }
  }

  public static stampOf(name: string, series: string): string | undefined {
    return name.startsWith(series) ? Resources.backupTailPattern.exec(name.slice(series.length))?.[1] : undefined;
  }
}
