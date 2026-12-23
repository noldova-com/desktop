/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupFileName } from "./backup-file-name.js";

export class DailySeries {
  private readonly folder: string;
  private readonly owner: string;

  public readonly names: readonly BackupFileName[];
  public readonly isProtected: boolean;

  private constructor(folder: string, owner: string, names: readonly BackupFileName[], isProtected: boolean) {
    this.folder = folder;
    this.owner = owner;
    this.names = names;
    this.isProtected = isProtected;
  }

  public static async readAsync(folder: string, owner: string): Promise<DailySeries> {
    const series = Resources.formatDailyBackupSeries(owner);
    const names = (await FilePresence.unlessMissingAsync(readdir(folder)) ?? []).filter(t => t.startsWith(series) && t.endsWith(Resources.backupExtension));
    const known = names.map(t => BackupFileName.parse(t, series)).filter(t => !Object.isNull(t)).sort((a, b) => a.compareNumber(b));
    return new DailySeries(folder, owner, known, known.length < names.length || known.some(t => t.isProtected));
  }

  public locate(name: BackupFileName): string {
    return path.join(this.folder, name.name);
  }

  public locateNext(stamp: string, isCompared: boolean): string {
    const position = (this.names.at(-1)?.position ?? 0) + 1;
    return path.join(this.folder, Resources.formatDailyBackupName(this.owner, position, isCompared || this.isProtected, stamp));
  }
}
