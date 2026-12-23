/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, Migration } from "@noldova/desktop.runtime";

import { BackupVerificationException } from "../../../src/exceptions/backup-verification.exception.js";
import { RestoreUnfinishedException } from "../../../src/exceptions/restore-unfinished.exception.js";
import { DatabaseRestore } from "../../../src/services/database/database-restore.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { FileRenamer } from "../../../src/services/files/file-renamer.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class DatabaseRestoreTests {
  private static readonly BACKUP: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly STAMP: string = "20261002T080000Z";
  private static readonly MIGRATIONS: readonly Migration[] = [new Migration("create-items", ["CREATE TABLE items (name TEXT)"])];
  private static readonly RESTORED: string = "notes.sqlite,notes.sqlite-damaged-20261002T080000Z,notes.sqlite-damaged-20261002T080000Z/notes.sqlite,"
    + "notes.sqlite-damaged-20261002T080000Z/notes.sqlite-shm,notes.sqlite-damaged-20261002T080000Z/notes.sqlite-wal";
  private static readonly UNTOUCHED: string = "notes.sqlite,notes.sqlite-shm,notes.sqlite-wal";

  @TestMethod
  public async doesNothingWithoutARequest(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);

    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isNull(failure);
    Assert.areEqual(DatabaseRestoreTests.UNTOUCHED, await DatabaseRestoreTests.listAsync(directory));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async putsTheMarkedBackupInPlaceAndMovesTheDamagedDatabaseWithItsLogsAside(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const backup = await readFile(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP));
    await DatabaseRestoreTests.requestAsync(directory);

    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isNull(failure);
    Assert.areEqual(DatabaseRestoreTests.RESTORED, await DatabaseRestoreTests.listAsync(directory));
    Assert.areEqual("kept from 2026-10-01T08:00:00.000Z", DatabaseRestoreTests.describe(directory));
    Assert.areEqual("damaged", await readFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite"), "utf8"));
    Assert.isTrue(backup.equals(await readFile(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP))));
    Assert.isTrue(settings.diagnostics.text.startsWith("The runtime restored "), settings.diagnostics.text);
  }

  @TestMethod
  @TestData(1, true)
  @TestData(1, false)
  @TestData(2, true)
  @TestData(2, false)
  @TestData(3, true)
  @TestData(3, false)
  @TestData(4, true)
  @TestData(4, false)
  @TestData(5, true)
  @TestData(5, false)
  @TestData(6, true)
  @TestData(6, false)
  @TestData(7, true)
  @TestData(7, false)
  @TestData(8, true)
  @TestData(8, false)
  public async finishesAtTheNextStartWhenTheAppEndsAroundAnyStep(step: number, isTaken: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, step, isTaken);
    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isNull(failure);
    Assert.areEqual("restored", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  @TestData(1)
  @TestData(2)
  @TestData(3)
  @TestData(4)
  @TestData(5)
  @TestData(6)
  @TestData(7)
  public async checksTheCopyAgainAtTheNextStartAndPutsTheDatabaseBackWhenItFails(step: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, step, true);
    const failure = await DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, "row 1 missing")
      .runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  @TestData(1, "untouched")
  @TestData(2, "closed, then restored")
  @TestData(3, "untouched")
  @TestData(4, "untouched")
  @TestData(5, "untouched")
  @TestData(6, "closed, then restored")
  @TestData(7, "untouched")
  @TestData(8, "closed, then restored")
  public async endsWithOneWholeDatabaseWhenAnyStepFails(step: number, expected: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    let steps = 0;
    const renamer = new FileRenamer((from, to) => ++steps === step ? Promise.reject(new Error("The step failed.")) : rename(from, to));

    const found = await DatabaseRestoreTests.runTwiceAsync(directory, settings, DatabaseRestoreTests.create(directory, settings, renamer));

    Assert.areEqual(expected, found);
  }

  @TestMethod
  @TestData(1, "untouched")
  @TestData(2, "closed, then restored")
  @TestData(3, "untouched")
  @TestData(4, "untouched")
  @TestData(5, "closed, then restored")
  @TestData(6, "untouched")
  @TestData(7, "closed, then restored")
  @TestData(8, "restored")
  public async endsWithOneWholeDatabaseWhenAFlushFails(flush: number, expected: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    let flushes = 0;
    const restore = DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, null,
      () => ++flushes === flush ? Promise.reject(new Error("The drive refused.")) : Promise.resolve());

    const found = await DatabaseRestoreTests.runTwiceAsync(directory, settings, restore);

    Assert.areEqual(expected, found);
  }

  @TestMethod
  @TestData(1, "closed, then untouched")
  @TestData(2, "closed, then restored")
  @TestData(3, "closed, then untouched")
  @TestData(4, "closed, then untouched")
  @TestData(5, "closed, then restored")
  @TestData(6, "closed, then restored")
  @TestData(7, "closed, then restored")
  public async endsWithOneWholeDatabaseWhenTheDriveRefusesEveryFlushFromOneOn(flush: number, expected: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    let flushes = 0;
    const restore = DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, null,
      () => ++flushes >= flush ? Promise.reject(new Error("The drive refused.")) : Promise.resolve());

    const found = await DatabaseRestoreTests.runTwiceAsync(directory, settings, restore);

    Assert.areEqual(expected, found);
  }

  @TestMethod
  @TestData(8, false, "restored")
  @TestData(8, true, "untouched")
  @TestData(9, false, "untouched")
  @TestData(9, true, "untouched")
  @TestData(10, false, "untouched")
  @TestData(10, true, "untouched")
  @TestData(11, false, "untouched")
  @TestData(11, true, "untouched")
  @TestData(12, false, "untouched")
  @TestData(12, true, "untouched")
  public async goesOnPuttingTheDatabaseBackWhenTheAppEndsMeanwhile(step: number, isTaken: boolean, expected: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, step, isTaken, 7);
    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.areEqual(expected, await DatabaseRestoreTests.describeWholeAsync(directory));
    Assert.areEqual(expected === "untouched" && !(step === 12 && isTaken), failure instanceof RestoreUnfinishedException);
  }

  @TestMethod
  public async putsTheDatabaseBackThoughAnotherProgramLeftAFileInItsFolder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const aside = DatabaseRestoreTests.locateAside(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, 6, true);
    await writeFile(path.join(aside, "view.settings"), "columns");
    const failure = await DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, "row 1 missing")
      .runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("view.settings", (await readdir(aside)).join());
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(aside)));
  }

  @TestMethod
  @TestData("", "damaged")
  @TestData("-wal", "log of another program")
  public async leavesAFileItDidNotMakeAtTheDatabasesPlaceAndStaysClosed(suffix: string, content: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    await DatabaseRestoreTests.requestAsync(directory);
    await DatabaseRestoreTests.endAtAsync(directory, settings, 7, true);
    if (suffix.length > 0)
      await writeFile(`${file}${suffix}`, content);
    else {
      await rm(file);
      await copyFile(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP), file);
    }
    const before = await readFile(`${file}${suffix}`);

    await Assert.throwsAsync(() => DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS), RestoreUnfinishedException);

    Assert.isTrue(before.equals(await readFile(`${file}${suffix}`)));
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(DatabaseRestoreTests.locateAside(directory)));
  }

  @TestMethod
  @TestData("empty")
  @TestData("without its mark")
  public async neverUsesACopyLeftByAnEarlierStartThatIsNotTheOneItMade(kind: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const restoring = `${directory.locateModuleDatabase("notes")}-restoring`;
    await DatabaseRestoreTests.requestAsync(directory);
    await DatabaseRestoreTests.endAtAsync(directory, settings, 2, true);
    if (kind === "empty")
      await writeFile(restoring, String.empty);
    else
      await copyFile(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP), restoring);

    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  @TestData("notes.sqlite")
  @TestData("notes.sqlite-shm")
  @TestData("notes.sqlite-restoring")
  public async putsTheDatabaseBackWhenAFileCannotBeMoved(held: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const renamer = new FileRenamer((from, to) => path.basename(from) === held ? Promise.reject(new Error(`${held} is held.`)) : rename(from, to));

    const failure = await DatabaseRestoreTests.create(directory, settings, renamer).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.areEqual(`Error: ${held} is held.`, String(failure));
    Assert.areEqual(DatabaseRestoreTests.UNTOUCHED, await DatabaseRestoreTests.listAsync(directory));
    Assert.areEqual("damaged", await readFile(directory.locateModuleDatabase("notes"), "utf8"));
    Assert.isTrue(settings.diagnostics.text.startsWith("The runtime could not restore "), settings.diagnostics.text);
  }

  @TestMethod
  public async keepsTheRequestWhenTheDatabaseCannotBePutBackAndPutsItBackAtTheNextStart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const aside = DatabaseRestoreTests.locateAside(directory);
    const renamer = new FileRenamer((from, to) => path.dirname(from) === aside || from.endsWith("-wal") ? Promise.reject(new Error("held")) : rename(from, to));

    await Assert.throwsAsync(() => DatabaseRestoreTests.create(directory, settings, renamer).runAsync(DatabaseRestoreTests.MIGRATIONS), RestoreUnfinishedException);
    const text = settings.diagnostics.text;
    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isTrue(text.startsWith("The runtime could not put "), text);
    Assert.isTrue(failure instanceof RestoreUnfinishedException, String(failure));
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  @TestData("the copy fails its check")
  @TestData("the backup is gone")
  @TestData("the backup is empty")
  @TestData("the backup has no migrations")
  @TestData("a newer version made the backup")
  public async leavesTheDatabaseAsItIsWhenTheBackupCannotBeUsed(why: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    if (why === "the backup is gone")
      await rm(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP));
    if (why === "the backup is empty")
      await writeFile(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP), String.empty);
    if (why === "the backup has no migrations")
      DatabaseRestoreTests.runOn(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP), "DELETE FROM migration_history");
    const migrations = why === "a newer version made the backup" ? [] : DatabaseRestoreTests.MIGRATIONS;

    const failure = await DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal,
      why === "the copy fails its check" ? "row 1 missing" : null).runAsync(migrations);

    Assert.isTrue(failure instanceof Error, why);
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  public async neverLeavesAModuleWithoutADatabaseWhenTheRestoreFailsAndNoneWasThere(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    for (const suffix of [String.empty, "-wal", "-shm"])
      await rm(`${directory.locateModuleDatabase("notes")}${suffix}`);

    await Assert.throwsAsync(() => DatabaseRestoreTests.create(directory, settings, new FileRenamer(),
      new AbortController().signal, "row 1 missing").runAsync(DatabaseRestoreTests.MIGRATIONS), RestoreUnfinishedException);

    Assert.areEqual("notes.sqlite-restore", await DatabaseRestoreTests.listAsync(directory));
  }

  @TestMethod
  @TestData("the restore works", null, false)
  @TestData("the restore fails", "row 1 missing", true)
  public async letsAHeldBackupGoOnlyOnceItIsRestored(name: string, problem: string | null, isHeld: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const mark = path.join(directory.backupsFolder, `${DatabaseRestoreTests.BACKUP}-held`);
    await writeFile(mark, "\n20261002T080000Z unknown\n");

    await DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, problem).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.areEqual(isHeld, existsSync(mark), name);
  }

  @TestMethod
  public async restoresAlsoWhenItCannotLetTheHeldBackupGo(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    await mkdir(path.join(directory.backupsFolder, `${DatabaseRestoreTests.BACKUP}-held`));

    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isNull(failure);
    Assert.areEqual("restored", await DatabaseRestoreTests.describeWholeAsync(directory));
    Assert.isTrue(settings.diagnostics.text.includes("is still marked as kept, because its mark could not be removed: "), settings.diagnostics.text);
  }

  @TestMethod
  public async neverMovesOverAFileThatIsAlreadyAside(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    await mkdir(DatabaseRestoreTests.locateAside(directory));
    await writeFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite-wal"), "earlier");

    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isTrue(failure instanceof Error);
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(directory.locateModuleDatabase("notes"))));
    Assert.areEqual("earlier", await readFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite-wal"), "utf8"));
  }

  @TestMethod
  @TestData("")
  @TestData("notes-daily-20261001T080000Z.sqlite\n")
  @TestData("notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nnowhere\n")
  @TestData("../notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nAsked\n")
  public async keepsTheModuleClosedOverARequestItCannotReadUntilANewOneIsMade(text: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await writeFile(`${directory.locateModuleDatabase("notes")}-restore`, text);

    await Assert.throwsAsync(() => DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS), RestoreUnfinishedException);
    const left = await DatabaseRestoreTests.listAsync(directory);
    await DatabaseRestoreTests.requestAsync(directory);
    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.areEqual("notes.sqlite,notes.sqlite-restore,notes.sqlite-shm,notes.sqlite-wal", left);
    Assert.isNull(failure);
    Assert.areEqual(DatabaseRestoreTests.RESTORED, await DatabaseRestoreTests.listAsync(directory));
  }

  private static create(directory: DataDirectory, settings: SettingsFixture, renamer: FileRenamer = new FileRenamer(),
    signal: AbortSignal = new AbortController().signal, problem: string | null = null,
    flushFolderAsync?: (folder: string) => Promise<void>): DatabaseRestore {
    return new DatabaseRestore(directory.locateModuleDatabase("notes"), "notes", directory.backupsFolder, renamer, () => Promise.resolve(problem), signal,
      settings.diagnostics, flushFolderAsync);
  }

  private static async endAtAsync(directory: DataDirectory, settings: SettingsFixture, step: number, isTaken: boolean, failing: number = 0): Promise<void> {
    const ending = new AbortController();
    let steps = 0;
    const renamer = new FileRenamer(async (from, to) => {
      steps++;
      if (steps === failing)
        throw new Error("The step failed.");
      if (steps < step)
        return rename(from, to);
      if (steps === step && isTaken)
        await rename(from, to);
      ending.abort();
      throw new Error("The app ended.");
    });
    await Assert.throwsAsync(
      () => DatabaseRestoreTests.create(directory, settings, renamer, ending.signal).runAsync(DatabaseRestoreTests.MIGRATIONS), RestoreUnfinishedException);
  }

  private static async runTwiceAsync(directory: DataDirectory, settings: SettingsFixture, restore: DatabaseRestore): Promise<string> {
    let first = String.empty;
    try {
      await restore.runAsync(DatabaseRestoreTests.MIGRATIONS);
    }
    catch (error) {
      if (!(error instanceof RestoreUnfinishedException))
        throw error;
      first = "closed, then ";
      await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);
    }
    return `${first}${await DatabaseRestoreTests.describeWholeAsync(directory)}`;
  }

  private static async describeWholeAsync(directory: DataDirectory): Promise<string> {
    const list = await DatabaseRestoreTests.listAsync(directory);
    const isRestored = list === DatabaseRestoreTests.RESTORED;
    if (!isRestored && list !== DatabaseRestoreTests.UNTOUCHED)
      return list;
    const folder = isRestored ? DatabaseRestoreTests.locateAside(directory) : path.dirname(directory.locateModuleDatabase("notes"));
    const old = await DatabaseRestoreTests.readPairAsync(folder);
    if (old !== "damaged log")
      return old;
    if (!isRestored)
      return "untouched";
    const live = DatabaseRestoreTests.describe(directory);
    return live === "kept from 2026-10-01T08:00:00.000Z" ? "restored" : live;
  }

  private static async readPairAsync(folder: string): Promise<string> {
    return `${await readFile(path.join(folder, "notes.sqlite"), "utf8")} ${await readFile(path.join(folder, "notes.sqlite-wal"), "utf8")}`;
  }

  private static runOn(file: string, statement: string): void {
    const database = new DatabaseSync(file);
    database.exec(statement);
    database.close();
  }

  private static requestAsync(directory: DataDirectory): Promise<void> {
    return new RestoreRequest(DatabaseRestoreTests.BACKUP, DatabaseRestoreTests.STAMP).writeAsync(directory.locateModuleDatabase("notes"));
  }

  private static async prepareAsync(root: string): Promise<DataDirectory> {
    const directory = new DataDirectory(root);
    const file = directory.locateModuleDatabase("notes");
    await mkdir(path.dirname(file), { recursive: true });
    await mkdir(directory.backupsFolder, { recursive: true });
    await writeFile(file, "damaged");
    await writeFile(`${file}-wal`, "log");
    await writeFile(`${file}-shm`, "index");
    const backup = new DatabaseSync(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP));
    backup.exec("CREATE TABLE migration_history (position INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE) STRICT");
    backup.exec("INSERT INTO migration_history VALUES (1, 'create-items'); CREATE TABLE items (name TEXT); INSERT INTO items VALUES ('kept')");
    backup.close();
    return directory;
  }

  private static locateAside(directory: DataDirectory): string {
    return `${directory.locateModuleDatabase("notes")}-damaged-${DatabaseRestoreTests.STAMP}`;
  }

  private static async listAsync(directory: DataDirectory): Promise<string> {
    const names = await readdir(path.dirname(directory.locateModuleDatabase("notes")), { recursive: true });
    return names.map(t => t.replaceAll("\\", "/")).sort().join();
  }

  private static describe(directory: DataDirectory): string {
    const database = new DatabaseSync(directory.locateModuleDatabase("notes"), { readOnly: true });
    try {
      const item = database.prepare("SELECT name FROM items").get();
      const marks = database.prepare("SELECT backup_made_at FROM desktop_restored").all();
      return `${String(item?.["name"])} from ${marks.map(t => String(t["backup_made_at"])).join()}`;
    }
    finally {
      database.close();
    }
  }
}
