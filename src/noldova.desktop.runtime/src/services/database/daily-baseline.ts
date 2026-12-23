/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { BackupFileName } from "./backup-file-name.js";
import type { DailyReading } from "./daily-reading.js";

export class DailyBaseline {
  private readonly name: BackupFileName | null;

  public readonly file: string | null;
  public readonly isProtected: boolean;

  private constructor(name: BackupFileName | null, file: string | null, isProtected: boolean) {
    this.name = name;
    this.file = file;
    this.isProtected = isProtected;
  }

  public static ofCopy(file: string): DailyBaseline {
    return new DailyBaseline(null, file, true);
  }

  public static ofNewest(newest: DailyReading | null): DailyBaseline {
    return Object.isNull(newest) ? new DailyBaseline(null, null, false) : new DailyBaseline(newest.name, newest.known.file, newest.name.isProtected);
  }

  public isBefore(name: BackupFileName): boolean {
    return !Object.isNull(this.name) && name.compareNumber(this.name) > 0;
  }
}
