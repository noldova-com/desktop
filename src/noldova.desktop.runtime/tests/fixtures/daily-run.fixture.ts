/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdirSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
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
  private readonly names: Map<string, string> = new Map();

  public readonly directory: DataDirectory;
  public readonly output: TextOutputFixture = new TextOutputFixture();
  public readonly checker: QuickBackupCheckFixture = new QuickBackupCheckFixture();
  public readonly damaged: string[] = [];
  public repair: IDailyBackupRepair | null = QuickBackupCheckFixture.createRepair();
  public moment: Date = new Date(0);
  public isIdle: boolean = true;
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

  public locate(day: string): string {
    const found = this.listFiles().find(t => t.endsWith(`-${day}T080000Z.sqlite`));
    const name = found ?? this.names.get(day) ?? this.nameNext(day, true);
    this.names.set(day, name);
    return path.join(this.directory.backupsFolder, name);
  }

  public change(added: string, removed: readonly string[]): void {
    DailyRunFixture.changeFile(this.directory.locateModuleDatabase("notes"), added, removed);
  }

  public async writeAsync(day: string, names: string, isDamaged: boolean = false, isProtected: boolean = true): Promise<void> {
    if (!this.names.has(day))
      this.names.set(day, this.nameNext(day, isProtected));
    const file = this.locate(day);
    DailyRunFixture.changeFile(file, names, []);
    if (isDamaged)
      await CorruptDatabaseFixture.damageAsync(file);
    await rm(`${file}-record`, { force: true });
    await BackupRecord.writeAsync(file, this.output);
  }

  public async runAsync(day: string, entries: ModuleDailyBackup[] = []): Promise<DailyBackupStatus> {
    return this.useAsync(DailyRunFixture.momentOf(day), entry => {
      entries.push(entry);
      return entry.readStatusAsync();
    });
  }

  public withEntryAsync<T>(actionAsync: (entry: ModuleDailyBackup) => Promise<T>): Promise<T> {
    return this.useAsync(this.newestMoment, actionAsync);
  }

  public async useAsync<T>(moment: Date, actionAsync: (entry: ModuleDailyBackup, moveAsync: (moment: Date) => Promise<void>) => Promise<T>): Promise<T> {
    this.moment = moment;
    const daily = new DailyBackups(this.directory, this.output, (_owner, _file, problem) => this.damaged.push(problem), () => this.moment,
      () => this.isIdle);
    const checks = new BackupChecks(this.directory.backupsFolder, this.checker, this.output, () => undefined, () => Promise.resolve());
    const entry = daily.open("notes");
    if (!Object.isNull(this.repair))
      entry.repairWith(this.repair);
    entry.turn(true);
    this.onStarted(daily, entry, checks);
    daily.start(checks);
    try {
      await DailyRunFixture.settleAsync(checks);
      daily.judge();
      await DailyRunFixture.settleAsync(checks);
      return await actionAsync(entry, async next => {
        this.moment = next;
        daily.judge();
        await DailyRunFixture.settleAsync(checks);
      });
    }
    finally {
      await DailyRunFixture.settleAsync(checks);
      daily.end();
    }
  }

  public get newestMoment(): Date {
    return DailyRunFixture.momentOf(this.listDays().at(-1) ?? "20260901");
  }

  public listAsync(): Promise<string> {
    return Promise.resolve(this.listDays().sort().join());
  }

  public async protectAsync(file: string): Promise<void> {
    await writeFile(`${file}-restored`, "20261001T090000Z\n");
  }

  public listFiles(): readonly string[] {
    const names = readdirSync(this.directory.backupsFolder).filter(t => t.endsWith(".sqlite"));
    return names.sort((a, b) => DailyRunFixture.positionOf(a) - DailyRunFixture.positionOf(b));
  }

  private listDays(): string[] {
    return this.listFiles().map(t => t.slice(-"20261001T080000Z.sqlite".length).slice(0, 8));
  }

  private nameNext(day: string, isProtected: boolean): string {
    const position = Math.max(0, ...this.listFiles().map(t => DailyRunFixture.positionOf(t))) + 1;
    return `notes-daily-${position}-${isProtected ? String.empty : "unprotected-"}${day}T080000Z.sqlite`;
  }

  private static async settleAsync(checks: BackupChecks): Promise<void> {
    let settled: Promise<void> | null = null;
    while (settled !== checks.running) {
      settled = checks.running;
      await settled;
    }
  }

  private static momentOf(day: string): Date {
    return new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}T08:00:00Z`);
  }

  private static positionOf(name: string): number {
    return Number(/^notes-daily-(\d+)-/u.exec(name)?.[1] ?? 0);
  }

  private static changeFile(file: string, added: string, removed: readonly string[]): void {
    const database = new DatabaseSync(file);
    try {
      database.exec("PRAGMA synchronous = OFF; CREATE TABLE IF NOT EXISTS items (name TEXT)");
      for (const name of added.split(",").filter(t => t.length > 0))
        database.prepare("INSERT INTO items (name) VALUES (?)").run(name);
      for (const name of removed)
        database.prepare("DELETE FROM items WHERE name = ?").run(name);
    }
    finally {
      database.close();
    }
  }
}
