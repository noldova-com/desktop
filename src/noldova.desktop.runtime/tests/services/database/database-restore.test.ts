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
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, Migration } from "@noldova/desktop.runtime";

import { BackupVerificationException } from "../../../src/exceptions/backup-verification.exception.js";
import { RestoreUnfinishedException } from "../../../src/exceptions/restore-unfinished.exception.js";
import { DatabaseRestore } from "../../../src/services/database/database-restore.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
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
  private static readonly STEPS: ReadonlyMap<string, number> = new Map([
    ["Moving", 1], ["Moving, the database moved", 2], ["Moving, all moved", 4], ["Placing", 5], ["Placing, the copy placed", 6], ["Done", 7],
    ["Returning", 7], ["Returning, the log back", 9], ["Returning, all back", 10]
  ]);
  private static readonly UNTOUCHED: string = "notes.sqlite,notes.sqlite-shm,notes.sqlite-wal";

  @TestMethod
  public async doesNothingWithoutARequest(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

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

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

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
  public async finishesAtTheNextStartWhenTheAppEndsAroundAnyStep(step: number, isTaken: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, step, isTaken);
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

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
  public async checksTheCopyAgainAtTheNextStartAndPutsTheDatabaseBackWhenItFails(step: number): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, step, true);
    const failure = await DatabaseRestoreTests.runAsync(
      DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, "row 1 missing"));

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  @TestData(1, "closed, then restored")
  @TestData(2, "untouched")
  @TestData(3, "untouched")
  @TestData(4, "untouched")
  @TestData(5, "closed, then restored")
  @TestData(6, "untouched")
  @TestData(7, "closed, then restored")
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
  @TestData(2, "untouched")
  @TestData(3, "closed, then restored")
  @TestData(4, "untouched")
  @TestData(5, "untouched")
  @TestData(6, "closed, then restored")
  @TestData(7, "untouched")
  @TestData(8, "closed, then restored")
  @TestData(9, "restored")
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
  @TestData(2, "closed, then untouched")
  @TestData(3, "closed, then restored")
  @TestData(4, "closed, then untouched")
  @TestData(5, "closed, then untouched")
  @TestData(6, "closed, then restored")
  @TestData(7, "closed, then restored")
  @TestData(8, "closed, then restored")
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
  @TestData(7, false, "restored")
  @TestData(7, true, "untouched")
  @TestData(8, false, "untouched")
  @TestData(8, true, "untouched")
  @TestData(9, false, "untouched")
  @TestData(9, true, "untouched")
  @TestData(10, false, "untouched")
  @TestData(10, true, "untouched")
  @TestData(11, false, "untouched")
  @TestData(11, true, "untouched")
  public async goesOnPuttingTheDatabaseBackWhenTheAppEndsMeanwhile(step: number, isTaken: boolean, expected: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, step, isTaken, 6);
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.areEqual(expected, await DatabaseRestoreTests.describeWholeAsync(directory));
    Assert.areEqual(expected === "untouched" && !(step === 11 && isTaken), failure instanceof RestoreUnfinishedException);
  }

  @TestMethod
  public async putsTheDatabaseBackThoughAnotherProgramLeftAFileInItsFolder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const aside = DatabaseRestoreTests.locateAside(directory);

    await DatabaseRestoreTests.endAtAsync(directory, settings, 5, true);
    await writeFile(path.join(aside, "view.settings"), "columns");
    const failure = await DatabaseRestoreTests.runAsync(
      DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, "row 1 missing"));

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("view.settings", (await readdir(aside)).join());
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(aside)));
  }

  @TestMethod
  @TestData("notes.sqlite")
  @TestData("notes.sqlite-shm")
  @TestData("notes.sqlite-restoring-20261002T080000Z")
  public async putsTheDatabaseBackWhenAFileCannotBeMoved(held: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const renamer = new FileRenamer((from, to) => path.basename(from) === held ? Promise.reject(new Error(`${held} is held.`)) : rename(from, to));

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, renamer));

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

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, renamer)), RestoreUnfinishedException);
    const text = settings.diagnostics.text;
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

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

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal,
      why === "the copy fails its check" ? "row 1 missing" : null), migrations);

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

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, new FileRenamer(),
      new AbortController().signal, "row 1 missing")), RestoreUnfinishedException);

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

    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, problem));

    Assert.areEqual(isHeld, existsSync(mark), name);
  }

  @TestMethod
  public async restoresAlsoWhenItCannotLetTheHeldBackupGo(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    await mkdir(path.join(directory.backupsFolder, `${DatabaseRestoreTests.BACKUP}-held`));

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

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

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.isTrue(failure instanceof Error);
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(directory.locateModuleDatabase("notes"))));
    Assert.areEqual("earlier", await readFile(path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite-wal"), "utf8"));
  }

  @TestMethod
  @TestData("")
  @TestData("notes-daily-20261001T080000Z.sqlite\n")
  @TestData("notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nnowhere\n")
  @TestData("notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nMoving\n")
  @TestData("../notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nAsked\n")
  public async keepsTheModuleClosedOverARequestItCannotReadUntilANewOneIsMade(text: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await writeFile(`${directory.locateModuleDatabase("notes")}-restore`, text);

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings)), RestoreUnfinishedException);
    const left = await DatabaseRestoreTests.listAsync(directory);
    await DatabaseRestoreTests.requestAsync(directory);
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.areEqual("notes.sqlite,notes.sqlite-restore,notes.sqlite-shm,notes.sqlite-wal", left);
    Assert.isNull(failure);
    Assert.areEqual(DatabaseRestoreTests.RESTORED, await DatabaseRestoreTests.listAsync(directory));
  }

  @TestMethod
  @TestData("Asked", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Asked", "the database", "live=backup damaged=theirs damaged-wal=log")
  @TestData("Asked", "its log", "live=backup damaged=old damaged-wal=theirs")
  @TestData("Asked", "half a copy", "live=backup damaged=old damaged-wal=log")
  @TestData("Asked", "half a new request", "live=backup damaged=old damaged-wal=log")
  @TestData("Moving", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Moving", "the database", "live=backup damaged=theirs damaged-wal=log")
  @TestData("Moving", "its log", "live=backup damaged=old damaged-wal=theirs")
  @TestData("Moving", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Moving", "half a new request", "live=backup damaged=old damaged-wal=log")
  @TestData("Moving, the database moved", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Moving, the database moved", "the database", "live=backup damaged=old damaged-wal=log found=theirs")
  @TestData("Moving, the database moved", "its log", "live=backup damaged=old damaged-wal=theirs")
  @TestData("Moving, the database moved", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Moving, all moved", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Moving, all moved", "the database", "live=backup damaged=old damaged-wal=log found=theirs")
  @TestData("Moving, all moved", "its log", "live=backup damaged=old damaged-wal=log found-wal=theirs")
  @TestData("Moving, all moved", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Moving, all moved", "both", "live=backup damaged=old damaged-wal=log found=theirs found-wal=theirs")
  @TestData("Moving, all moved", "half a new request", "live=backup damaged=old damaged-wal=log")
  @TestData("Placing", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Placing", "the database", "live=backup damaged=old damaged-wal=log found=theirs")
  @TestData("Placing", "its log", "live=backup damaged=old damaged-wal=log found-wal=theirs")
  @TestData("Placing", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Placing", "both", "live=backup damaged=old damaged-wal=log found=theirs found-wal=theirs")
  @TestData("Placing", "half a new request", "live=backup damaged=old damaged-wal=log")
  @TestData("Placing, the copy placed", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Placing, the copy placed", "the database", "live=old live-wal=log found=theirs")
  @TestData("Placing, the copy placed", "an edit of the database", "live=old live-wal=log found=edited")
  @TestData("Placing, the copy placed", "its log", "live=backup damaged=old damaged-wal=log found-wal=theirs")
  @TestData("Placing, the copy placed", "the copy", "live=backup damaged=old damaged-wal=log found-copy=theirs")
  @TestData("Placing, the copy placed", "both", "live=old live-wal=log found=theirs found-wal=theirs")
  @TestData("Returning", "nothing", "live=old live-wal=log")
  @TestData("Returning", "the database", "live=old live-wal=log found=theirs")
  @TestData("Returning", "its log", "live=old live-wal=log found-wal=theirs")
  @TestData("Returning", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Returning, the log back", "nothing", "live=old live-wal=log")
  @TestData("Returning, the log back", "the database", "live=old live-wal=log found=theirs")
  @TestData("Returning, the log back", "its log", "live=old live-wal=theirs")
  @TestData("Returning, the log back", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Returning, all back", "nothing", "live=old live-wal=log")
  @TestData("Returning, all back", "the database", "live=theirs live-wal=log")
  @TestData("Returning, all back", "its log", "live=old live-wal=theirs")
  @TestData("Returning, all back", "the copy", "live=old live-wal=log found-copy=theirs")
  @TestData("Done", "nothing", "live=backup damaged=old damaged-wal=log")
  @TestData("Done", "the database", "live=theirs damaged=old damaged-wal=log")
  @TestData("Done", "its log", "live=backup live-wal=theirs damaged=old damaged-wal=log")
  @TestData("Done", "the copy", "live=backup damaged=old damaged-wal=log found-copy=theirs")
  public async keepsEveryFileSomeoneElsePutThereInEveryState(state: string, change: string, expected: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.reachAsync(directory, settings, state);
    await DatabaseRestoreTests.changeAsync(directory, change);

    const restore = DatabaseRestoreTests.create(directory, settings);
    const outcome = await restore.runAsync(DatabaseRestoreTests.MIGRATIONS);
    await restore.finishAsync();
    const found = await DatabaseRestoreTests.describeFilesAsync(directory);
    const later = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.areEqual(expected, found);
    Assert.isNull(later);
    Assert.areEqual(expected, await DatabaseRestoreTests.describeFilesAsync(directory));
    Assert.areEqual(expected.includes("found") ? `${directory.locateModuleDatabase("notes")}-found-${DatabaseRestoreTests.STAMP}` : String.empty,
      outcome.foundFolders.join());
    Assert.areEqual(expected.includes("found"), settings.diagnostics.text.includes("found files it did not make"));
  }

  @TestMethod
  @TestData("Asked")
  @TestData("Moving")
  @TestData("Moving, the database moved")
  @TestData("Moving, all moved")
  @TestData("Placing")
  @TestData("Placing, the copy placed")
  @TestData("Returning")
  @TestData("Returning, the log back")
  @TestData("Returning, all back")
  @TestData("Done")
  public async touchesNothingInAnyStateWhenItCannotReadTheRequest(state: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.reachAsync(directory, settings, state);
    await writeFile(`${directory.locateModuleDatabase("notes")}-restore`, "notes-daily");
    const before = await DatabaseRestoreTests.listAsync(directory);
    const files = await DatabaseRestoreTests.describeFilesAsync(directory);

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings)), RestoreUnfinishedException);

    Assert.areEqual(before, await DatabaseRestoreTests.listAsync(directory));
    Assert.areEqual(files, await DatabaseRestoreTests.describeFilesAsync(directory));
  }

  @TestMethod
  @TestData("without a history")
  @TestData("with a newer history")
  @TestData("that can't be read")
  @TestData("made from the same backup")
  public async neverTakesADatabaseAPersonPutInPlaceForItsOwn(kind: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    await DatabaseRestoreTests.reachAsync(directory, settings, "Placing, the copy placed");
    const theirs = path.join(folder.path, "theirs.sqlite");
    if (kind === "that can't be read")
      await writeFile(theirs, "SQLite format 3 but no database");
    else if (kind === "without a history")
      DatabaseRestoreTests.runOn(theirs, "CREATE TABLE items (name TEXT); INSERT INTO items VALUES ('theirs')");
    else {
      await copyFile(file, theirs);
      if (kind === "with a newer history")
        DatabaseRestoreTests.runOn(theirs, "INSERT INTO migration_history VALUES (2, 'add-colors')");
    }
    const bytes = await readFile(theirs);
    await rm(file);
    await rename(theirs, file);

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));
    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.isTrue(failure instanceof Error, kind);
    Assert.isTrue(bytes.equals(await readFile(path.join(`${file}-found-${DatabaseRestoreTests.STAMP}`, "notes.sqlite"))));
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(file)));
  }

  @TestMethod
  public async putsASecondFileItDidNotMakeInAFolderOfItsOwn(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    await DatabaseRestoreTests.reachAsync(directory, settings, "Placing");
    await mkdir(`${file}-found-${DatabaseRestoreTests.STAMP}`);
    await writeFile(path.join(`${file}-found-${DatabaseRestoreTests.STAMP}`, "notes.sqlite"), "first");
    await writeFile(file, "second");

    const outcome = await DatabaseRestoreTests.create(directory, settings).runAsync(DatabaseRestoreTests.MIGRATIONS);

    Assert.areEqual([String.empty, "-2"].map(t => `${file}-found-${DatabaseRestoreTests.STAMP}${t}`).join(), outcome.foundFolders.join());
    Assert.areEqual("first", await readFile(path.join(`${file}-found-${DatabaseRestoreTests.STAMP}`, "notes.sqlite"), "utf8"));
    Assert.areEqual("second", await readFile(path.join(`${file}-found-${DatabaseRestoreTests.STAMP}-2`, "notes.sqlite"), "utf8"));
  }

  @TestMethod
  public async keepsBothFilesWhenOneAppearsWhereItIsAboutToMoveAnother(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const file = directory.locateModuleDatabase("notes");
    const renamer = new FileRenamer(async (from, to) => {
      await rename(from, to);
      if (from === file)
        await writeFile(`${to}-wal`, "theirs");
    });

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, renamer)), RestoreUnfinishedException);
    const closed = await DatabaseRestoreTests.describeFilesAsync(directory);
    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.areEqual("live-wal=log damaged=old damaged-wal=theirs copy=backup", closed);
    Assert.areEqual("live=backup damaged=old damaged-wal=theirs found-wal=log", await DatabaseRestoreTests.describeFilesAsync(directory));
  }

  @TestMethod
  public async setsAsideACopyItDidNotMakeBeforeItTakesItsOwnBack(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.reachAsync(directory, settings, "Placing, the copy placed");
    await DatabaseRestoreTests.changeAsync(directory, "the copy");

    const failure = await DatabaseRestoreTests.runAsync(
      DatabaseRestoreTests.create(directory, settings, new FileRenamer(), new AbortController().signal, "row 1 missing"));

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("live=old live-wal=log found-copy=theirs", await DatabaseRestoreTests.describeFilesAsync(directory));
  }

  @TestMethod
  public async leavesTheDatabaseAsItIsWhenTheBackupsProtectionCannotBeFlushed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const flushFile = FileFlush.flushAsync.bind(FileFlush);
    const flush = mock.method(FileFlush, "flushAsync", (file: string) =>
      file.endsWith("-restored") ? Promise.reject(new Error("The drive refused.")) : flushFile(file));

    let failure: unknown;
    try {
      failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));
    }
    finally {
      flush.mock.restore();
    }

    Assert.areEqual("Error: The drive refused.", String(failure));
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  public async protectsTheBackupOnTheDriveBeforeItMovesAnything(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const marker = path.join(directory.backupsFolder, `${DatabaseRestoreTests.BACKUP}-restored`);
    const steps: string[] = [];
    const renamer = new FileRenamer((from, to) => {
      steps.push(`rename ${path.basename(from)}`);
      return rename(from, to);
    });
    const restore = DatabaseRestoreTests.create(directory, settings, renamer, new AbortController().signal, null, async flushed => {
      steps.push(`flush ${path.basename(flushed)} ${flushed === directory.backupsFolder ? await readFile(marker, "utf8") : String.empty}`.trim());
    });

    await DatabaseRestoreTests.runAsync(restore);

    const modules = path.basename(path.dirname(directory.locateModuleDatabase("notes")));
    const expected = [`flush ${path.basename(directory.backupsFolder)} ${DatabaseRestoreTests.STAMP}`, `flush ${modules}`, "rename notes.sqlite-restore.tmp"];
    Assert.areEqual(expected.join(), steps.slice(0, 3).join());
  }

  @TestMethod
  public async keepsTheRequestUntilWhatItLeftCanBeRemoved(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    await DatabaseRestoreTests.reachAsync(directory, settings, "Done");
    await writeFile(`${file}-restoring-${DatabaseRestoreTests.STAMP}`, "theirs");
    const renamer = new FileRenamer(() => Promise.reject(new Error("The file is held.")));

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, renamer));
    const isKept = existsSync(`${file}-restore`);
    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.isNull(failure);
    Assert.isTrue(isKept);
    Assert.isFalse(existsSync(`${file}-restore`));
    Assert.isTrue(settings.diagnostics.text.includes("could not remove what a restore of "), settings.diagnostics.text);
  }

  private static create(directory: DataDirectory, settings: SettingsFixture, renamer: FileRenamer = new FileRenamer(),
    signal: AbortSignal = new AbortController().signal, problem: string | null = null,
    flushFolderAsync?: (folder: string) => Promise<void>): DatabaseRestore {
    return new DatabaseRestore(directory.locateModuleDatabase("notes"), "notes", directory.backupsFolder, renamer, () => Promise.resolve(problem), signal,
      settings.diagnostics, flushFolderAsync);
  }

  private static async runAsync(restore: DatabaseRestore, migrations: readonly Migration[] = DatabaseRestoreTests.MIGRATIONS): Promise<unknown> {
    const outcome = await restore.runAsync(migrations);
    await restore.finishAsync();
    return outcome.failure;
  }

  private static async reachAsync(directory: DataDirectory, settings: SettingsFixture, state: string): Promise<void> {
    await DatabaseRestoreTests.requestAsync(directory);
    const step = DatabaseRestoreTests.STEPS.get(state) ?? 0;
    if (step > 0)
      await DatabaseRestoreTests.endAtAsync(directory, settings, step, true, state.startsWith("Returning") ? 6 : 0);
  }

  private static async changeAsync(directory: DataDirectory, change: string): Promise<void> {
    const file = directory.locateModuleDatabase("notes");
    const copy = `${file}-restoring-${DatabaseRestoreTests.STAMP}`;
    if (change === "the database" || change === "both")
      await writeFile(file, "theirs");
    if (change === "its log" || change === "both")
      await writeFile(`${file}-wal`, "theirs");
    if (change === "the copy")
      await writeFile(copy, "theirs");
    if (change === "half a copy")
      for (const suffix of [String.empty, "-journal"])
        await writeFile(`${copy}${suffix}`, "half");
    if (change === "half a new request")
      await writeFile(`${file}-restore.tmp`, "notes-daily");
    if (change === "an edit of the database")
      DatabaseRestoreTests.runOn(file, "INSERT INTO items VALUES ('edited')");
  }

  private static async describeFilesAsync(directory: DataDirectory): Promise<string> {
    const file = directory.locateModuleDatabase("notes");
    const places = new Map([
      [file, "live"], [path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite"), "damaged"],
      [path.join(`${file}-found-${DatabaseRestoreTests.STAMP}`, "notes.sqlite"), "found"],
      [path.join(`${file}-found-${DatabaseRestoreTests.STAMP}`, `notes.sqlite-restoring-${DatabaseRestoreTests.STAMP}`), "found-copy"],
      [`${file}-restoring-${DatabaseRestoreTests.STAMP}`, "copy"]
    ]);
    const found: string[] = [];
    for (const [place, name] of places)
      for (const suffix of [String.empty, "-wal", "-journal"]) {
        if (existsSync(`${place}${suffix}`))
          found.push(`${name}${suffix}=${DatabaseRestoreTests.nameContent(await readFile(`${place}${suffix}`, "latin1"))}`);
      }
    return found.join(" ");
  }

  private static nameContent(text: string): string {
    if (text.startsWith("SQLite format 3"))
      return text.includes("edited") ? "edited" : "backup";
    return text === "damaged" ? "old" : text;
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
      () => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, renamer, ending.signal)), RestoreUnfinishedException);
  }

  private static async runTwiceAsync(directory: DataDirectory, settings: SettingsFixture, restore: DatabaseRestore): Promise<string> {
    let first = String.empty;
    try {
      await DatabaseRestoreTests.runAsync(restore);
    }
    catch (error) {
      if (!(error instanceof RestoreUnfinishedException))
        throw error;
      first = "closed, then ";
      await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));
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
