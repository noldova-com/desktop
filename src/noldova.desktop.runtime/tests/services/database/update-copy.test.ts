/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync, renameSync } from "node:fs";
import type { BigIntStats, PathLike } from "node:fs";
import { link, lstat, mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { BackupSpaceException, DatabaseBackup, DataDirectory, Migration, ModuleDatabase, StartProgress, UpdateBackup } from "@noldova/desktop.runtime";

import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { DatabaseComparison } from "../../../src/services/database/database-comparison.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { DriveSpaceFixture } from "../../fixtures/drive-space.fixture.js";
import { FileCloneFixture } from "../../fixtures/file-clone.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class UpdateCopyTests {
  private static readonly UPDATED: Date = new Date("2026-10-01T07:08:09.000Z");
  private static readonly MOMENT: Date = new Date("2026-10-02T08:09:10.000Z");
  private static readonly LATER: Date = new Date("2026-10-03T09:10:11.000Z");
  private static readonly UPDATE_COPY: string = "notes-before-update-20261001T070809Z.sqlite";
  private static readonly MIGRATION_COPY: string = "notes-before-migration-2-20261002T080910Z.sqlite";
  private static readonly MIGRATIONS: readonly Migration[] =
    [ModuleDatabaseFixture.NOTES, new Migration("create-tags", ["CREATE TABLE tags (note INTEGER NOT NULL) STRICT"])];

  @TestMethod
  public async migratesOnADriveWithRoomForTheUpdatesCopyOnly(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    for (const day of ["20260901", "20260902"])
      await writeFile(path.join(directory.backupsFolder, `notes-before-update-${day}T070809Z.sqlite`), "older");
    using _drive = new DriveSpaceFixture(folder.path, () => 0);
    const output = new TextOutputFixture();

    using database = await ModuleDatabase.openAsync(directory, "notes", UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, output);

    const update = path.join(directory.backupsFolder, UpdateCopyTests.UPDATE_COPY);
    const migration = path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY);
    Assert.areEqual(migration, String(database.backup));
    Assert.areEqual((await lstat(update, { bigint: true })).ino, (await lstat(migration, { bigint: true })).ino);
    Assert.areEqual("true,true", (await Promise.all([update, migration].map(t => isRecordedAsync(t)))).join());
    Assert.areEqual("Plan", readTitle(migration));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async makesItsOwnCopyWhereADatabaseGrewSinceTheUpdate(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    const changed = new DatabaseSync(directory.locateModuleDatabase("notes"));
    changed.exec("INSERT INTO notes (title) VALUES (hex(zeroblob(20000)))");
    changed.close();
    {
      using _drive = new DriveSpaceFixture(folder.path, () => 0);
      await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT), BackupSpaceException);
    }

    await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, new TextOutputFixture());

    await expectOwnCopyAsync(directory, UpdateCopyTests.UPDATE_COPY, UpdateCopyTests.MIGRATION_COPY);
  }

  @TestMethod
  public async letsNobodyWriteFromTheComparisonsStartUntilTheMigrationWrites(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    const other = new DatabaseSync(directory.locateModuleDatabase("notes"), { timeout: 0 });
    const tried: string[] = [];
    const compareAsync = DatabaseComparison.areSameAsync;
    const comparing = mock.method(DatabaseComparison, "areSameAsync", async (...values: Parameters<typeof DatabaseComparison.areSameAsync>): Promise<boolean> => {
      tried.push(tryToWrite(other));
      const isSame = await compareAsync(...values);
      tried.push(tryToWrite(other));
      return isSame;
    });
    const backUpAsync = DatabaseBackup.createAsync;
    const copying = mock.method(DatabaseBackup, "createAsync", async (...values: Parameters<typeof DatabaseBackup.createAsync>): Promise<string> => {
      const copy = await backUpAsync(...values);
      tried.push(tryToWrite(other));
      return copy;
    });
    try {
      await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, new TextOutputFixture());
      tried.push(tryToWrite(other));
    }
    finally {
      copying.mock.restore();
      comparing.mock.restore();
      other.close();
    }

    Assert.areEqual("locked,locked,locked,written", tried.join());
  }

  @TestMethod
  public async keepsEachNameVerifiedWhenTheOtherGoes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    for (const isUpdateRemoved of [true, false]) {
      const directory = await createAsync(path.join(folder.path, String(isUpdateRemoved)));
      using _clone = new FileCloneFixture(false);
      const output = new TextOutputFixture();
      await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, output);
      await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, output);
      const update = path.join(directory.backupsFolder, UpdateCopyTests.UPDATE_COPY);
      const migration = path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY);
      const kept = isUpdateRemoved ? migration : update;
      if (isUpdateRemoved)
        await UpdateBackup.createAsync(directory, UpdateCopyTests.LATER, output);
      else
        await rm(migration);

      await BackupRetention.trimAsync(directory.backupsFolder, [], UpdateCopyTests.LATER, output, new Set(["notes"]));

      Assert.isFalse(existsSync(isUpdateRemoved ? update : migration));
      Assert.isTrue(await isRecordedAsync(kept), kept);
      Assert.isFalse((await readdir(directory.backupsFolder)).some(t => t.endsWith("-linked")));
      Assert.areEqual("Plan", readTitle(kept));
      Assert.areEqual(String.empty, output.text);
    }
  }

  @TestMethod
  public async writesTheRecordsAgainAfterACrashBetweenTheSecondNameAndTheRecords(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    const output = new TextOutputFixture();
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, output);
    const update = path.join(directory.backupsFolder, UpdateCopyTests.UPDATE_COPY);
    const migration = path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY);
    const before = await readFile(`${update}-record`, "utf8");
    await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, output);
    await writeFile(`${update}-record`, before);
    await rm(`${migration}-record`);
    Assert.isFalse(await isRecordedAsync(update));

    await BackupRetention.trimAsync(directory.backupsFolder, [], UpdateCopyTests.MOMENT, output, new Set(["notes"]));

    Assert.isTrue(await isRecordedAsync(update));
    Assert.isTrue(existsSync(migration));
  }

  @TestMethod
  public async quittingWhileItComparesLeavesTheDatabaseForTheNextStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    await mkdir(directory.logsFolder, { recursive: true });
    const progress = new StartProgress(directory.startProgressFile);
    const report = progress.report.bind(progress);
    const activities: string[] = [];
    const quit = mock.method(progress, "report", (activity: string = String.empty): void => {
      report(activity);
      if (!activity.startsWith("copy "))
        return;
      activities.push(activity);
      const permit = `${directory.startProgressFile}.${activity.slice(5)}`;
      if (existsSync(permit))
        renameSync(permit, `${permit}.quit`);
    });
    try {
      const failure = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT,
        new TextOutputFixture(), [], progress), Error);
      Assert.areEqual("The app quit while it was preparing the backup.", failure.message);
    }
    finally {
      quit.mock.restore();
    }
    Assert.isTrue(activities.length > 0);
    Assert.isFalse(existsSync(path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY)));

    await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, new TextOutputFixture());
  }

  @TestMethod
  @TestData("the comparison fails")
  @TestData("the drive has no second names")
  @TestData("the copy changes meanwhile")
  @TestData("the record is missing")
  @TestData("the record says nothing")
  @TestData("the record cannot be read")
  public async makesItsOwnCopyWhen(problem: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    const update = path.join(directory.backupsFolder, UpdateCopyTests.UPDATE_COPY);
    const output = new TextOutputFixture();
    const compareAsync = DatabaseComparison.areSameAsync;
    const link = fs.promises.link;
    const comparing = mock.method(DatabaseComparison, "areSameAsync", async (...values: Parameters<typeof DatabaseComparison.areSameAsync>): Promise<boolean> => {
      if (problem === "the comparison fails")
        throw new Error("The drive failed.");
      const isSame = await compareAsync(...values);
      if (problem === "the copy changes meanwhile")
        await utimes(update, UpdateCopyTests.LATER, UpdateCopyTests.LATER);
      return isSame;
    });
    const linking = mock.method(fs.promises, "link", (file: PathLike, target: PathLike): Promise<void> =>
      problem === "the drive has no second names" && file === update ? Promise.reject(new Error("EPERM: operation not permitted")) : link(file, target));
    syncBuiltinESMExports();
    if (problem === "the record is missing")
      await rm(`${update}-record`);
    if (problem === "the record says nothing")
      await writeFile(`${update}-record`, "nothing");
    if (problem === "the record cannot be read") {
      await rm(`${update}-record`);
      await mkdir(`${update}-record`);
    }
    try {
      await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, output);
    }
    finally {
      linking.mock.restore();
      comparing.mock.restore();
      syncBuiltinESMExports();
    }

    await expectOwnCopyAsync(directory, UpdateCopyTests.UPDATE_COPY, UpdateCopyTests.MIGRATION_COPY);
    const reasons = new Map([["the comparison fails", "Error: The drive failed."], ["the drive has no second names", "Error: EPERM: operation not permitted"]]);
    const reason = reasons.get(problem);
    if (problem === "the record cannot be read")
      Assert.isTrue(output.text.startsWith(
        `The runtime could not look for the update's copy in ${directory.backupsFolder}, so a migration makes its own: Error: E`), output.text);
    else
      Assert.areEqual(Object.isUndefined(reason) ? String.empty
        : `The runtime could not use the update's copy ${update} for a migration, so it makes a new one: ${reason}\n`, output.text);
    Assert.isFalse(existsSync(path.join(directory.backupsFolder, `${UpdateCopyTests.MIGRATION_COPY}-linked`)));
  }

  @TestMethod
  @TestData("record")
  @TestData("folder")
  public async usesTheUpdatesCopyThatHasItsSecondNameAlsoWhenThisFails(step: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    const update = path.join(directory.backupsFolder, UpdateCopyTests.UPDATE_COPY);
    const migration = path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY);
    const output = new TextOutputFixture();
    const replaceAsync = BackupRecord.replaceAsync;
    const flushFolderAsync = FileFlush.flushFolderAsync;
    let records = 0;
    let flushes = 0;
    const recording = mock.method(BackupRecord, "replaceAsync", (file: string, status: BigIntStats): Promise<void> =>
      step === "record" && ++records === 1 ? Promise.reject(new Error("EBUSY: resource busy or locked")) : replaceAsync(file, status));
    const flushing = mock.method(FileFlush, "flushFolderAsync", (place: string): Promise<void> =>
      step === "folder" && place === directory.backupsFolder && ++flushes === 2 ? Promise.reject(new Error("EIO: i/o error")) : flushFolderAsync(place));
    try {
      await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, output);
    }
    finally {
      flushing.mock.restore();
      recording.mock.restore();
    }

    const reason = step === "record" ? "Error: EBUSY: resource busy or locked" : "Error: EIO: i/o error";
    Assert.areEqual(`The runtime uses the update's copy ${update} for a migration too, but could not finish its record: ${reason}\n`, output.text);
    Assert.areEqual((await lstat(update, { bigint: true })).ino, (await lstat(migration, { bigint: true })).ino);
    Assert.isTrue(await isRecordedAsync(migration));
    await BackupRetention.trimAsync(directory.backupsFolder, [], UpdateCopyTests.MOMENT, new TextOutputFixture(), new Set(["notes"]));
    Assert.areEqual("true,true", (await Promise.all([update, migration].map(t => isRecordedAsync(t)))).join());
  }

  @TestMethod
  public async leavesAFileThatAlreadyHasTheMigrationCopysName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    const taken = path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY);
    await writeFile(taken, "kept");

    const failure = await Assert.throwsAsync(() => migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, new TextOutputFixture()), Error);

    Assert.isTrue(failure.message.includes("EEXIST"), failure.message);
    Assert.areEqual("kept", await readFile(taken, "utf8"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async removesTheMigrationsCopyAfterItsDaysUnlessItHasANameOfThePersons(isNamed: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await createAsync(folder.path);
    using _clone = new FileCloneFixture(false);
    await UpdateBackup.createAsync(directory, UpdateCopyTests.UPDATED, new TextOutputFixture());
    await migrateAsync(directory, UpdateCopyTests.MIGRATIONS, UpdateCopyTests.MOMENT, new TextOutputFixture());
    const update = path.join(directory.backupsFolder, UpdateCopyTests.UPDATE_COPY);
    const migration = path.join(directory.backupsFolder, UpdateCopyTests.MIGRATION_COPY);
    await writeFile(path.join(directory.backupsFolder, "notes-before-update-20250101T070809Z.sqlite-linked"), String.empty);
    if (isNamed) {
      await link(migration, path.join(folder.path, "mine.sqlite"));
      for (const file of [update, migration])
        await BackupRecord.replaceAsync(file, await lstat(file, { bigint: true }));
    }

    await BackupRetention.removeUnneededAsync(migration, 7, new TextOutputFixture());

    Assert.areEqual(isNamed, existsSync(migration));
    Assert.isTrue(await isRecordedAsync(update));
    Assert.areEqual("Plan", readTitle(update));
    if (!isNamed)
      Assert.isFalse((await readdir(directory.backupsFolder)).some(t => t.endsWith("-linked")));
  }

  @TestMethod
  public async renewsNoRecordOfAFileWhoseContentChanged(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, UpdateCopyTests.UPDATE_COPY);
    const gone = path.join(folder.path, UpdateCopyTests.MIGRATION_COPY);
    await writeFile(copy, "copy");
    const status: BigIntStats = await lstat(copy, { bigint: true });
    await BackupRecord.replaceAsync(copy, status);
    await utimes(copy, UpdateCopyTests.LATER, UpdateCopyTests.LATER);
    for (const file of [copy, gone])
      await writeFile(`${file}-linked`, String.empty);

    await BackupRetention.trimAsync(folder.path, [], UpdateCopyTests.LATER, new TextOutputFixture(), new Set(["notes"]));

    Assert.isFalse(await isRecordedAsync(copy));
    Assert.areEqual([".backup-guard", UpdateCopyTests.UPDATE_COPY, `${UpdateCopyTests.UPDATE_COPY}-record`].join(), (await readdir(folder.path)).sort().join());
  }
}

