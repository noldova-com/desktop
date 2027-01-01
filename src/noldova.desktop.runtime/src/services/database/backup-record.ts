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
  private readonly file: string;
  private readonly text: string | null;
  private readonly problem: string | null;

  private constructor(file: string, text: string | null, problem: string | null) {
    this.file = file;
    this.text = text;
    this.problem = problem;
  }

  public static async readAsync(file: string): Promise<BackupRecord> {
    try {
      return new BackupRecord(file, await BackupRecord.readTextAsync(file), null);
    }
    catch (error) {
      return new BackupRecord(file, null, String(error));
    }
  }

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
    return new BackupRecord(file, await BackupRecord.readTextAsync(file), null).describesContent(status);
  }

  public static async matchesAsync(file: string, status: BigIntStats): Promise<boolean> {
    return new BackupRecord(file, await BackupRecord.readTextAsync(file), null).matches(status);
  }

  public static areSame(status: BigIntStats, other: BigIntStats): boolean {
    return BackupRecord.describe(status) === BackupRecord.describe(other);
  }

  public static haveSameContent(status: BigIntStats, other: BigIntStats): boolean {
    return status.dev === other.dev && status.ino === other.ino && status.size === other.size && status.mtimeNs === other.mtimeNs;
  }

  public get isUnreadable(): boolean {
    return !Object.isNull(this.problem);
  }

  public get isMalformed(): boolean {
    return !Object.isNull(this.text) && !Resources.recordPattern.test(this.text);
  }

  public matches(status: BigIntStats): boolean {
    return this.text === BackupRecord.describe(status);
  }

  public describesContent(status: BigIntStats): boolean {
    if (Object.isNull(this.text) || this.isMalformed)
      return false;
    const [recorded, current] = [this.text, BackupRecord.describe(status)].map(t => t.slice(0, t.lastIndexOf(Resources.recordSeparator)));
    return recorded === current;
  }

  public tellProblem(diagnostics: Writable): void {
    if (!Object.isNull(this.problem))
      diagnostics.write(Resources.formatBackupRecordUnreadable(this.file, this.problem));
  }

  private static readTextAsync(file: string): Promise<string | null> {
    return FilePresence.unlessMissingAsync(readFile(`${file}${Resources.recordSuffix}`, Resources.utf8Encoding));
  }

  private static describe(status: BigIntStats): string {
    return [status.dev, status.ino, status.size, status.mtimeNs, status.ctimeNs].join(Resources.recordSeparator);
  }
}
