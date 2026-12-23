/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class BackupFileName {
  public readonly name: string;
  public readonly stamp: string;
  public readonly position: number;
  public readonly isDaily: boolean;
  public readonly isProtected: boolean;

  private constructor(name: string, stamp: string, position: number, isDaily: boolean, isProtected: boolean) {
    this.name = name;
    this.stamp = stamp;
    this.position = position;
    this.isDaily = isDaily;
    this.isProtected = isProtected;
  }

  public static parse(name: string, series: string): BackupFileName | null {
    if (!name.startsWith(series))
      return null;
    const isDaily = series.endsWith(Resources.dailyBackupInfix);
    const match = (isDaily ? Resources.dailyTailPattern : Resources.backupTailPattern).exec(name.slice(series.length));
    if (Object.isNull(match))
      return null;
    const position = Object.isUndefined(match[1]) ? 0 : Number(match[1]);
    return new BackupFileName(name, String(match.at(-1)), position, isDaily, isDaily && !Object.isUndefined(match[1]) && match[2] !== Resources.unprotectedMark);
  }

  public static isLeftover(name: string): boolean {
    const stamp = Resources.backupLeftoverPattern.exec(name)?.[1];
    if (Object.isUndefined(stamp))
      return false;
    const moment = BackupFileName.parseStamp(stamp);
    return !Number.isNaN(moment.getTime()) && Resources.formatTimestamp(moment) === stamp;
  }

  public get moment(): Date {
    return BackupFileName.parseStamp(this.stamp);
  }

  public compare(other: BackupFileName): number {
    return this.stamp === other.stamp ? this.position - other.position : this.stamp < other.stamp ? -1 : 1;
  }

  public compareNumber(other: BackupFileName): number {
    return this.position === other.position ? this.compare(other) : this.position - other.position;
  }

  public static parseStamp(stamp: string): Date {
    return new Date(stamp.replace(Resources.timestampPattern, Resources.timestampReplacement));
  }
}
