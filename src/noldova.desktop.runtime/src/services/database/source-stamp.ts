/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, open, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { RuntimeBuild } from "../../models/runtime-build.js";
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

  public static async takeAsync(file: string): Promise<string | null> {
    const record = `${file}${Resources.reuseSuffix}`;
    const name = await FilePresence.unlessMissingAsync(readFile(record, Resources.utf8Encoding));
    if (Object.isNull(name))
      return null;
    return Object.isNull(await FilePresence.unlessMissingAsync(unlink(record))) ? null : name;
  }

  public static async writeAsync(file: string, backup: string, stamp: string, version: string, diagnostics: Writable): Promise<void> {
    try {
      await writeFile(`${backup}${Resources.sourceSuffix}`, [version, stamp].join(Resources.recordSeparator), { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
      await writeFile(`${file}${Resources.reuseSuffix}`, path.basename(backup), { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    }
    catch (error) {
      diagnostics.write(Resources.formatSourceNotRecorded(backup, String(error)));
    }
  }

  public static async findBackupAsync(folder: string, owner: string, stamp: string, permitted: string): Promise<string | null> {
    const series = Resources.formatUpdateBackupSeries(owner);
    const names = await FilePresence.unlessMissingAsync(readdir(folder)) ?? [];
    const newest = names.flatMap(t => {
      const name = BackupFileName.parse(t, series);
      return Object.isNull(name) ? [] : [name];
    }).sort((a, b) => b.compare(a)).at(0);
    if (newest?.name !== permitted)
      return null;
    const backup = path.join(folder, newest.name);
    const status = await lstat(backup, { bigint: true });
    const source = await FilePresence.unlessMissingAsync(readFile(`${backup}${Resources.sourceSuffix}`, Resources.utf8Encoding));
    return status.isFile() && source === [RuntimeBuild.identity.productVersion, stamp].join(Resources.recordSeparator) && await BackupRecord.matchesAsync(backup, status) ? backup : null;
  }
}
