/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRetention } from "./backup-retention.js";

export class UpdateBackupSource {
  public readonly text: string;

  private constructor(text: string) {
    this.text = text;
  }

  public static async readAsync(file: string, diagnostics: Writable): Promise<UpdateBackupSource | null> {
    try {
      const database = await FilePresence.unlessMissingAsync(stat(file, { bigint: true }));
      if (Object.isNull(database))
        return null;
      for (const suffix of [Resources.writeAheadLogSuffix, Resources.journalSuffix]) {
        const log = await FilePresence.unlessMissingAsync(stat(`${file}${suffix}`, { bigint: true }));
        if (!Object.isNull(log) && log.size > 0n)
          return null;
      }
      return new UpdateBackupSource([database.dev, database.ino, database.size, database.mtimeNs, database.ctimeNs].join(Resources.sourceRecordSeparator));
    }
    catch (error) {
      diagnostics.write(Resources.formatDatabaseStateUnread(file, String(error)));
      return null;
    }
  }

  public async recordAsync(file: string, copy: string, diagnostics: Writable): Promise<void> {
    const after = await UpdateBackupSource.readAsync(file, diagnostics);
    if (Object.isNull(after) || after.text !== this.text)
      return;
    try {
      await writeFile(`${copy}${Resources.sourceRecordSuffix}`, this.text, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    }
    catch (error) {
      diagnostics.write(Resources.formatSourceNotRecorded(copy, String(error)));
    }
  }

  public async findCopyAsync(folder: string, owner: string, diagnostics: Writable): Promise<string | null> {
    try {
      const guard = await BackupGuard.holdAsync(folder);
      try {
        const series = Resources.formatUpdateBackupSeries(owner);
        for (const name of (await readdir(folder)).filter(t => !Object.isNull(BackupFileName.parse(t, series)))) {
          const copy = path.join(folder, name);
          const record = await FilePresence.unlessMissingAsync(readFile(`${copy}${Resources.sourceRecordSuffix}`, Resources.utf8Encoding));
          if (record === this.text && await BackupRetention.isBackupAsync(copy))
            return copy;
        }
        return null;
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatUpdateBackupNotChecked(folder, String(error)));
      return null;
    }
  }
}
