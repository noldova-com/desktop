/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, truncate, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { type DailyBackupStatus, DataDirectory, type IDailyBackupRepair, ProcessRequest } from "@noldova/desktop.runtime";

import { BackupChecks } from "../../../src/services/database/backup-checks.js";
import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupHold } from "../../../src/services/database/backup-hold.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { DailyBackups } from "../../../src/services/database/daily-backups.js";
import type { ModuleDailyBackup } from "../../../src/services/database/module-daily-backup.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { FilePresence } from "../../../src/services/files/file-presence.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { BackupCheckStarterFixture } from "../../fixtures/backup-check-starter.fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { FolderSpaceFixture } from "../../fixtures/folder-space.fixture.js";
import { HeldBackupCheckFixture } from "../../fixtures/held-backup-check.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class DailyBackupsTests {
  private static readonly HOUR: number = 3_600_000;
  private static readonly MANY: number = 1e15;
  private static readonly OLDER: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly OLDEST: string = "notes-daily-20260928T080000Z.sqlite";
  private static readonly HELD: readonly string[] = [
    DailyBackupsTests.OLDEST, "notes-daily-20260929T080000Z.sqlite", "notes-daily-20260930T080000Z.sqlite"
  ];
  private static readonly NEWER: string = "notes-daily-20261002T080000Z.sqlite";
  private static readonly COPY: string = "notes-before-migration-3-20261001T120000Z.sqlite";
  private static readonly NOW: string = "2026-10-02T08:00:00Z";
  private static readonly COMPARISON: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const [copy, older] = process.argv.slice(1).map(t => new DatabaseSync(t, { readOnly: true })",
    "  .prepare('SELECT DISTINCT name FROM items ORDER BY name').all().map(u => u.name));",
    "process.stdout.write(older.filter(t => !copy.includes(t)).join());"
  ].join("\n");

  @TestMethod
  public async copiesTheDatabaseAsItWasWhenTheCopyBeganWhileTheAppWritesAndThenLetsTheOlderOneGo(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    using app = new DatabaseSync(directory.locateModuleDatabase("notes"));
    app.exec("PRAGMA journal_mode = WAL");
    let steps = 0;
    using _space = new FolderSpaceFixture(() => {
      steps++;
      app.exec("INSERT INTO items VALUES ('during', NULL)");
      return DailyBackupsTests.MANY;
    });
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    let changes = 0;
    entry.onChanged(() => changes++);

    entry.turn(true);
    entry.turn(true);
    daily.start(checks);
    await checks.running;
    daily.end();

    const file = path.join(directory.backupsFolder, DailyBackupsTests.NEWER);
    Assert.areEqual(String.empty, settings.diagnostics.text);
    Assert.areEqual([".backup-guard", DailyBackupsTests.NEWER, `${DailyBackupsTests.NEWER}-record`].join(), (await readdir(directory.backupsFolder)).sort().join());
    Assert.isTrue(steps > 2);
    Assert.areEqual("before:3000,during:1", DailyBackupsTests.countItems(file));
    Assert.areEqual(1, changes);
    const status = await entry.readStatusAsync();
    Assert.areEqual([file, "2026-10-02T08:00:00.000Z", null].join(), [status.file, status.madeAt, status.problem].join());
    Assert.isTrue(Number(status.size) > 12_000_000);
  }

  @TestMethod
  @TestData("before the copy", 0)
  @TestData("during the copy", 1)
  public async keepsTheOlderBackupAndSaysWhyWhenTheDriveIsFullAndTriesAgainAfterAnHour(name: string, freeSteps: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    let steps = 0;
    let isFull = true;
    using _space = new FolderSpaceFixture(() => isFull && steps++ >= freeSteps ? 1 : DailyBackupsTests.MANY);
    let now = new Date(DailyBackupsTests.NOW);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => now);
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    const status = await entry.readStatusAsync();
    const kept = await DailyBackupsTests.listAsync(directory);
    const tried = steps;
    daily.end();
    entry.turn(false);
    const [soon, later] = [new Date(now.getTime() + DailyBackupsTests.HOUR - 1), new Date(now.getTime() + DailyBackupsTests.HOUR)];
    entry.turn(true);
    entry.settle(now, status.problem);
    isFull = false;
    const isDue = [await entry.isDueAsync(soon), await entry.isDueAsync(later)];
    now = later;
    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual(DailyBackupsTests.OLDER, kept, name);
    Assert.areEqual(freeSteps + 1, tried);
    Assert.areEqual(path.join(directory.backupsFolder, DailyBackupsTests.OLDER), status.file);
    Assert.isTrue(status.problem?.includes(directory.backupsFolder) ?? false, String(status.problem));
    Assert.isTrue(settings.diagnostics.text.startsWith("The runtime made no daily backup of "), settings.diagnostics.text);
    Assert.areEqual("false,true", isDue.join());
    Assert.areEqual("notes-daily-20261002T090000Z.sqlite", await DailyBackupsTests.listAsync(directory));
  }

  @TestMethod
  @TestData("turned off")
  @TestData("the app quits")
  public async stopsInTheMiddleOfTheCopyAndLeavesNothingBehind(how: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    let steps = 0;
    using _space = new FolderSpaceFixture(() => {
      if (++steps === 2)
        DailyBackupsTests.stop(how, daily, entry, checks);
      return DailyBackupsTests.MANY;
    });
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual(`.backup-guard,${DailyBackupsTests.OLDER},${DailyBackupsTests.OLDER}-record`, (await readdir(directory.backupsFolder)).sort().join());
    Assert.areEqual(String.empty, settings.diagnostics.text);
    Assert.isNull((await entry.readStatusAsync()).problem);
  }

  @TestMethod
  @TestData("turned off")
  @TestData("the app quits")
  public async endsARunningCheckAtOnceAndMakesTheBackupAtTheNextStart(how: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const now = (): Date => new Date(DailyBackupsTests.NOW);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, now);
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);
    let left: string;
    {
      using held = new HeldBackupCheckFixture();
      daily.start(checks);
      await held.started;
      DailyBackupsTests.stop(how, daily, entry, checks);
      await checks.running;
      left = (await readdir(directory.backupsFolder)).sort().join();
    }
    daily.end();
    const next = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, now);
    const nextChecks = DailyBackupsTests.createChecks(directory, settings);
    next.start(nextChecks);
    next.open("notes").turn(true);
    await nextChecks.running;
    next.end();

    Assert.areEqual(`.backup-guard,${DailyBackupsTests.OLDER},${DailyBackupsTests.OLDER}-record`, left);
    Assert.isFalse(settings.diagnostics.text.includes("backup"), settings.diagnostics.text);
    Assert.areEqual(DailyBackupsTests.NEWER, await DailyBackupsTests.listAsync(directory));
  }

  @TestMethod
  public async stopsWaitingForALockedDatabaseOnceItIsTurnedOffAndCopiesItWhenItIsOnAgain(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    using app = new DatabaseSync(directory.locateModuleDatabase("notes"));
    app.exec("BEGIN EXCLUSIVE");
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);
    let left: string;
    {
      using _space = new FolderSpaceFixture(() => {
        entry.turn(false);
        return DailyBackupsTests.MANY;
      });
      daily.start(checks);
      await checks.running;
      left = await DailyBackupsTests.listAsync(directory);
    }
    app.exec("COMMIT");
    entry.turn(true);
    await checks.running;
    daily.end();

    Assert.areEqual(DailyBackupsTests.OLDER, left);
    Assert.areEqual(DailyBackupsTests.NEWER, await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  @TestData("found by the check")
  @TestData("met by the copy")
  public async tellsOfADamagedDatabaseOnceAndKeepsTheOlderBackup(how: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const file = directory.locateModuleDatabase("notes");
    await (how === "found by the check" ? CorruptDatabaseFixture.damageAsync(file) : CorruptDatabaseFixture.breakHeaderAsync(file));
    const damaged: string[] = [];
    let now = new Date(DailyBackupsTests.NOW);
    const daily = new DailyBackups(directory, settings.diagnostics, (t, u) => damaged.push(`${t} ${u}`), () => now);
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    now = new Date(now.getTime() + 48 * DailyBackupsTests.HOUR);
    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual(`notes ${file}`, damaged.join());
    Assert.areEqual("The database is damaged.", (await entry.readStatusAsync()).problem);
    Assert.areEqual(`.backup-guard,${DailyBackupsTests.OLDER},${DailyBackupsTests.OLDER}-record`, (await readdir(directory.backupsFolder)).sort().join());
  }

  @TestMethod
  @TestData("2026-10-01T07:59:59Z", "20261001T080000Z")
  @TestData("2026-10-02T07:59:59Z", "20261001T080000Z")
  @TestData("2026-10-02T08:00:00Z", "20261002T080000Z")
  @TestData("2027-10-01T08:00:00Z", "20271001T080000Z")
  @TestData("2026-09-20T08:00:00Z", "20260920T080000Z")
  public async makesOneBackupADayWhateverTheClockDid(moment: string, stamps: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(moment));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    daily.open("notes").turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();
    daily.open("notes").turn(true);
    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual(stamps.split(",").map(t => `notes-daily-${t}.sqlite`).join(), await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async looksAgainEveryFifteenMinutesAndNeverWhileAModuleLeavesItOff(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    let now = new Date("2026-10-02T07:50:00Z");
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => now);
    const checks = DailyBackupsTests.createChecks(directory, settings);
    daily.open("notes").turn(true);
    daily.open("tasks");
    const found: string[] = [];
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      daily.start(checks);
      await checks.running;
      found.push(await DailyBackupsTests.listAsync(directory));
      now = new Date("2026-10-02T08:00:00Z");
      mock.timers.tick(15 * 60_000);
      await checks.running;
      found.push(await DailyBackupsTests.listAsync(directory));
    }
    finally {
      daily.end();
      mock.timers.reset();
    }

    Assert.areEqual([DailyBackupsTests.OLDER, DailyBackupsTests.NEWER].join(), found.join());
  }

  @TestMethod
  @TestData("its record can't be written", "could not be recorded")
  @TestData("its check doesn't start", "Fixture did not start")
  @TestData("its check ends without a result", "ended without a result: Fixture ended")
  public async makesNoBackupWhenItCannotFinishOne(why: string, said: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const isChecked = why === "its record can't be written";
    const checks = new BackupChecks(directory.backupsFolder, new BackupCheckStarterFixture((moduleId, request) => {
      if (why === "its check doesn't start")
        return Promise.reject(new TypeError("Fixture did not start"));
      return settings.processes.startAsync(moduleId, isChecked ? request : new ProcessRequest(request.program,
        ["-e", "console.error('Fixture ended'); process.exitCode = 1;"], request.workingFolder, request.environment, request.inherit, request.signal));
    }), settings.diagnostics, () => undefined, () => Promise.resolve());
    const entry = daily.open("notes");
    entry.turn(true);
    const recording = isChecked ? mock.method(BackupRecord, "writeAsync", () => Promise.resolve()) : null;
    try {
      daily.start(checks);
      await checks.running;
    }
    finally {
      recording?.mock.restore();
      daily.end();
    }

    Assert.areEqual("The backup couldn't be made.", (await entry.readStatusAsync()).problem);
    Assert.areEqual(`.backup-guard,${DailyBackupsTests.OLDER},${DailyBackupsTests.OLDER}-record`, (await readdir(directory.backupsFolder)).sort().join());
    Assert.isTrue(settings.diagnostics.text.includes(said), settings.diagnostics.text);
  }

  @TestMethod
  public async takesATurnForEachRemovalButNotForTheCopyAndItsCheck(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await writeFile(path.join(directory.backupsFolder, "notes-daily-20261001T200000Z.sqlite"), "unfinished");
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const seen: string[] = [];
    const checks = new BackupChecks(directory.backupsFolder, new BackupCheckStarterFixture((moduleId, request) => {
      seen.push("check");
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, () => undefined, () => Promise.resolve(), async action => {
      seen.push(`turn ${await DailyBackupsTests.listAsync(directory)}`);
      await action();
      seen.push(`done ${await DailyBackupsTests.listAsync(directory)}`);
    });
    daily.open("notes").turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    const [older, newer] = [DailyBackupsTests.OLDER, DailyBackupsTests.NEWER];
    const expected = [`turn ${older},notes-daily-20261001T200000Z.sqlite`, `done ${older}`, "check", `turn ${older},${newer}`, `done ${newer}`];
    Assert.areEqual(expected.join("|"), seen.join("|"));
  }

  @TestMethod
  @TestData("changed after its check", "changed after its check")
  @TestData("cut short after its check", "changed after its check")
  @TestData("its flush fails", "Fixture could not flush")
  @TestData("the flush of its record fails", "Fixture could not flush")
  public async keepsTheOlderBackupWhenTheCheckedCopyIsNotSafelyInItsPlace(what: string, reason: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const temporary = path.join(directory.backupsFolder, `${DailyBackupsTests.NEWER}.tmp`);
    const checkAsync = checks.checkCopyAsync.bind(checks);
    checks.checkCopyAsync = async (file, signal) => {
      const problem = await checkAsync(file, signal);
      if (what === "cut short after its check")
        await truncate(temporary, 4096);
      else if (what === "changed after its check")
        await writeFile(temporary, "X", { flag: "r+" });
      return problem;
    };
    const flushAsync = FileFlush.flushAsync.bind(FileFlush);
    const flushing = mock.method(FileFlush, "flushAsync", (file: string) =>
      (what === "its flush fails" && file === temporary) || (what === "the flush of its record fails" && file.includes("-record."))
        ? Promise.reject(new TypeError("Fixture could not flush")) : flushAsync(file));
    const entry = daily.open("notes");
    entry.turn(true);

    try {
      daily.start(checks);
      await checks.running;
    }
    finally {
      flushing.mock.restore();
      daily.end();
    }

    Assert.areEqual("The backup couldn't be made.", (await entry.readStatusAsync()).problem);
    Assert.isTrue(settings.diagnostics.text.includes(reason), settings.diagnostics.text);
    Assert.areEqual(`.backup-guard,${DailyBackupsTests.OLDER},${DailyBackupsTests.OLDER}-record`, (await readdir(directory.backupsFolder)).sort().join());
  }

  @TestMethod
  public async removesABackupAnEndedAppLeftUnfinishedBeforeItLooksForRoom(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const left = path.join(directory.backupsFolder, "notes-daily-20261001T200000Z.sqlite");
    const other = path.join(directory.backupsFolder, "tasks-daily-20261001T200000Z.sqlite");
    await mkdir(path.join(directory.backupsFolder, "notes-daily-20261001T210000Z.sqlite"));
    await writeFile(left, "unfinished");
    await writeFile(other, "another module's");
    using _space = new FolderSpaceFixture(() => existsSync(left) ? 1 : DailyBackupsTests.MANY);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    daily.open("notes").turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    const names = ["notes-daily-20261001T210000Z.sqlite", DailyBackupsTests.NEWER, path.basename(other)];
    Assert.areEqual(names.join(), await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  @TestData("whose record is gone though a restore used it", null, true)
  @TestData("whose record is cut off though a restore used it", "1 2 3", true)
  @TestData("whose record is cut off", "1 2 3", false)
  public async neverRemovesABackup(name: string, record: string | null, isRestored: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const kept = path.join(directory.backupsFolder, "notes-daily-20261001T200000Z.sqlite");
    await writeFile(kept, "the source");
    if (!Object.isNull(record))
      await writeFile(`${kept}-record`, record);
    if (isRestored)
      await writeFile(`${kept}-restored`, "20261001T210000Z\n");
    let room = 1;
    using _space = new FolderSpaceFixture(() => room);
    const lists: string[] = [];
    for (const next of [DailyBackupsTests.MANY, 0]) {
      const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
      const checks = DailyBackupsTests.createChecks(directory, settings);
      daily.open("notes").turn(true);
      daily.start(checks);
      await checks.running;
      daily.end();
      lists.push(await DailyBackupsTests.listAsync(directory));
      room = next;
    }

    Assert.areEqual([DailyBackupsTests.OLDER, path.basename(kept)].join(), String(lists[0]), name);
    Assert.areEqual([path.basename(kept), DailyBackupsTests.NEWER].join(), String(lists[1]), name);
    Assert.areEqual("the source", await readFile(kept, "utf8"));
  }

  @TestMethod
  public async leavesAnUnfinishedBackupWhileAnotherProcessUsesTheFolder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const left = path.join(directory.backupsFolder, "notes-daily-20261001T200000Z.sqlite");
    await writeFile(left, "unfinished");

    const guard = await BackupGuard.holdAsync(directory.backupsFolder);
    try {
      await BackupRetention.removeUnfinishedAsync(directory.backupsFolder, "notes-daily-", settings.diagnostics);
    }
    finally {
      guard.release();
    }

    Assert.isTrue(existsSync(left));
    Assert.isTrue(settings.diagnostics.text.includes(directory.backupsFolder), settings.diagnostics.text);
  }

  @TestMethod
  public async tellsEachListenerUntilItStopsListeningAndWritesDownOneThatFails(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const entry = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage).open("notes");
    const heard: string[] = [];
    entry.onChanged(() => {
      throw new TypeError("Fixture failed");
    });
    const stop = entry.onChanged(() => heard.push("stopped"));
    entry.onChanged(() => heard.push("kept"));

    entry.settle(new Date(), null);
    stop();
    entry.settle(new Date(), null);

    Assert.areEqual("stopped,kept,kept", heard.join());
    Assert.areEqual(2, settings.diagnostics.text.split("\n").filter(t => t.includes("The module notes failed to hear of its daily backup: ")).length);
    Assert.areEqual(JSON.stringify([null, null, null, null, []]), JSON.stringify(Object.values(await entry.readStatusAsync())));
  }

  @TestMethod
  public async letsTheCopyMadeBeforeAMigrationGoOnlyAfterABackupMadeLaterWhateverTheClockDid(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const ahead = path.join(directory.backupsFolder, "notes-daily-20261101T080000Z.sqlite");
    await writeFile(ahead, "checked");
    await BackupRecord.writeAsync(ahead, settings.diagnostics);
    await writeFile(path.join(directory.backupsFolder, DailyBackupsTests.COPY), "before the migration");
    let isFull = true;
    using _space = new FolderSpaceFixture(() => isFull ? 1 : DailyBackupsTests.MANY);
    const isAwaited: boolean[] = [];
    for (const moment of [DailyBackupsTests.NOW, "2026-11-20T08:00:00Z", "2026-11-20T08:00:00Z"]) {
      const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(moment));
      const checks = DailyBackupsTests.createChecks(directory, settings);
      isAwaited.push(await daily.isAwaitedAsync("notes", DailyBackupsTests.COPY));
      daily.open("notes").turn(true);
      daily.start(checks);
      await checks.running;
      isAwaited.push(await daily.isAwaitedAsync("notes", DailyBackupsTests.COPY));
      daily.end();
      isFull = moment === DailyBackupsTests.NOW;
      isAwaited.push(await daily.isAwaitedAsync("notes", DailyBackupsTests.COPY));
    }
    const made = await DailyBackupsTests.listAsync(directory);
    await truncate(path.join(directory.backupsFolder, "notes-daily-20261120T080000Z.sqlite"), 0);
    const changed = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage);
    changed.open("notes").turn(true);

    Assert.areEqual("false,true,true,false,true,true,false,false,true", isAwaited.join());
    Assert.areEqual(`${DailyBackupsTests.COPY},notes-daily-20261120T080000Z.sqlite`, made);
    Assert.isTrue(await changed.isAwaitedAsync("notes", DailyBackupsTests.COPY));
  }

  @TestMethod
  public async makesTheBackupAlsoWhenItCannotNoteWhichCopyItCameAfter(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const copy = path.join(directory.backupsFolder, DailyBackupsTests.COPY);
    await writeFile(copy, "before the migration");
    await mkdir(`${copy}-covered`);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.isNull((await entry.readStatusAsync()).problem);
    Assert.areEqual(`${DailyBackupsTests.COPY},${DailyBackupsTests.NEWER}`, await DailyBackupsTests.listAsync(directory));
    Assert.isTrue(settings.diagnostics.text.startsWith(`The runtime could not note that a daily backup came after ${copy}, so it stays longer: `),
      settings.diagnostics.text);
  }

  @TestMethod
  @TestData("nothing is missing", "before", "", "", 0)
  @TestData("the module brought it back", "before,lost", "lost", "", 0)
  @TestData("the module only says so", "before,lost", "lost,lost", "notes-daily-20261001T080000Z.sqlite,", 1)
  public async letsTheOlderBackupGoOnceALaterOneHasEverythingItHas(name: string, held: string, missing: string, older: string, count: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, held);
    const asked: string[] = [];
    const repair = DailyBackupsTests.createRepair((_backup, found) => {
      asked.push(found);
      if (name === "the module brought it back")
        DailyBackupsTests.bringBack(directory, found);
      return Promise.resolve(true);
    });

    const first = await DailyBackupsTests.runDayAsync(directory, settings, DailyBackupsTests.NOW, repair);
    const early = await DailyBackupsTests.listAsync(directory);
    const second = await DailyBackupsTests.runDayAsync(directory, settings, "2026-10-03T08:00:00Z", repair);

    Assert.areEqual(missing, asked.join(), name);
    Assert.areEqual(missing.length === 0 ? DailyBackupsTests.NEWER : [DailyBackupsTests.OLDER, DailyBackupsTests.NEWER].join(), early, name);
    Assert.areEqual(`${older}notes-daily-20261003T080000Z.sqlite`, await DailyBackupsTests.listAsync(directory), name);
    Assert.isNull(first.problem);
    Assert.areEqual(0, first.held.length);
    Assert.areEqual(count, second.held.length);
  }

  @TestMethod
  public async keepsTheOlderBackupAfterSevenTriesTooAndTellsOfItsLossOnceAlsoAfterARestart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    let now = new Date(DailyBackupsTests.NOW);
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const kept: string[] = [];
    const problems: (string | null)[] = [];
    let asked = 0;

    for (let day = 0; day < 9; day++) {
      const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => now);
      const entry = daily.open("notes");
      if (day > 0)
        problems.push((await entry.readStatusAsync()).problem);
      entry.repairWith(DailyBackupsTests.createRepair(() => {
        asked++;
        return Promise.resolve(false);
      }));
      entry.turn(true);
      daily.start(checks);
      await checks.running;
      await BackupRetention.trimAsync(directory.backupsFolder, [], now, settings.diagnostics, new Set(["notes"]));
      kept.push(String((await DailyBackupsTests.listAsync(directory)).split(",").length));
      problems.push((await entry.readStatusAsync()).problem);
      daily.end();
      now = new Date(now.getTime() + 24 * DailyBackupsTests.HOUR);
    }

    Assert.areEqual("2,2,2,2,2,2,2,2,2", kept.join());
    Assert.areEqual(7, asked);
    Assert.areEqual("Some saved data is missing, so an older backup that has it is kept.", [...new Set(problems)].join());
    Assert.areEqual(`${DailyBackupsTests.OLDER},notes-daily-20261010T080000Z.sqlite`, await DailyBackupsTests.listAsync(directory));
    const older = path.join(directory.backupsFolder, DailyBackupsTests.OLDER);
    Assert.areEqual(`The older daily backup ${older} stays, because it has data the database lacks.\n`
      + `The module stops bringing back data from the older daily backup ${older} after 7 tries, and the backup stays.\n`, settings.diagnostics.text);
  }

  @TestMethod
  @TestData("the script fails", "the module's comparison with the new one failed.", "The last backup couldn't be compared with an older one, so both are kept.")
  @TestData("the module fails", "what the database lacks.", "Some saved data is missing, so an older backup that has it is kept.")
  public async tellsAFailedComparisonFromAKnownLossAndWritesNoneOfItsValuesDown(how: string, logged: string, problem: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,private-value");
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair((_backup, missing) => Promise.reject(new TypeError(`Fixture failed on ${missing}`)),
      how === "the script fails" ? "console.error('private-value'); process.exit(3)" : DailyBackupsTests.COMPARISON));
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();
    const status = await entry.readStatusAsync();
    const mark = await readFile(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-held`), "utf8");

    Assert.areEqual([DailyBackupsTests.OLDER, DailyBackupsTests.NEWER].join(), await DailyBackupsTests.listAsync(directory));
    Assert.isTrue(settings.diagnostics.text.includes(logged), settings.diagnostics.text);
    Assert.isFalse(`${settings.diagnostics.text}${mark}`.includes("private-value"), settings.diagnostics.text);
    Assert.areEqual(problem, status.problem);
    Assert.areEqual("2026-10-01T08:00:00.000Z", status.held.map(t => t.madeAt).join());
  }

  @TestMethod
  @TestData("while it compares", "turned off")
  @TestData("while the module repairs and then says it worked", "the app quits")
  @TestData("while the module repairs and then says it didn't", "the app quits")
  @TestData("while the module repairs and then fails", "turned off")
  public async stopsARepairAtOnceAndGoesOnWithItAtTheNextBackup(when: string, how: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    const sixTries = DailyBackupsTests.describeTries("lost", 6);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, sixTries);
    let now = new Date(DailyBackupsTests.NOW);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => now);
    let starts = 0;
    const checks = new BackupChecks(directory.backupsFolder, new BackupCheckStarterFixture((moduleId, request) => {
      if (++starts === 2 && when === "while it compares")
        DailyBackupsTests.stop(how, daily, entry, checks);
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, () => undefined, () => Promise.resolve());
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => {
      DailyBackupsTests.stop(how, daily, entry, checks);
      return when.endsWith("fails") ? Promise.reject(new TypeError("Fixture failed")) : Promise.resolve(when.endsWith("worked"));
    }));
    entry.turn(true);
    let changes = 0;
    entry.onChanged(() => changes++);

    daily.start(checks);
    await checks.running;
    const left = await DailyBackupsTests.listAsync(directory);
    const mark = await readFile(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-held`), "utf8");
    daily.end();
    now = new Date(now.getTime() + 24 * DailyBackupsTests.HOUR);
    const nextChecks = DailyBackupsTests.createChecks(directory, settings);
    const next = daily.open("notes");
    next.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(true)));
    next.turn(true);
    daily.start(nextChecks);
    await nextChecks.running;
    daily.end();

    Assert.areEqual([DailyBackupsTests.OLDER, DailyBackupsTests.NEWER].join(), left, when);
    Assert.areEqual(sixTries, mark, when);
    Assert.areEqual(0, changes);
    Assert.areEqual(String.empty, settings.diagnostics.text);
    Assert.areEqual(`${DailyBackupsTests.OLDER},notes-daily-20261003T080000Z.sqlite`, await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(0, (await next.readStatusAsync()).held.length);
  }

  @TestMethod
  @TestData("its loss is known", "lost")
  @TestData("a stop came before its comparison", "")
  @TestData("no later backup showed that its repair worked", "repaired")
  public async keepsAHeldBackupWhenTheModuleNoLongerRepairs(name: string, loss: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const mark = DailyBackupsTests.describeTries("lost", 1);
    const written = loss === "repaired" ? mark.replace("Z ", "Z repaired-") : mark;
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, loss.length === 0 ? String.empty : written);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual([DailyBackupsTests.OLDER, DailyBackupsTests.NEWER].join(), await DailyBackupsTests.listAsync(directory), name);
    Assert.areEqual(1, (await entry.readStatusAsync()).held.length);
  }

  @TestMethod
  public async changesNothingWhenTheAppQuitsWhileItLooksWhetherABackupIsDue(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, String.empty);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(true)));
    entry.turn(true);
    const due = mock.method(entry, "isDueAsync", () => {
      daily.end();
      return Promise.resolve(true);
    });

    daily.start(checks);
    await checks.running;

    Assert.areEqual(1, due.mock.callCount());
    Assert.areEqual(DailyBackupsTests.OLDER, await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(String.empty, await readFile(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-held`), "utf8"));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  @TestData("without its record", null)
  @TestData("with half its record", "1 2 3")
  public async keepsAHeldBackupWhoseRecordIsDamaged(name: string, record: string | null): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, DailyBackupsTests.describeTries("lost", 1));
    const older = path.join(directory.backupsFolder, DailyBackupsTests.OLDER);
    await rm(`${older}-record`);
    if (!Object.isNull(record))
      await writeFile(`${older}-record`, record);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(false)));
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual("before:1,lost:1", DailyBackupsTests.countItems(older), name);
    Assert.areEqual(1, (await entry.readStatusAsync()).held.length);
    Assert.isTrue(existsSync(path.join(directory.backupsFolder, DailyBackupsTests.NEWER)));
  }

  @TestMethod
  public async goesOnCountingTheTriesAfterOneWasOnlyHalfWritten(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    const torn = `${DailyBackupsTests.describeTries("lost", 5)}\n20260930T080000Z 0123`;
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, torn);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(false)));
    entry.turn(true);
    const flushed: string[] = [];
    const { flushAsync } = FileFlush;
    const flush = mock.method(FileFlush, "flushAsync", (file: string) => {
      flushed.push(path.basename(file));
      return flushAsync(file);
    });

    daily.start(checks);
    await checks.running;
    daily.end();
    flush.mock.restore();
    const mark = await readFile(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-held`), "utf8");

    Assert.areEqual(`${torn}\n20261002T080000Z ${DailyBackupsTests.digest("lost")}\n`, mark);
    Assert.areEqual(`${DailyBackupsTests.OLDER}-held`, flushed.at(-1));
    Assert.areEqual("6", (await BackupHold.listAsync(directory.backupsFolder, "notes-daily-")).map(t => t.tries).join());
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async holdsNoSecondBackupForTheSameLoss(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost", DailyBackupsTests.OLDEST);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDEST, DailyBackupsTests.describeTries("lost", 7));
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(false)));
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual([DailyBackupsTests.OLDEST, DailyBackupsTests.NEWER].join(), await DailyBackupsTests.listAsync(directory));
    Assert.areEqual("2026-09-28T08:00:00.000Z", (await entry.readStatusAsync()).held.map(t => t.madeAt).join());
  }

  @TestMethod
  @TestData("is damaged")
  @TestData("lacks a part of it now")
  public async keepsABackupWhileTheOtherOneForItsLoss(what: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost,rare");
    await DailyBackupsTests.fillAsync(directory, settings, what === "is damaged" ? "before,lost,rare" : "before,lost", DailyBackupsTests.OLDEST);
    if (what === "is damaged")
      await CorruptDatabaseFixture.damageAsync(path.join(directory.backupsFolder, DailyBackupsTests.OLDEST));
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDEST, DailyBackupsTests.describeTries("lost,rare", 7));
    const repair = DailyBackupsTests.createRepair(() => Promise.resolve(false));

    const status = await DailyBackupsTests.runDayAsync(directory, settings, DailyBackupsTests.NOW, repair);

    Assert.areEqual([DailyBackupsTests.OLDEST, DailyBackupsTests.OLDER, DailyBackupsTests.NEWER].join(), await DailyBackupsTests.listAsync(directory), what);
    Assert.areEqual("before:1,lost:1,rare:1", DailyBackupsTests.countItems(path.join(directory.backupsFolder, DailyBackupsTests.OLDER)));
    Assert.areEqual(2, status.held.length);
  }

  @TestMethod
  public async neverKeepsMoreThanThreeOlderBackupsWhenEveryComparisonIsCutShort(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before");
    const repair = DailyBackupsTests.createRepair(() => Promise.resolve(false));
    const kept: number[] = [];

    for (let day = 2; day < 8; day++) {
      await DailyBackupsTests.runDayAsync(directory, settings, `2026-10-0${day}T08:00:00Z`, repair, true);
      kept.push((await DailyBackupsTests.listAsync(directory)).split(",").length);
    }
    await DailyBackupsTests.runDayAsync(directory, settings, "2026-10-08T08:00:00Z", repair);

    Assert.areEqual("2,3,4,4,4,4", kept.join());
    Assert.areEqual("notes-daily-20261008T080000Z.sqlite", await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  @TestData("is damaged", "Three older backups are kept, so no new one is made.", 4)
  @TestData("can't be checked", "Three older backups are kept, so no new one is made.", 4)
  @TestData("meets a check that doesn't start", "The backup couldn't be made.", 0)
  public async makesNoFurtherBackupWhenTheLastOfFourUncomparedOnes(how: string, problem: string, count: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.holdThreeAsync(directory, settings, 0);
    await DailyBackupsTests.fillAsync(directory, settings, "before");
    const older = path.join(directory.backupsFolder, DailyBackupsTests.OLDER);
    if (how === "is damaged") {
      await CorruptDatabaseFixture.damageAsync(older);
      await rm(`${older}-record`);
      await BackupRecord.writeAsync(older, settings.diagnostics);
    }
    const checks = new BackupChecks(directory.backupsFolder, new BackupCheckStarterFixture((moduleId, request) => {
      if (how.startsWith("meets"))
        return Promise.reject(new TypeError("Fixture did not start"));
      return settings.processes.startAsync(moduleId, how === "is damaged" ? request : new ProcessRequest(request.program,
        ["-e", "process.exitCode = 1;"], request.workingFolder, request.environment, request.inherit, request.signal));
    }), settings.diagnostics, () => undefined, () => Promise.resolve());
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(false)));
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();
    const status = await entry.readStatusAsync();

    Assert.areEqual([...DailyBackupsTests.HELD, DailyBackupsTests.OLDER].join(), await DailyBackupsTests.listAsync(directory), how);
    Assert.areEqual(problem, status.problem);
    Assert.areEqual(count, status.held.length);
  }

  @TestMethod
  public async saysThatAHeldBackupIsDamagedOnlyOnceAndAsksForNoRepairWithIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    const older = path.join(directory.backupsFolder, DailyBackupsTests.OLDER);
    await CorruptDatabaseFixture.damageAsync(older);
    await rm(`${older}-record`);
    await BackupRecord.writeAsync(older, settings.diagnostics);
    let asked = 0;
    const repair = DailyBackupsTests.createRepair(() => {
      asked++;
      return Promise.resolve(true);
    });

    for (const day of [DailyBackupsTests.NOW, "2026-10-03T08:00:00Z"])
      await DailyBackupsTests.runDayAsync(directory, settings, day, repair);
    const mark = await readFile(`${older}-held`, "utf8");

    Assert.areEqual(0, asked);
    Assert.areEqual("\n20261002T080000Z unknown\n", mark);
    Assert.areEqual(`${DailyBackupsTests.OLDER},notes-daily-20261003T080000Z.sqlite`, await DailyBackupsTests.listAsync(directory));
  }

  @TestMethod
  @TestData("known", 0, 0, "notes-daily-20261001T080000Z.sqlite,notes-daily-20261002T080000Z.sqlite")
  @TestData("unknown", 1, 1, "notes-daily-20260928T080000Z.sqlite,notes-daily-20261001T080000Z.sqlite,notes-daily-20261002T080000Z.sqlite")
  public async neverHoldsABackupAgainForWhatThePersonLetGo(loss: string, repairs: number, count: number, left: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost");
    await DailyBackupsTests.fillAsync(directory, settings, "before,lost", DailyBackupsTests.OLDEST);
    const mark = loss === "known" ? DailyBackupsTests.describeTries("lost", 1) : "\n20260921T080000Z unknown\n";
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, mark);
    await writeFile(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-restored`), "20261001T090000Z\n");
    let asked = 0;

    const asking = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage).open("notes");
    const isGone = await asking.letGoAsync(["2026-10-01T08:00:00.000Z"]);
    const status = await DailyBackupsTests.runDayAsync(directory, settings, DailyBackupsTests.NOW, DailyBackupsTests.createRepair(() => {
      asked++;
      return Promise.resolve(false);
    }));

    Assert.isTrue(isGone);
    Assert.areEqual(left, await DailyBackupsTests.listAsync(directory), loss);
    Assert.areEqual(count, status.held.length);
    Assert.areEqual(repairs, asked);
    Assert.isFalse(existsSync(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-held`)));
  }

  @TestMethod
  public async writesNothingOnAHoldThatWentMeanwhile(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, String.empty);
    const holds = await BackupHold.listAsync(directory.backupsFolder, "notes-daily-");
    await BackupHold.releaseAsync(path.join(directory.backupsFolder, DailyBackupsTests.OLDER));

    for (const hold of holds)
      await hold.noteAsync(new Date(DailyBackupsTests.NOW), null);

    Assert.areEqual(1, holds.length);
    Assert.isFalse(existsSync(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-held`)));
  }

  @TestMethod
  public async makesNoBackupWhileThreeAreHeldUntilThePersonLetsOneGo(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before");
    await DailyBackupsTests.holdThreeAsync(directory, settings, 7);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair(() => Promise.resolve(false)));
    entry.turn(true);
    let changes = 0;
    entry.onChanged(() => changes++);

    daily.start(checks);
    await checks.running;
    const full = await entry.readStatusAsync();
    const kept = await DailyBackupsTests.listAsync(directory);
    const isDue = await entry.isDueAsync(new Date(new Date(DailyBackupsTests.NOW).getTime() + 2 * DailyBackupsTests.HOUR));
    const isGone = await entry.letGoAsync(["2026-09-28T08:00:00.000Z", "2026-01-01T08:00:00.000Z"]);
    await checks.running;
    daily.end();
    const after = await entry.readStatusAsync();

    Assert.areEqual([...DailyBackupsTests.HELD, DailyBackupsTests.OLDER].join(), kept);
    Assert.areEqual("Three older backups are kept, so no new one is made.", full.problem);
    Assert.areEqual("2026-09-28T08:00:00.000Z,2026-09-29T08:00:00.000Z,2026-09-30T08:00:00.000Z", full.held.map(t => t.madeAt).join());
    Assert.isTrue(full.held.every(t => t.size > 0));
    Assert.isFalse(isDue);
    Assert.isTrue(isGone);
    Assert.areEqual([...DailyBackupsTests.HELD.slice(1), DailyBackupsTests.NEWER].join(), await DailyBackupsTests.listAsync(directory));
    Assert.areEqual("Some saved data is missing, so an older backup that has it is kept.", after.problem);
    Assert.areEqual(3, changes);
  }

  @TestMethod
  @TestData("beside a daily one", true)
  @TestData("alone", false)
  public async triesAgainWithTheLastBackupWhileThreeAreHeld(name: string, hasDaily: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "before");
    await DailyBackupsTests.holdThreeAsync(directory, settings, 2);
    if (!hasDaily)
      await rm(path.join(directory.backupsFolder, DailyBackupsTests.OLDER));
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.repairWith(DailyBackupsTests.createRepair((_backup, missing) => {
      DailyBackupsTests.bringBack(directory, missing);
      return Promise.resolve(true);
    }));
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual(hasDaily ? DailyBackupsTests.NEWER : DailyBackupsTests.HELD.join(), await DailyBackupsTests.listAsync(directory), name);
  }

  @TestMethod
  public async saysThatABackupItCannotDeleteIsStillThere(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await mkdir(path.join(directory.backupsFolder, DailyBackupsTests.OLDEST));
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDEST, DailyBackupsTests.describeTries("lost", 1));
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, DailyBackupsTests.describeTries("other", 1));
    const entry = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage).open("notes");

    const isGone = await entry.letGoAsync(["2026-09-28T08:00:00.000Z", "2026-10-01T08:00:00.000Z"]);

    Assert.isFalse(isGone);
    Assert.areEqual(DailyBackupsTests.OLDEST, await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(1, (await entry.readStatusAsync()).held.length);
  }

  @TestMethod
  public async keepsABackupLetGoWhileARestoreStillProtectsIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, DailyBackupsTests.describeTries("lost", 1));
    await writeFile(path.join(directory.backupsFolder, `${DailyBackupsTests.OLDER}-restored`), "20261002T080000Z\n");
    const entry = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage).open("notes");

    const isGone = await entry.letGoAsync(["2026-10-01T08:00:00.000Z"]);

    Assert.isTrue(isGone);
    Assert.areEqual(DailyBackupsTests.OLDER, await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(0, (await entry.readStatusAsync()).held.length);
  }

  @TestMethod
  public async leavesOutAHeldBackupThatGoesWhileItReads(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.OLDER, DailyBackupsTests.describeTries("lost", 1));
    const { unlessMissingAsync } = FilePresence;
    let reads = 0;
    const presence = mock.method(FilePresence, "unlessMissingAsync", (read: Promise<unknown>) => {
      reads++;
      return reads === 3 ? Promise.resolve(null) : unlessMissingAsync(read);
    });

    const holds = await BackupHold.listAsync(directory.backupsFolder, "notes-daily-");
    presence.mock.restore();

    Assert.areEqual(0, holds.length);
    Assert.areEqual(3, reads);
  }

  @TestMethod
  public async neverWritesOverAHeldBackupOfTheSameSecond(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await DailyBackupsTests.fillAsync(directory, settings, "lost", DailyBackupsTests.NEWER);
    await DailyBackupsTests.holdAsync(directory, DailyBackupsTests.NEWER, DailyBackupsTests.describeTries("lost", 1));
    const file = path.join(directory.backupsFolder, DailyBackupsTests.NEWER);
    await rm(`${file}-record`);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    daily.open("notes").turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    Assert.areEqual("lost:1", DailyBackupsTests.countItems(file));
    Assert.isTrue(existsSync(`${file}-held`));
    Assert.isTrue(settings.diagnostics.text.includes("A kept daily backup already has the name "), settings.diagnostics.text);
  }

  private static createRepair(repairAsync: IDailyBackupRepair["repairAsync"], script: string = DailyBackupsTests.COMPARISON): IDailyBackupRepair {
    return { script, repairAsync };
  }

  private static async runDayAsync(directory: DataDirectory, settings: SettingsFixture, moment: string, repair: IDailyBackupRepair,
    isCutShort: boolean = false): Promise<DailyBackupStatus> {
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(moment));
    const entry = daily.open("notes");
    const checks: BackupChecks = new BackupChecks(directory.backupsFolder, new BackupCheckStarterFixture((moduleId, request) => {
      if (isCutShort && request.arguments.includes(repair.script))
        entry.turn(false);
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, () => undefined, () => Promise.resolve());
    entry.repairWith(repair);
    entry.turn(true);
    daily.start(checks);
    await checks.running;
    const status = await entry.readStatusAsync();
    daily.end();
    return status;
  }

  private static bringBack(directory: DataDirectory, missing: string): void {
    using database = new DatabaseSync(directory.locateModuleDatabase("notes"));
    for (const name of missing.split(","))
      database.prepare("INSERT INTO items VALUES (?, NULL)").run(name);
  }

  private static digest(missing: string): string {
    return createHash("sha256").update(missing).digest("hex");
  }

  private static describeTries(missing: string, tries: number): string {
    return Array.from({ length: tries }, (_, t) => `\n2026092${t + 1}T080000Z ${DailyBackupsTests.digest(missing)}\n`).join(String.empty);
  }

  private static holdAsync(directory: DataDirectory, name: string, mark: string): Promise<void> {
    return writeFile(path.join(directory.backupsFolder, `${name}-held`), mark);
  }

  private static async holdThreeAsync(directory: DataDirectory, settings: SettingsFixture, tries: number): Promise<void> {
    for (const [index, name] of DailyBackupsTests.HELD.entries()) {
      await DailyBackupsTests.fillAsync(directory, settings, `before,lost${index}`, name);
      await DailyBackupsTests.holdAsync(directory, name, DailyBackupsTests.describeTries(`lost${index}`, tries));
    }
  }

  private static async fillAsync(directory: DataDirectory, settings: SettingsFixture, names: string, name: string = DailyBackupsTests.OLDER): Promise<void> {
    const file = path.join(directory.backupsFolder, name);
    await writeFile(file, String.empty);
    const database = new DatabaseSync(file);
    database.exec("CREATE TABLE items (name TEXT, data BLOB)");
    for (const name of names.split(","))
      database.prepare("INSERT INTO items VALUES (?, NULL)").run(name);
    database.close();
    await rm(`${file}-record`, { force: true });
    await BackupRecord.writeAsync(file, settings.diagnostics);
  }

  private static stop(how: string, daily: DailyBackups, entry: ModuleDailyBackup, checks: BackupChecks): void {
    if (how === "turned off")
      entry.turn(false);
    else {
      daily.end();
      void checks.endAsync();
    }
  }

  private static failOnDamage(this: void, owner: string, file: string, problem: string): void {
    Assert.fail(`${owner} ${file}: ${problem}`);
  }

  private static createChecks(directory: DataDirectory, settings: SettingsFixture): BackupChecks {
    return new BackupChecks(directory.backupsFolder, settings.processes, settings.diagnostics, () => undefined, () => Promise.resolve());
  }

  private static async prepareAsync(root: string, settings: SettingsFixture): Promise<DataDirectory> {
    const directory = new DataDirectory(root);
    const file = directory.locateModuleDatabase("notes");
    await mkdir(path.dirname(file), { recursive: true });
    await mkdir(directory.backupsFolder, { recursive: true });
    const database = new DatabaseSync(file);
    database.exec("CREATE TABLE items (name TEXT, data BLOB)");
    database.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000) INSERT INTO items SELECT 'before', randomblob(4000) FROM n");
    database.close();
    const older = path.join(directory.backupsFolder, DailyBackupsTests.OLDER);
    await writeFile(older, "checked");
    await BackupRecord.writeAsync(older, settings.diagnostics);
    return directory;
  }

  private static async listAsync(directory: DataDirectory): Promise<string> {
    return (await readdir(directory.backupsFolder)).filter(t => t.endsWith(".sqlite")).sort().join();
  }

  private static countItems(file: string): string {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("SELECT name, count(*) AS n FROM items GROUP BY name ORDER BY name").all().map(t => `${String(t["name"])}:${String(t["n"])}`).join();
    }
    finally {
      database.close();
    }
  }
}
