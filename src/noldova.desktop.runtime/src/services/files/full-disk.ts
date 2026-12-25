/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { BackupSpace } from "../database/backup-space.js";
import { FolderCreation } from "./folder-creation.js";

export class FullDisk {
  public readonly folder: string;
  public readonly freeBytes: number;

  private constructor(folder: string, freeBytes: number) {
    this.folder = folder;
    this.freeBytes = freeBytes;
  }

  public get neededBytes(): number {
    return this.freeBytes + Resources.minimumMigrationSpaceBytes;
  }

  public static async findAsync(dataDirectory: string): Promise<FullDisk | null> {
    try {
      await FolderCreation.createAsync(dataDirectory);
      await FullDisk.tryWritingAsync(path.join(dataDirectory, Resources.formatSpaceTestName(randomUUID())));
      return null;
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.fullDiskCodes))
        return null;
      return new FullDisk(dataDirectory, await BackupSpace.measureFreeAsync(await FullDisk.findExistingAsync(dataDirectory)));
    }
  }

  public static isSuspectedFrom(error: unknown): boolean {
    const seen = new Set<unknown>();
    for (let current = error; current instanceof Error && !seen.has(current); current = current.cause) {
      if (SystemErrorCode.isAny(current, Resources.fullDiskCodes) || FullDisk.isUnwritableDatabase(current))
        return true;
      seen.add(current);
    }
    return false;
  }

  private static async tryWritingAsync(file: string): Promise<void> {
    try {
      await writeFile(file, new Uint8Array(Resources.spaceTestBytes), { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode, flush: true });
    }
    finally {
      await rm(file, { force: true });
    }
  }

  private static isUnwritableDatabase(error: Error): boolean {
    if (!SystemErrorCode.is(error, Resources.sqliteErrorCode) || !(Resources.errorCodeField in error))
      return false;
    return Resources.fullDiskDatabaseCodes.includes(Number(error[Resources.errorCodeField]) % Resources.sqlitePrimaryCodeModulus);
  }

  private static findExistingAsync(folder: string): Promise<string> {
    const parent = path.dirname(folder);
    return parent === folder ? Promise.resolve(folder) : stat(folder).then(() => folder, () => FullDisk.findExistingAsync(parent));
  }
}
