/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { link, readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRetention } from "./backup-retention.js";

export class UpdateBackupReuse {
  private readonly size: number;
  private readonly modified: number;
  private readonly isUnwritten: boolean;

  private constructor(size: number, modified: number, isUnwritten: boolean) {
    this.size = size;
    this.modified = modified;
    this.isUnwritten = isUnwritten;
  }

  public static async readAsync(file: string): Promise<UpdateBackupReuse> {
    const database = await FilePresence.unlessMissingAsync(stat(file));
    const logs = await Promise.all([Resources.writeAheadLogSuffix, Resources.journalSuffix].map(t => FilePresence.unlessMissingAsync(stat(`${file}${t}`))));
    const isUnlogged = logs.every(t => Object.isNull(t) || t.size === 0);
    return Object.isNull(database) ? new UpdateBackupReuse(0, 0, false) : new UpdateBackupReuse(database.size, database.mtimeMs, isUnlogged);
  }

  public async linkAsync(folder: string, owner: string, name: string, diagnostics: Writable): Promise<string | null> {
    if (!this.isUnwritten)
      return null;
    const series = Resources.formatUpdateBackupSeries(owner);
    const names = await FilePresence.unlessMissingAsync(readdir(folder));
    const newest = Object.isNull(names) ? undefined : names.filter(t => !Object.isUndefined(BackupRetention.stampOf(t, series))).sort().at(-1);
    if (Object.isUndefined(newest))
      return null;
    const copy = path.join(folder, newest);
    const copied = await stat(copy);
    if (copied.size !== this.size || copied.mtimeMs <= this.modified)
      return null;
    const target = path.join(folder, name);
    try {
      const guard = await BackupGuard.holdAsync(folder);
      try {
        await link(copy, target);
      }
      finally {
        guard.release();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatUpdateBackupNotLinked(target, String(error)));
      return null;
    }
    return target;
  }
}
