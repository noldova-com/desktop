/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, open, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupRecord } from "./backup-record.js";

export class SourceStamp {
  public static async readAsync(file: string): Promise<string | null> {
    const log = await FilePresence.unlessMissingAsync(stat(`${file}${Resources.writeAheadLogSuffix}`));
    if (!Object.isNull(log) && log.size > 0)
      return null;
    const status = await stat(file, { bigint: true });
    const header = Buffer.alloc(Resources.headerCounterLength);
    const handle = await open(file, Resources.readFlag);
    try {
      await handle.read(header, 0, Resources.headerCounterLength, Resources.headerCounterOffset);
    }
    finally {
      await handle.close();
    }
    return [status.dev, status.ino, status.size, status.mtimeNs, header.readUInt32BE()].join(Resources.recordSeparator);
  }

  public static async writeAsync(backup: string, stamp: string, diagnostics: Writable): Promise<void> {
    try {
      await writeFile(`${backup}${Resources.sourceSuffix}`, stamp, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    }
    catch (error) {
      diagnostics.write(Resources.formatSourceNotRecorded(backup, String(error)));
    }
  }

  public static async findBackupAsync(folder: string, owner: string, stamp: string): Promise<string | null> {
    const series = Resources.formatUpdateBackupSeries(owner);
    const names = await FilePresence.unlessMissingAsync(readdir(folder)) ?? [];
    const newest = names.flatMap(t => {
      const name = BackupFileName.parse(t, series);
      return Object.isNull(name) ? [] : [name];
    }).sort((a, b) => b.compare(a)).at(0);
    if (Object.isUndefined(newest))
      return null;
    const backup = path.join(folder, newest.name);
    const status = await lstat(backup, { bigint: true });
    const source = await FilePresence.unlessMissingAsync(readFile(`${backup}${Resources.sourceSuffix}`, Resources.utf8Encoding));
    return status.isFile() && source === stamp && await BackupRecord.matchesAsync(backup, status) ? backup : null;
  }
}
