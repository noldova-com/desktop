/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, lstat, mkdir, readdir, readFile, rename, truncate, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, ProcessRequest } from "@noldova/desktop.runtime";

import { BackupChecks } from "../../../src/services/database/backup-checks.js";
import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { CopyFlush } from "../../../src/services/database/copy-flush.js";
import { DailyBackups } from "../../../src/services/database/daily-backups.js";
import { DailyRemoval } from "../../../src/services/database/daily-removal.js";
import { KnownFile } from "../../../src/services/database/known-file.js";
import type { ModuleDailyBackup } from "../../../src/services/database/module-daily-backup.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { BackupCheckStarterFixture } from "../../fixtures/backup-check-starter.fixture.js";
import { CopyHandleFixture } from "../../fixtures/copy-handle.fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { FailedStatFixture } from "../../fixtures/failed-stat.fixture.js";
import { FailingReadsFixture } from "../../fixtures/failing-reads.fixture.js";
import { FolderSpaceFixture } from "../../fixtures/folder-space.fixture.js";
import { HeldBackupCheckFixture } from "../../fixtures/held-backup-check.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class DailyBackupsTests {
  private static readonly HOUR: number = 3_600_000;
  private static readonly MANY: number = 1e15;
  private static readonly OLDER: string = "notes-daily-1-unprotected-20261001T080000Z.sqlite";
  private static readonly NEWER: string = "notes-daily-2-unprotected-20261002T080000Z.sqlite";
  private static readonly COPY: string = "notes-before-migration-3-20261001T120000Z.sqlite";
  private static readonly NOW: string = "2026-10-02T08:00:00Z";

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
    Assert.isTrue(status.problem?.startsWith("There wasn't enough disk space for the daily backup. "
      + `The drive with ${directory.backupsFolder} needs at least `) ?? false, String(status.problem));
    Assert.isTrue(status.problem?.endsWith(" MB free, and it has 0 MB now. Free up some space; the app tries again every hour.") ?? false, String(status.problem));
    Assert.isTrue(settings.diagnostics.text.startsWith("The runtime made no daily backup of "), settings.diagnostics.text);
    Assert.areEqual("false,true", isDue.join());
    Assert.areEqual("notes-daily-2-unprotected-20261002T090000Z.sqlite", await DailyBackupsTests.listAsync(directory));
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
  @TestData("2026-10-01T07:59:59Z", "notes-daily-1-unprotected-20261001T080000Z.sqlite")
  @TestData("2026-10-02T07:59:59Z", "notes-daily-1-unprotected-20261001T080000Z.sqlite")
  @TestData("2026-10-02T08:00:00Z", "notes-daily-2-unprotected-20261002T080000Z.sqlite")
  @TestData("2027-10-01T08:00:00Z", "notes-daily-2-unprotected-20271001T080000Z.sqlite")
  @TestData("2026-09-20T08:00:00Z", "notes-daily-2-unprotected-20260920T080000Z.sqlite")
  public async makesOneBackupADayWhateverTheClockDid(moment: string, name: string): Promise<void> {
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

    Assert.areEqual(name, await DailyBackupsTests.listAsync(directory));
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
  public async readsTheOlderBackupsAMinuteAfterAStart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await copyFile(directory.locateModuleDatabase("notes"), path.join(directory.backupsFolder, DailyBackupsTests.NEWER));
    await BackupRecord.writeAsync(path.join(directory.backupsFolder, DailyBackupsTests.NEWER), settings.diagnostics);
    const found: string[] = [];
    for (const milliseconds of [59_999, 60_000]) {
      const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
      const checks = DailyBackupsTests.createChecks(directory, settings);
      daily.open("notes").turn(true);
      try {
        mock.timers.enable({ apis: ["setTimeout"] });
        daily.start(checks);
        mock.timers.tick(milliseconds);
        mock.timers.reset();
        await checks.running;
        found.push(await DailyBackupsTests.listAsync(directory));
      }
      finally {
        mock.timers.reset();
        daily.end();
      }
    }

    Assert.areEqual([DailyBackupsTests.OLDER, DailyBackupsTests.NEWER, DailyBackupsTests.NEWER].join(), found.join());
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
    const expected = [`turn ${older}`, `done ${older}`, "check", `turn ${older},${newer}`, `done ${newer}`];
    Assert.areEqual(expected.join("|"), seen.join("|"));
  }

  @TestMethod
  @TestData("changed after its check", "changed after its check")
  @TestData("cut short after its check", "changed after its check")
  @TestData("a flush during its copy fails", "Fixture could not flush")
  @TestData("its flush fails", "Fixture could not flush")
  @TestData("the flush of its record fails", "Fixture could not flush")
  public async keepsTheOlderBackupWhenTheCheckedCopyIsNotSafelyInItsPlace(what: string, reason: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const temporary = path.join(directory.backupsFolder, "notes-daily-20261002T080000Z.sqlite.tmp");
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
    if (what === "a flush during its copy fails")
      DailyBackupsTests.addItems(directory, 9000);
    using handle = new CopyHandleFixture(".sqlite.tmp", () => Promise.reject(new TypeError("Fixture could not flush")));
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
    Assert.areEqual(what === "a flush during its copy fails", handle.synced > 0);
  }

  @TestMethod
  @TestData(1024)
  @TestData(4096)
  @TestData(16384)
  public async copiesInStepsOfFourMebibytesWhateverThePageSize(pageSize: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const source = new DatabaseSync(directory.locateModuleDatabase("notes"));
    source.exec(`PRAGMA page_size = ${pageSize}; VACUUM`);
    source.close();
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const written: number[] = [];
    const noting = mock.method(CopyFlush.prototype, "note", (bytes: number) => {
      written.push(bytes);
    });
    daily.open("notes").turn(true);

    try {
      daily.start(checks);
      await checks.running;
    }
    finally {
      noting.mock.restore();
      daily.end();
    }

    Assert.areEqual("4194304,8388608", written.slice(0, 2).join());
  }

  @TestMethod
  public async removesABackupAnEndedAppLeftUnfinishedBeforeItLooksForRoom(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const left = path.join(directory.backupsFolder, "notes-daily-20261001T200000Z.sqlite.tmp");
    const other = path.join(directory.backupsFolder, "tasks-daily-20261001T200000Z.sqlite");
    await mkdir(path.join(directory.backupsFolder, "notes-daily-0-unprotected-20261001T210000Z.sqlite"));
    await writeFile(left, "unfinished");
    await writeFile(other, "another module's");
    using _space = new FolderSpaceFixture(() => existsSync(left) ? 1 : DailyBackupsTests.MANY);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    daily.open("notes").turn(true);

    daily.start(checks);
    await checks.running;
    daily.end();

    const names = ["notes-daily-0-unprotected-20261001T210000Z.sqlite", DailyBackupsTests.NEWER, path.basename(other)];
    Assert.areEqual(names.join(), await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async makesTheBackupAndKeepsAnOlderOneWhoseRecordCannotBeRead(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const unreadable = path.join(directory.backupsFolder, "notes-daily-0-unprotected-20260930T080000Z.sqlite");
    await writeFile(unreadable, "the source");
    await mkdir(`${unreadable}-record`);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    const status = await entry.readStatusAsync();
    daily.end();

    Assert.areEqual([path.basename(unreadable), DailyBackupsTests.NEWER].join(), await DailyBackupsTests.listAsync(directory));
    Assert.areEqual(path.join(directory.backupsFolder, DailyBackupsTests.NEWER), status.file);
    Assert.areEqual("the source", await readFile(unreadable, "utf8"));
    const { text } = settings.diagnostics;
    Assert.isTrue(text.includes(`could not read the record of the backup ${unreadable}, so it keeps that backup`), text);
  }

  @TestMethod
  @TestData(1)
  @TestData(2)
  public async tellsInTheStatusThatOneReadOfTheBackupsFolderFailed(read: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const entry = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW)).open("notes");
    using reads = new FailingReadsFixture(directory.backupsFolder, [read]);

    const status = await entry.readStatusAsync();

    const hasFailed = reads.failures > 0;
    Assert.areEqual(read === 1, hasFailed);
    Assert.areEqual(hasFailed ? "The folder with the backups couldn't be read." : null, status.problem);
    Assert.areEqual(hasFailed ? null : path.join(directory.backupsFolder, DailyBackupsTests.OLDER), status.file);
  }

  @TestMethod
  public async passesOnAStatusFailureThatIsNotTheFolders(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const entry = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW)).open("notes");
    const failure = new TypeError("Fixture could not read the file");
    using _stat = new FailedStatFixture(path.join(directory.backupsFolder, DailyBackupsTests.OLDER), failure);

    Assert.areEqual<unknown>(failure, await Assert.throwsAsync(() => entry.readStatusAsync(), TypeError));
  }

  @TestMethod
  public async saysThatTheBackupsFolderCannotBeRead(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    await rename(directory.backupsFolder, `${directory.backupsFolder}-moved`);
    await writeFile(directory.backupsFolder, String.empty);
    const daily = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    const checks = DailyBackupsTests.createChecks(directory, settings);
    const entry = daily.open("notes");
    entry.turn(true);

    daily.start(checks);
    await checks.running;
    const during = await entry.readStatusAsync();
    await rename(directory.backupsFolder, `${directory.backupsFolder}-file`);
    const after = await entry.readStatusAsync();
    daily.end();

    const said = "The folder with the backups couldn't be read.";
    Assert.areEqual([null, said, said].join(), [during.file, during.problem, after.problem].join());
    Assert.isTrue(settings.diagnostics.text.includes(`The backups folder ${directory.backupsFolder} could not be read: `), settings.diagnostics.text);
  }

  @TestMethod
  @TestData("whose record is gone though a restore used it", null, true)
  @TestData("whose record is cut off though a restore used it", "1 2 3", true)
  @TestData("whose record is cut off", "1 2 3", false)
  public async neverRemovesABackup(name: string, record: string | null, isRestored: boolean): Promise<void> {
    const kept = "notes-daily-0-20261001T200000Z.sqlite";

    const lists = await DailyBackupsTests.listAfterTwoRunsAsync(kept, record, isRestored);

    Assert.areEqual([kept, DailyBackupsTests.OLDER].join(), String(lists[0]), name);
    Assert.areEqual([kept, DailyBackupsTests.OLDER, "notes-daily-2-20261002T080000Z.sqlite"].join(), String(lists[1]), name);
  }

  @TestMethod
  @TestData("whose record is gone though a restore used it", null, true, true)
  @TestData("whose record is cut off though a restore used it", "1 2 3", true, true)
  @TestData("whose record is cut off", "1 2 3", false, false)
  public async replacesABackupWithoutANumberUnlessARestoreUsedIt(name: string, record: string | null, isRestored: boolean, stays: boolean): Promise<void> {
    const old = "notes-daily-20261001T200000Z.sqlite";

    const lists = await DailyBackupsTests.listAfterTwoRunsAsync(old, record, isRestored);

    Assert.areEqual([DailyBackupsTests.OLDER, old].join(), String(lists[0]), name);
    Assert.areEqual([DailyBackupsTests.NEWER, ...(stays ? [old] : [])].join(), String(lists[1]), name);
  }

  @TestMethod
  public async leavesABackupWhileAnotherProcessUsesTheFolder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const left = path.join(directory.backupsFolder, DailyBackupsTests.OLDER);
    const known = new KnownFile(left, await lstat(left, { bigint: true }));

    const guard = await BackupGuard.holdAsync(directory.backupsFolder);
    try {
      await DailyRemoval.runAsync(directory.backupsFolder, "notes-daily-", [new DailyRemoval(known, [])], known, settings.diagnostics);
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
    const entry = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW)).open("notes");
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
    Assert.areEqual(JSON.stringify([null, null, null, null, [], null]), JSON.stringify(Object.values(await entry.readStatusAsync())));
  }

  @TestMethod
  public async letsTheCopyMadeBeforeAMigrationGoOnlyAfterABackupMadeLaterWhateverTheClockDid(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const ahead = path.join(directory.backupsFolder, "notes-daily-2-unprotected-20261101T080000Z.sqlite");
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
    await truncate(path.join(directory.backupsFolder, "notes-daily-3-unprotected-20261120T080000Z.sqlite"), 0);
    const changed = new DailyBackups(directory, settings.diagnostics, DailyBackupsTests.failOnDamage, () => new Date(DailyBackupsTests.NOW));
    changed.open("notes").turn(true);

    Assert.areEqual("false,true,true,false,true,true,false,false,true", isAwaited.join());
    Assert.areEqual(`${DailyBackupsTests.COPY},notes-daily-3-unprotected-20261120T080000Z.sqlite`, made);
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

  private static async listAfterTwoRunsAsync(backup: string, record: string | null, isRestored: boolean): Promise<readonly string[]> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DailyBackupsTests.prepareAsync(folder.path, settings);
    const file = path.join(directory.backupsFolder, backup);
    await writeFile(file, "the source");
    if (!Object.isNull(record))
      await writeFile(`${file}-record`, record);
    if (isRestored)
      await writeFile(`${file}-restored`, "20261001T210000Z\n");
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
      if (existsSync(file))
        Assert.areEqual("the source", await readFile(file, "utf8"));
    }
    return lists;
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

  private static addItems(directory: DataDirectory, count: number): void {
    const database = new DatabaseSync(directory.locateModuleDatabase("notes"));
    database.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count}) INSERT INTO items SELECT 'before', randomblob(4000) FROM n`);
    database.close();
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
