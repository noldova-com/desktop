/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import type { IRestoreDrive } from "../../interfaces/i-restore-drive.js";
import { DatabaseSet } from "../../models/database-set.js";
import { Resources } from "../../resources.js";

export class DatabaseFiles {
  private readonly drive: IRestoreDrive;

  public constructor(drive: IRestoreDrive) {
    this.drive = drive;
  }

  public async readAsync(database: string): Promise<DatabaseSet> {
    const prints = new Map<string, string>();
    for (const suffix of Resources.databaseFileSuffixes) {
      const print = await this.drive.identifyAsync(`${database}${suffix}`);
      if (!Object.isNull(print))
        prints.set(suffix, print);
    }
    return new DatabaseSet(prints);
  }

  public async moveAsync(files: DatabaseSet, from: string, to: string, isDatabaseLast: boolean = false): Promise<void> {
    const suffixes = isDatabaseLast ? [...Resources.databaseFileSuffixes].reverse() : Resources.databaseFileSuffixes;
    for (const suffix of suffixes) {
      const print = files.find(suffix);
      if (!Object.isNull(print))
        await this.moveOneAsync(`${from}${suffix}`, `${to}${suffix}`, print);
    }
  }

  public async removeAsync(files: DatabaseSet, database: string): Promise<void> {
    for (const suffix of Resources.databaseFileSuffixes) {
      const print = files.find(suffix);
      if (!Object.isNull(print))
        await this.drive.removeAsync(`${database}${suffix}`, print);
    }
  }

  private async moveOneAsync(from: string, to: string, print: string): Promise<void> {
    if (await this.drive.identifyAsync(from) !== print)
      return;
    const there = await this.drive.identifyAsync(to);
    if (Object.isNull(there))
      await this.drive.linkAsync(from, to);
    else if (there !== print)
      throw new RestoreUnfinishedException(to, new ExceptionOptions(Resources.formatRestoreBlocked(to)));
    await this.drive.flushFolderAsync(path.dirname(to));
    await this.drive.removeAsync(from, print);
    await this.drive.flushFolderAsync(path.dirname(from));
  }
}
