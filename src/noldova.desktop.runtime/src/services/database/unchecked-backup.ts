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

  public static list(names: readonly string[], suffix: string): readonly UncheckedBackup[] {
    return names.filter(t => names.includes(`${t}${suffix}`)).map(t => UncheckedBackup.parse(t)).filter(t => !Object.isNull(t)).sort((a, b) => b.compare(a));
  }

  public static parse(name: string): UncheckedBackup | null {
    const owner = Resources.uncheckedBackupPattern.exec(name)?.[1] ?? String.empty;
    const file = BackupFileName.parse(name, `${owner}${Resources.backupInfix}`);
    return Object.isNull(file) ? null : new UncheckedBackup(owner, Resources.formatBackupSeries(owner, file.position), file);
  }

  public get name(): string {
    return this.file.name;
  }

  public get stamp(): string {
    return this.file.stamp;
  }

  public compare(other: UncheckedBackup): number {
    return this.file.compare(other.file);
  }
}