async function createAsync(root: string): Promise<DataDirectory> {
  const directory = new DataDirectory(root);
  const database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
  database.run("INSERT INTO notes (title) VALUES (?)", "Plan");
  database.close();
  return directory;
}

async function migrateAsync(directory: DataDirectory, migrations: readonly Migration[], moment: Date, output: TextOutputFixture): Promise<void> {
  const database = await ModuleDatabase.openAsync(directory, "notes", migrations, moment, output);
  try {
    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join());
  }
  finally {
    database.close();
  }
}

async function expectOwnCopyAsync(directory: DataDirectory, updateCopy: string, migrationCopy: string): Promise<void> {
  const update = path.join(directory.backupsFolder, updateCopy);
  const migration = path.join(directory.backupsFolder, migrationCopy);
  Assert.areNotEqual((await lstat(update, { bigint: true })).ino, (await lstat(migration, { bigint: true })).ino);
  Assert.isTrue(await isRecordedAsync(migration));
  Assert.areEqual("Plan", readTitle(migration));
}

async function isRecordedAsync(file: string): Promise<boolean> {
  return BackupRecord.matchesAsync(file, await lstat(file, { bigint: true }));
}

function readTitle(file: string): string {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    return String(database.prepare("SELECT title FROM notes ORDER BY rowid LIMIT 1").get()?.["title"]);
  }
  finally {
    database.close();
  }
}

function tryToWrite(database: DatabaseSync): string {
  try {
    database.exec("INSERT INTO notes (title) VALUES ('Concurrent')");
    return "written";
  }
  catch (error) {
    return String(error).includes("locked") ? "locked" : String(error);
  }
}
