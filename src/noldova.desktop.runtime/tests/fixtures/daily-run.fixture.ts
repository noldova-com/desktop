/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { type DailyBackupStatus, DataDirectory, type IDailyBackupRepair } from "@noldova/desktop.runtime";

import { BackupChecks } from "../../src/services/database/backup-checks.js";
import { BackupRecord } from "../../src/services/database/backup-record.js";
import { DailyBackups } from "../../src/services/database/daily-backups.js";
import type { ModuleDailyBackup } from "../../src/services/database/module-daily-backup.js";
import { CorruptDatabaseFixture } from "./corrupt-database.fixture.js";
import { QuickBackupCheckFixture } from "./quick-backup-check.fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class DailyRunFixture {
  public readonly directory: DataDirectory;
  public readonly output: TextOutputFixture = new TextOutputFixture();
  public readonly checker: QuickBackupCheckFixture = new QuickBackupCheckFixture();
  public readonly damaged: string[] = [];
  public repair: IDailyBackupRepair | null = QuickBackupCheckFixture.createRepair();
  public onStarted: (daily: DailyBackups, entry: ModuleDailyBackup, checks: BackupChecks) => void = () => {};

  private constructor(directory: DataDirectory) {
    this.directory = directory;
  }

  public static async createAsync(root: string, names: string): Promise<DailyRunFixture> {
    const fixture = new DailyRunFixture(new DataDirectory(root));
    await mkdir(fixture.directory.locateModuleFolder("notes"), { recursive: true });
    await mkdir(fixture.directory.backupsFolder, { recursive: true });
    fixture.change(names, []);
    return fixture;
  }

  public static open(root: string): DailyRunFixture {
    return new DailyRunFixture(new DataDirectory(root));
  }

  public static nameOf(day: string): string {
    return `notes-daily-${day}T080000Z.sqlite`;
  }

  public locate(day: string): string {
    return path.join(this.directory.backupsFolder, DailyRunFixture.nameOf(day));
  }

  public change(added: string, removed: readonly string[]): void {
    DailyRunFixture.changeFile(this.directory.locateModuleDatabase("notes"), added, removed);
  }

  public async writeAsync(day: string, names: string, isDamaged: boolean = false): Promise<void> {
    const file = this.locate(day);
    DailyRunFixture.changeFile(file, names, []);
    if (isDamaged)
      await CorruptDatabaseFixture.damageAsync(file);
    await rm(`${file}-record`, { force: true });
    await BackupRecord.writeAsync(file, this.output);
  }

  public async runAsync(day: string, entries: ModuleDailyBackup[] = []): Promise<DailyBackupStatus> {
    const moment = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}T08:00:00Z`;
    const daily = new DailyBackups(this.directory, this.output, (_owner, _file, problem) => this.damaged.push(problem), () => new Date(moment));
    const checks = new BackupChecks(this.directory.backupsFolder, this.checker, this.output, () => undefined, () => Promise.resolve());
    const entry = daily.open("notes");
    entries.push(entry);
    if (!Object.isNull(this.repair))
      entry.repairWith(this.repair);
    entry.turn(true);
    this.onStarted(daily, entry, checks);
    daily.start(checks);
    await checks.running;
    const status = await entry.readStatusAsync();
    daily.end();
    return status;
  }

  public async withEntryAsync<T>(actionAsync: (entry: ModuleDailyBackup) => Promise<T>): Promise<T> {
    const daily = new DailyBackups(this.directory, this.output, (_owner, _file, problem) => this.damaged.push(problem));
    daily.start(new BackupChecks(this.directory.backupsFolder, this.checker, this.output, () => undefined, () => Promise.resolve()));
    try {
      return await actionAsync(daily.open("notes"));
    }
    finally {
      daily.end();
    }
  }

  public async listAsync(): Promise<string> {
    return (await readdir(this.directory.backupsFolder)).filter(t => t.endsWith(".sqlite")).map(t => t.slice(12, 20)).sort().join();
  }

  public async protectAsync(day: string): Promise<void> {
    await writeFile(`${this.locate(day)}-restored`, "20261001T090000Z\n");
  }

  private static changeFile(file: string, added: string, removed: readonly string[]): void {
    const database = new DatabaseSync(file);
    try {
      database.exec("PRAGMA synchronous = OFF; CREATE TABLE IF NOT EXISTS items (name TEXT)");
      for (const name of added.split(",").filter(t => t.length > 0))
        database.prepare("INSERT INTO items VALUES (?)").run(name);
      for (const name of removed)
        database.prepare("DELETE FROM items WHERE name = ?").run(name);
    }
    finally {
      database.close();
    }
  }
}
