/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { lstat } from "node:fs/promises";

import "@noldova/context.core";

import { FilePresence } from "../files/file-presence.js";
import { BackupRecord } from "./backup-record.js";

export class KnownFile {
  public readonly file: string;
  public readonly status: BigIntStats;

  public constructor(file: string, status: BigIntStats) {
    this.file = file;
    this.status = status;
  }

  public static async readAsync(file: string): Promise<KnownFile | null> {
    const status = await FilePresence.unlessMissingAsync(lstat(file, { bigint: true }));
    return Object.isNull(status) || !status.isFile() ? null : new KnownFile(file, status);
  }

  public async isUnchangedAsync(): Promise<boolean> {
    const current = await KnownFile.readAsync(this.file);
    return !Object.isNull(current) && BackupRecord.areSame(this.status, current.status);
  }
}
