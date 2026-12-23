/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { link, lstat, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { StartupCancelledException } from "../../exceptions/startup-cancelled.exception.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupRecord } from "./backup-record.js";
import { DatabaseComparison } from "./database-comparison.js";

export class UpdateCopy {
  private readonly file: string;
  private readonly status: BigIntStats;

  private constructor(file: string, status: BigIntStats) {
    this.file = file;
    this.status = status;
  }

  public static async findAsync(folder: string, owner: string): Promise<UpdateCopy | null> {
    const series = Resources.formatUpdateBackupSeries(owner);
    const newest = (await readdir(folder)).map(t => BackupFileName.parse(t, series)).filter(t => !Object.isNull(t)).sort((a, b) => b.compare(a)).at(0);
    if (Object.isUndefined(newest))
      return null;
    const file = path.join(folder, newest.name);
    const status = await lstat(file, { bigint: true });
    return status.isFile() && await BackupRecord.describesContentAsync(file, status) ? new UpdateCopy(file, status) : null;
  }

  public async takeAsync(database: string, target: string, report: () => void, diagnostics: Writable): Promise<boolean> {
    try {
      if ((await stat(database, { bigint: true })).size !== this.status.size)
        return false;
      return await DatabaseComparison.areSameAsync(database, this.file, report) && await this.linkAsync(target);
    }
    catch (error) {
      if (error instanceof StartupCancelledException)
        throw error;
      diagnostics.write(Resources.formatUpdateCopyNotTaken(this.file, String(error)));
      return false;
    }
  }

  private async linkAsync(target: string): Promise<boolean> {
    if (await FilePresence.existsAsync(target))
      return false;
    for (const suffix of Resources.backupSideSuffixes)
      await rm(`${target}${suffix}`, { force: true });
    for (const file of [this.file, target])
      await writeFile(`${file}${Resources.linkedSuffix}`, String.empty, { mode: Resources.privateFileMode });
    await link(this.file, target);
    const status = await lstat(target, { bigint: true });
    if (!BackupRecord.haveSameContent(this.status, status)) {
      for (const suffix of [String.empty, Resources.linkedSuffix])
        await rm(`${target}${suffix}`, { force: true });
      return false;
    }
    await BackupRecord.replaceAsync(this.file, status);
    await FileFlush.flushFolderAsync(path.dirname(target));
    return true;
  }
}
