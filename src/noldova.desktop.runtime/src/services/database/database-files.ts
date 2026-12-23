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
import { RuntimeException } from "../../exceptions/runtime.exception.js";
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
      if (!Object.isNull(print) && await this.drive.identifyAsync(`${from}${suffix}`) === print)
        await this.moveOneAsync(files, suffix, print, from, to);
    }
  }

  public async removeAsync(files: DatabaseSet, database: string): Promise<void> {
    for (const suffix of Resources.databaseFileSuffixes) {
      const print = files.find(suffix);
      if (!Object.isNull(print))
        await this.drive.removeAsync(`${database}${suffix}`, print);
    }
  }

  private async makeRoomAsync(files: DatabaseSet, to: string): Promise<void> {
    const folder = path.dirname(to);
    if (await this.drive.createFolderAsync(folder))
      await this.drive.flushFolderAsync(path.dirname(folder));
    if (!(await this.readAsync(to)).isWithin(files))
      throw new RestoreUnfinishedException(to, new ExceptionOptions(Resources.formatRestoreBlocked(to)));
  }

  private async requireAsync(file: string, print: string): Promise<void> {
    if (await this.drive.identifyAsync(file) !== print)
      throw new RuntimeException(Resources.formatRestoreBlocked(file));
  }

  private async moveOneAsync(files: DatabaseSet, suffix: string, print: string, from: string, to: string): Promise<void> {
    const [source, target] = [`${from}${suffix}`, `${to}${suffix}`];
    await this.makeRoomAsync(files, to);
    if (Object.isNull(await this.drive.identifyAsync(target)))
      await this.drive.linkAsync(source, target);
    await this.drive.flushFolderAsync(path.dirname(target));
    await this.drive.removeAsync(source, print, () => this.requireAsync(target, print));
    await this.drive.flushFolderAsync(path.dirname(source));
  }
}
