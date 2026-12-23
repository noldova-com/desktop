/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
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
  public async finishesAtTheNextStartWhenTheAppEndsAroundAnyMove(move: number, isMoved: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const ending = new AbortController();
    let moves = 0;
    const renamer = new FileRenamer(async (from, to) => {
      if (++moves !== move)
        return rename(from, to);
      if (isMoved)
        await rename(from, to);
      ending.abort();
      throw new Error("The app ended.");
    });

    const first = DatabaseRestoreTests.create(directory, settings, renamer, ending.signal).runAsync(DatabaseRestoreTests.MIGRATIONS);
    await Assert.throwsAsync(() => first, RestoreUnfinishedException);
    const failure = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isNull(failure);
    Assert.areEqual(DatabaseRestoreTests.RESTORED, await DatabaseRestoreTests.listAsync(directory));
    Assert.areEqual("kept from 2026-10-01T08:00:00.000Z", DatabaseRestoreTests.describe(directory));
    Assert.areEqual("damaged", await readFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite"), "utf8"));
  }

  @TestMethod
  @TestData(1)
  @TestData(4)
  public async checksTheCopyAgainAtTheNextStartAndPutsTheDatabaseBackWhenItFails(moves: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const ending = new AbortController();
    let done = 0;
    const renamer = new FileRenamer(async (from, to) => {
      if (++done > moves)
        throw new Error("The app ended.");
      await rename(from, to);
      if (done === moves)
        ending.abort();
    });

    const first = DatabaseRestoreTests.create(directory, settings, renamer, ending.signal).runAsync(DatabaseRestoreTests.MIGRATIONS);
    await Assert.throwsAsync(() => first, RestoreUnfinishedException);
    const failure = await DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, "row 1 missing")
      .runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual(DatabaseRestoreTests.UNTOUCHED, await DatabaseRestoreTests.listAsync(directory));
    Assert.areEqual("damaged", await readFile(directory.locateModuleDatabase("notes"), "utf8"));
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
  public async keepsTheRequestWhenTheDatabaseCannotBePutBackAndFinishesAtTheNextStart(): Promise<void> {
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
    Assert.isNull(failure);
    Assert.areEqual(DatabaseRestoreTests.RESTORED, await DatabaseRestoreTests.listAsync(directory));
  }

  @TestMethod
  @TestData("the copy fails its check")
  @TestData("the backup is gone")
  @TestData("a newer version made the backup")
  public async leavesTheDatabaseAsItIsWhenTheBackupCannotBeUsed(why: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    if (why === "the backup is gone")
      await rm(path.join(directory.backupsFolder, DatabaseRestoreTests.BACKUP));
    const migrations = why === "a newer version made the backup" ? [] : DatabaseRestoreTests.MIGRATIONS;

    const failure = await DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal,
      why === "the copy fails its check" ? "row 1 missing" : null).runAsync(migrations);

    Assert.isTrue(failure instanceof Error, why);
    Assert.areEqual(DatabaseRestoreTests.UNTOUCHED, await DatabaseRestoreTests.listAsync(directory));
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
  public async neverMovesOverAFileThatIsAlreadyAside(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    await mkdir(DatabaseRestoreTests.locateAside(directory));
    await writeFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite-wal"), "earlier");

    await Assert.throwsAsync(() => DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS), RestoreUnfinishedException);

    Assert.areEqual("earlier", await readFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite-wal"), "utf8"));
  }

  @TestMethod
  @TestData("")
  @TestData("notes-daily-20261001T080000Z.sqlite\n")
  @TestData("../notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\n")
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
    signal: AbortSignal = new AbortController().signal, problem: string | null = null): DatabaseRestore {
    return new DatabaseRestore(directory.locateModuleDatabase("notes"), "notes", directory.backupsFolder, renamer, () => Promise.resolve(problem), signal,
      settings.diagnostics);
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
