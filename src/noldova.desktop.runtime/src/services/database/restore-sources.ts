/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { OneStepFile } from "../files/one-step-file.js";
import { BackupFileName } from "./backup-file-name.js";

export class RestoreSources {
  private static readonly LINES_WITHOUT_DAYS: number = 2;

  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly texts: Map<string, string> = new Map();

  private constructor(folder: string, diagnostics: Writable) {
    this.folder = folder;
    this.diagnostics = diagnostics;
  }

  public static markAsync(backup: string, stamp: string): Promise<void> {
    return OneStepFile.replaceAsync(`${backup}${Resources.restoredSuffix}`, `${stamp}${Resources.lineSeparator}`);
  }

  public static async protectAsync(backup: string, stamp: string): Promise<void> {
    await RestoreSources.markAsync(backup, stamp);
    await lstat(backup);
  }

  public static async takeAsync(folder: string, diagnostics: Writable): Promise<RestoreSources> {
    const sources = new RestoreSources(folder, diagnostics);
    await sources.forEachAsync(null, async (file, text) => {
      sources.texts.set(file, text);
      await RestoreSources.writeAsync(file, RestoreSources.startOf(text));
    });
    return sources;
  }

  public countAsync(started: ReadonlySet<string>, failed: ReadonlySet<string>, moment: Date): Promise<void> {
    const today = Resources.formatTimestamp(moment).slice(0, Resources.backupDayLength);
    return this.forEachAsync(null, async (file, text, owner) => {
      if (failed.has(owner))
        return;
      const taken = this.texts.get(file) ?? text;
      const kept = RestoreSources.startOf(taken) === text ? taken : text;
      const isNew = started.has(owner) && RestoreSources.isLaterDay(kept, moment)
        && !kept.includes(`${Resources.lineSeparator}${today}${Resources.lineSeparator}`);
      const counted = isNew ? `${kept}${today}${Resources.lineSeparator}` : kept;
      if (counted.split(Resources.lineSeparator).length - RestoreSources.LINES_WITHOUT_DAYS < Resources.backupGoodDays)
        await RestoreSources.writeAsync(file, counted);
      else
        await rm(`${file}${Resources.restoredSuffix}`, { force: true });
    });
  }

  public forgetAsync(owners: ReadonlySet<string>): Promise<void> {
    return this.forEachAsync(owners, (file, text) => RestoreSources.writeAsync(file, RestoreSources.startOf(text)));
  }

  private async forEachAsync(owners: ReadonlySet<string> | null, action: (file: string, text: string, owner: string) => Promise<void>): Promise<void> {
    try {
      for (const name of await FilePresence.unlessMissingAsync(readdir(this.folder)) ?? []) {
        const match = Resources.restoreSourcePattern.exec(name);
        const owner = String(match?.[2]);
        if (Object.isNull(match) || owners?.has(owner) === false)
          continue;
        const text = await readFile(path.join(this.folder, name), Resources.utf8Encoding);
        const known = Resources.restoredDaysPattern.test(text) ? text : `${String(match[3])}${Resources.lineSeparator}`;
        await action(path.join(this.folder, String(match[1])), known, owner);
      }
    }
    catch (error) {
      this.diagnostics.write(Resources.formatBackupDaysNotCounted(this.folder, String(error)));
    }
  }

  private static isLaterDay(text: string, moment: Date): boolean {
    const ended = BackupFileName.parseStamp(RestoreSources.startOf(text).trimEnd());
    return moment.getTime() - ended.getTime() >= Resources.dailyBackupPeriod;
  }

  private static startOf(text: string): string {
    return text.slice(0, text.indexOf(Resources.lineSeparator) + Resources.lineSeparator.length);
  }

  private static writeAsync(file: string, text: string): Promise<void> {
    return writeFile(`${file}${Resources.restoredSuffix}`, text, { mode: Resources.privateFileMode });
  }
}
