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

  public static async findAsync(folder: string, owner: string, diagnostics: Writable): Promise<UpdateCopy | null> {
    try {
      return await UpdateCopy.findNewestAsync(folder, owner);
    }
    catch (error) {
      diagnostics.write(Resources.formatUpdateCopyNotFound(folder, String(error)));
      return null;
    }
  }

  public async takeAsync(database: string, target: string, report: () => void, diagnostics: Writable): Promise<boolean> {
    let linked: BigIntStats | null;
    try {
      if ((await stat(database, { bigint: true })).size !== this.status.size || !await DatabaseComparison.areSameAsync(database, this.file, report))
        return false;
      linked = await this.linkAsync(target);
    }
    catch (error) {
      if (error instanceof StartupCancelledException)
        throw error;
      diagnostics.write(Resources.formatUpdateCopyNotTaken(this.file, String(error)));
      return false;
    }
    if (Object.isNull(linked))
      return false;
    await this.settleAsync(linked, diagnostics);
    return true;
  }

  private static async findNewestAsync(folder: string, owner: string): Promise<UpdateCopy | null> {
    const series = Resources.formatUpdateBackupSeries(owner);
    const newest = (await readdir(folder)).map(t => BackupFileName.parse(t, series)).filter(t => !Object.isNull(t)).sort((a, b) => b.compare(a)).at(0);
    if (Object.isUndefined(newest))
      return null;
    const file = path.join(folder, newest.name);
    const status = await lstat(file, { bigint: true });
    return status.isFile() && await BackupRecord.describesContentAsync(file, status) ? new UpdateCopy(file, status) : null;
  }

  private async settleAsync(status: BigIntStats, diagnostics: Writable): Promise<void> {
    try {
      await BackupRecord.replaceAsync(this.file, status);
      await FileFlush.flushFolderAsync(path.dirname(this.file));
    }
    catch (error) {
      diagnostics.write(Resources.formatUpdateCopyNotSettled(this.file, String(error)));
    }
  }

  private async linkAsync(target: string): Promise<BigIntStats | null> {
    if (await FilePresence.existsAsync(target))
      return null;
    for (const suffix of Resources.backupSideSuffixes)
      await rm(`${target}${suffix}`, { force: true });
    for (const file of [this.file, target])
      await writeFile(`${file}${Resources.linkedSuffix}`, String.empty, { mode: Resources.privateFileMode });
    await link(this.file, target);
    let isSame = false;
    try {
      const status = await lstat(target, { bigint: true });
      isSame = BackupRecord.haveSameContent(this.status, status);
      return isSame ? status : null;
    }
    finally {
      if (!isSame)
        for (const suffix of [String.empty, Resources.linkedSuffix])
          await rm(`${target}${suffix}`, { force: true });
    }
  }
}
