/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { lstat, readFile, writeFile } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";

export class BackupRecord {
  public static async writeAsync(file: string, diagnostics: Writable, status: BigIntStats | null = null): Promise<void> {
    try {
      const text = BackupRecord.describe(status ?? await lstat(file, { bigint: true }));
      await writeFile(`${file}${Resources.recordSuffix}`, text, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    }
    catch (error) {
      diagnostics.write(Resources.formatBackupNotRecorded(file, String(error)));
    }
  }

  public static async matchesAsync(file: string, status: BigIntStats): Promise<boolean> {
    return await FilePresence.unlessMissingAsync(readFile(`${file}${Resources.recordSuffix}`, Resources.utf8Encoding)) === BackupRecord.describe(status);
  }

  public static areSame(status: BigIntStats, other: BigIntStats): boolean {
    return BackupRecord.describe(status) === BackupRecord.describe(other);
  }

  public static haveSameContent(status: BigIntStats, other: BigIntStats): boolean {
    return status.dev === other.dev && status.ino === other.ino && status.size === other.size && status.mtimeNs === other.mtimeNs;
  }

  public static async isUnreadableAsync(file: string): Promise<boolean> {
    const text = await FilePresence.unlessMissingAsync(readFile(`${file}${Resources.recordSuffix}`, Resources.utf8Encoding));
    return !Object.isNull(text) && !Resources.recordPattern.test(text);
  }

  public static isRecordedAsync(file: string): Promise<boolean> {
    return FilePresence.existsAsync(`${file}${Resources.recordSuffix}`);
  }

  private static describe(status: BigIntStats): string {
    return [status.dev, status.ino, status.size, status.mtimeNs, status.ctimeNs].join(Resources.recordSeparator);
  }
}
