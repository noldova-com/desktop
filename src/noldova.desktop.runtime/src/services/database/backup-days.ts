/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupRetention } from "./backup-retention.js";
import { RestoreSources } from "./restore-sources.js";
import { UncheckedBackup } from "./unchecked-backup.js";

export class BackupDays {
  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly lists: ReadonlyMap<string, readonly string[]>;
  private readonly sources: RestoreSources;

  private constructor(folder: string, diagnostics: Writable, lists: ReadonlyMap<string, readonly string[]>, sources: RestoreSources) {
    this.folder = folder;
    this.diagnostics = diagnostics;
    this.lists = lists;
    this.sources = sources;
  }

  public static async takeAsync(folder: string, diagnostics: Writable): Promise<BackupDays> {
    const lists = new Map<string, readonly string[]>();
    const days = new BackupDays(folder, diagnostics, lists, await RestoreSources.takeAsync(folder, diagnostics));
    for (const backup of UncheckedBackup.list(await days.readNamesAsync(), Resources.daysSuffix))
      await days.tryAsync(backup, async file => {
        const text = await readFile(file, Resources.utf8Encoding);
        await rm(file, { force: true });
        lists.set(backup.name, BackupDays.parse(text));
      });
    return days;
  }

  public async countAsync(started: ReadonlySet<string>, failed: ReadonlySet<string>, moment: Date): Promise<readonly UncheckedBackup[]> {
    await this.sources.countAsync(started, failed, moment);
    const complete: UncheckedBackup[] = [];
    const names = await this.readNamesAsync();
    const today = BackupDays.dayOf(Resources.formatTimestamp(moment));
    const unchecked = BackupDays.listOwners(names, [Resources.uncheckedSuffix]);
    const damaged = BackupDays.listOwners(names, [Resources.unreportedSuffix, Resources.damagedSuffix]);
    for (const name of names) {
      const backup = UncheckedBackup.parse(name);
      if (!Object.isNull(backup) && !failed.has(backup.owner) && !damaged.has(backup.owner))
        await this.tryAsync(backup, async file => {
          const isCounted = started.has(backup.owner) && !unchecked.has(backup.owner);
          const count = await this.keepAsync(backup, file, isCounted ? today : null);
          if (isCounted && count >= Resources.backupGoodDays && !Object.isNull(await BackupRetention.findOwnAsync(this.locate(backup))))
            complete.push(backup);
        });
    }
    return complete;
  }

  public async removeAsync(backup: UncheckedBackup,
    isAwaitedAsync: (owner: string, name: string) => Promise<boolean> = () => Promise.resolve(false)): Promise<void> {
    await this.tryAsync(backup, async file => {
      const days = BackupDays.parse(await FilePresence.unlessMissingAsync(readFile(file, Resources.utf8Encoding)) ?? String.empty);
      if (days.length >= Resources.backupGoodDays && !await isAwaitedAsync(backup.owner, backup.name))
        await BackupRetention.removeUnneededAsync(this.locate(backup), days.length, this.diagnostics);
    });
  }

  public async forgetAsync(owners: ReadonlySet<string>): Promise<void> {
    await this.sources.forgetAsync(owners);
    for (const backup of UncheckedBackup.list(await this.readNamesAsync(), Resources.daysSuffix))
      if (owners.has(backup.owner))
        await this.tryAsync(backup, t => rm(t, { force: true }));
  }

  private async keepAsync(backup: UncheckedBackup, file: string, today: string | null): Promise<number> {
    const listed = this.lists.get(backup.name) ?? [];
    const days = Object.isNull(today) || today === BackupDays.dayOf(backup.stamp) || listed.includes(today) ? listed : [...listed, today];
    if (days.length === 0)
      return 0;
    await rm(file, { force: true });
    await writeFile(file, days.map(t => `${t}${Resources.lineSeparator}`).join(String.empty), { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    return days.length;
  }

  private locate(backup: UncheckedBackup): string {
    return path.join(this.folder, backup.name);
  }

  private async readNamesAsync(): Promise<readonly string[]> {
    try {
      return await FilePresence.unlessMissingAsync(readdir(this.folder)) ?? [];
    }
    catch (error) {
      this.diagnostics.write(Resources.formatBackupDaysNotCounted(this.folder, String(error)));
      return [];
    }
  }

  private async tryAsync(backup: UncheckedBackup, action: (file: string) => Promise<void>): Promise<void> {
    const file = path.join(this.folder, `${backup.name}${Resources.daysSuffix}`);
    try {
      await action(file);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatBackupDaysNotCounted(file, String(error)));
    }
  }

  private static listOwners(names: readonly string[], suffixes: readonly string[]): ReadonlySet<string> {
    return new Set(suffixes.flatMap(t => UncheckedBackup.list(names, t)).map(t => t.owner));
  }

  private static parse(text: string): readonly string[] {
    return Resources.backupDaysPattern.test(text) ? [...new Set(text.trimEnd().split(Resources.lineSeparator))] : [];
  }

  private static dayOf(stamp: string): string {
    return stamp.slice(0, Resources.backupDayLength);
  }
}
