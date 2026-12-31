/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { OneStepFile } from "../files/one-step-file.js";

export class BackupRecord {
  public static async writeAsync(file: string, diagnostics: Writable, status: BigIntStats | null = null): Promise<void> {
    try {
      const text = BackupRecord.describe(status ?? await lstat(file, { bigint: true }));
      await OneStepFile.createAsync(`${file}${Resources.recordSuffix}`, text);
    }
    catch (error) {
      diagnostics.write(Resources.formatBackupNotRecorded(file, String(error)));
    }
  }

  public static replaceAsync(file: string, status: BigIntStats): Promise<void> {
    return OneStepFile.replaceAsync(`${file}${Resources.recordSuffix}`, BackupRecord.describe(status));
  }

  public static async describesContentAsync(file: string, status: BigIntStats): Promise<boolean> {
    const text = await BackupRecord.readTextAsync(file);
    if (Object.isNull(text) || !Resources.recordPattern.test(text))
      return false;
    const [recorded, current] = [text, BackupRecord.describe(status)].map(t => t.slice(0, t.lastIndexOf(Resources.recordSeparator)));
    return recorded === current;
  }

  public static async matchesAsync(file: string, status: BigIntStats): Promise<boolean> {
    return await BackupRecord.findTextAsync(file) === BackupRecord.describe(status);
  }

  public static areSame(status: BigIntStats, other: BigIntStats): boolean {
    return BackupRecord.describe(status) === BackupRecord.describe(other);
  }

  public static haveSameContent(status: BigIntStats, other: BigIntStats): boolean {
    return status.dev === other.dev && status.ino === other.ino && status.size === other.size && status.mtimeNs === other.mtimeNs;
  }

  public static async isMalformedAsync(file: string): Promise<boolean> {
    const text = await BackupRecord.findTextAsync(file);
    return !Object.isNull(text) && !Resources.recordPattern.test(text);
  }

  public static async findProblemAsync(file: string): Promise<string | null> {
    try {
      await BackupRecord.readTextAsync(file);
      return null;
    }
    catch (error) {
      return String(error);
    }
  }

  private static async findTextAsync(file: string): Promise<string | null> {
    try {
      return await BackupRecord.readTextAsync(file);
    }
    catch {
      return null;
    }
  }

  private static readTextAsync(file: string): Promise<string | null> {
    return FilePresence.unlessMissingAsync(readFile(`${file}${Resources.recordSuffix}`, Resources.utf8Encoding));
  }

  private static describe(status: BigIntStats): string {
    return [status.dev, status.ino, status.size, status.mtimeNs, status.ctimeNs].join(Resources.recordSeparator);
  }
}
