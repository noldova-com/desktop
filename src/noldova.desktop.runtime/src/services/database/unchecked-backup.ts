/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { BackupFileName } from "./backup-file-name.js";

export class UncheckedBackup {
  private readonly file: BackupFileName;

  public readonly owner: string;
  public readonly series: string;

  private constructor(owner: string, series: string, file: BackupFileName) {
    this.owner = owner;
    this.series = series;
    this.file = file;
  }

  public static parse(marker: string): UncheckedBackup | null {
    const match = Resources.uncheckedBackupPattern.exec(marker);
    if (Object.isNull(match))
      return null;
    const owner = String(match[2]);
    const file = BackupFileName.parse(String(match[1]), `${owner}${Resources.backupInfix}`);
    return Object.isNull(file) ? null : new UncheckedBackup(owner, Resources.formatBackupSeries(owner, file.position), file);
  }

  public get name(): string {
    return this.file.name;
  }

  public compare(other: UncheckedBackup): number {
    return this.file.compare(other.file);
  }
}
