/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, Migration } from "@noldova/desktop.runtime";

import { BackupVerificationException } from "../../../src/exceptions/backup-verification.exception.js";
import { RestoreUnfinishedException } from "../../../src/exceptions/restore-unfinished.exception.js";
import { DatabaseRestore } from "../../../src/services/database/database-restore.js";
import { RestoreDrive } from "../../../src/services/database/restore-drive.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { RestoreSource } from "../../../src/services/database/restore-source.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { SteppingRestoreDriveFixture } from "../../fixtures/stepping-restore-drive.fixture.js";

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
  @TestData(false)
  @TestData(true)
  public async endsWithOneWholeDatabaseWhereverTheAppEndsOrAStepFails(isEnd: boolean): Promise<void> {
    const seen = new Set<string>();
    let last = 0;
    for (let isReached = true; isReached;) {
      const failing = ++last;
      await using settings = await SettingsFixture.createAsync();
      await using folder = await TemporaryFolderFixture.createAsync();
      const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
      await DatabaseRestoreTests.requestAsync(directory);
      const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture(step =>
        (isEnd ? step >= failing : step === failing) ? Promise.reject(new Error("The step failed.")) : Promise.resolve());

      await DatabaseRestoreTests.tryAsync(DatabaseRestoreTests.create(directory, settings, drive));
      isReached = drive.steps.length >= failing;
      await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

      const isUnproven = drive.steps.at(failing - 2) === `create notes.sqlite-restoring-${DatabaseRestoreTests.STAMP}`;
      const found = `notes.sqlite-found-${DatabaseRestoreTests.STAMP}`;
      const whole = await DatabaseRestoreTests.describeWholeAsync(directory, isUnproven ? `,${found},${found}/notes.sqlite` : String.empty);
      Assert.isTrue(["restored", "untouched"].includes(whole), `${failing} ${drive.steps.at(failing - 1) ?? String.empty}: ${whole}`);
      seen.add(whole);
    }

    Assert.isTrue(last > 20, String(last));
    Assert.areEqual(isEnd ? "restored" : "restored,untouched", [...seen].sort().join());
  }

  @TestMethod
  public async checksTheCopyAgainAtTheNextStartAndPutsTheDatabaseBackWhenItFails(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);

    await DatabaseRestoreTests.endBeforeAsync(directory, settings, "link notes.sqlite-restoring-20261002T080000Z");
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, new RestoreDrive(), "row 1 missing"));

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
    Assert.isTrue(settings.diagnostics.text.includes("The runtime could not restore "), settings.diagnostics.text);
  }

  @TestMethod
  public async neverOpensTheOldDatabaseWithAnotherDatabasesLog(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    for (const suffix of [String.empty, "-wal", "-shm"])
      await rm(`${file}${suffix}`);
    await DatabaseRestoreTests.writePairAsync(path.join(folder.path, "old.sqlite"), file, "ours");
    await DatabaseRestoreTests.requestAsync(directory);
    const isFailing = (name: string): boolean => name === "link notes.sqlite-restoring-20261002T080000Z";
    let isReturning = false;
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture((_step: number, name: string): Promise<void> => {
      const isFirst = !isReturning && isFailing(name);
      isReturning ||= isFirst;
      const isEnd = isReturning && drive.steps.filter(t => t === "link notes.sqlite").length === 2;
      return isFirst || isEnd ? Promise.reject(new Error("The step failed.")) : Promise.resolve();
    });

    await DatabaseRestoreTests.tryAsync(DatabaseRestoreTests.create(directory, settings, drive));
    const left = await DatabaseRestoreTests.listAsync(directory);
    await rm(`${file}-wal`);
    await DatabaseRestoreTests.writePairAsync(path.join(folder.path, "theirs.sqlite"), file, "theirs");
    await DatabaseRestoreTests.tryAsync(DatabaseRestoreTests.create(directory, settings));
    const outcome = await DatabaseRestoreTests.create(directory, settings).runAsync();
    const items = DatabaseRestoreTests.readItems(file);
    const found = DatabaseRestoreTests.readItems(path.join(String(outcome.foundFolders[0]), "notes.sqlite"));

    Assert.isTrue(left.includes("notes.sqlite-wal") && left.includes("-damaged-20261002T080000Z/notes.sqlite"), left);
    Assert.areEqual("theirs first,theirs second", found);
    Assert.areEqual("kept", items);
  }

  @TestMethod
  public async putsTheDatabaseBackWhenTheCopyDisappearsAfterItsCheck(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture(async (_step, name) => {
      if (name === "link notes.sqlite-shm" && drive.steps.filter(t => t === name).length === 1)
        await rm(`${directory.locateModuleDatabase("notes")}-restoring-${DatabaseRestoreTests.STAMP}`);
    });

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, drive));

    Assert.areEqual("The database in place is not the one this restore put there.", failure instanceof Error ? failure.message : String.empty);
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  public async leavesTheDatabaseAsItIsWhenTheCopyDisappearsDuringItsCheck(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const file = directory.locateModuleDatabase("notes");
    const source = new RestoreSource("notes", directory.backupsFolder, path.dirname(file), DatabaseRestoreTests.MIGRATIONS, async copy => {
      await rm(copy);
      return null;
    });

    const failure = await DatabaseRestoreTests.runAsync(new DatabaseRestore(file, source, new AbortController().signal, settings.diagnostics));

    Assert.areEqual("The copy changed after this restore made it.", failure instanceof Error ? failure.message : String.empty);
    Assert.areEqual("untouched", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  @TestData("changed")
  @TestData("emptied")
  public async keepsACopyThatWasChangedDuringItsCheckAndDoesNotUseIt(how: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const file = directory.locateModuleDatabase("notes");
    let changed = Buffer.alloc(0);
    const source = new RestoreSource("notes", directory.backupsFolder, path.dirname(file), DatabaseRestoreTests.MIGRATIONS, async copy => {
      changed = how === "emptied" ? Buffer.alloc(0) : (await readFile(copy)).fill(7, 5000, 5100);
      await writeFile(copy, changed);
      const later = new Date(Date.now() + 60_000);
      await utimes(copy, later, later);
      return null;
    });

    const failure = await DatabaseRestoreTests.runAsync(new DatabaseRestore(file, source, new AbortController().signal, settings.diagnostics));

    const found = `notes.sqlite-found-${DatabaseRestoreTests.STAMP}`;
    Assert.areEqual("The copy changed after this restore made it.", failure instanceof Error ? failure.message : String.empty);
    Assert.areEqual([...DatabaseRestoreTests.UNTOUCHED.split(","), found, `${found}/notes.sqlite`].sort().join(),
      await DatabaseRestoreTests.listAsync(directory));
    Assert.isTrue(changed.equals(await readFile(path.join(path.dirname(file), found, "notes.sqlite"))));
  }

  @TestMethod
  public async keepsTheDatabaseWhenAnotherFileTakesItsNewNameBeforeTheOldOneGoes(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const target = path.join(DatabaseRestoreTests.locateAside(directory), "notes.sqlite");
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture(async (_step, name) => {
      if (name !== "remove notes.sqlite" || drive.steps.filter(t => t === name).length > 1)
        return;
      await rm(target);
      await writeFile(target, "theirs");
    });

    const restore = DatabaseRestoreTests.create(directory, settings, drive);
    const outcome = await restore.runAsync();
    await restore.finishAsync();

    Assert.isTrue(outcome.failure instanceof Error);
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(directory.locateModuleDatabase("notes"))));
    Assert.areEqual("theirs", await readFile(path.join(String(outcome.foundFolders[0]), "notes.sqlite"), "utf8"));
  }

  @TestMethod
  public async keepsItsRequestWhenALogAppearsBeforeTheRequestGoes(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const file = directory.locateModuleDatabase("notes");
    const source = new RestoreSource("notes", directory.backupsFolder, path.dirname(file), DatabaseRestoreTests.MIGRATIONS, () => Promise.resolve(null));
    const drive = new SteppingRestoreDriveFixture((_step, name) =>
      name === "remove notes.sqlite-restore" ? writeFile(`${file}-wal`, "theirs") : Promise.resolve());

    const restore = new DatabaseRestore(file, source, new AbortController().signal, settings.diagnostics, drive);
    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(restore), RestoreUnfinishedException);
    const isWaiting = (await DatabaseRestoreTests.listAsync(directory)).includes("notes.sqlite-restore");
    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    const found = `notes.sqlite-found-${DatabaseRestoreTests.STAMP}`;
    Assert.isTrue(isWaiting);
    Assert.areEqual("restored", await DatabaseRestoreTests.describeWholeAsync(directory, `,${found},${found}/notes.sqlite-wal`));
  }

  @TestMethod
  public async putsTheDatabaseBackThoughAnotherProgramLeftAFileInItsFolder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const aside = DatabaseRestoreTests.locateAside(directory);

    await DatabaseRestoreTests.endBeforeAsync(directory, settings, "link notes.sqlite-restoring-20261002T080000Z");
    await writeFile(path.join(aside, "view.settings"), "columns");
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, new RestoreDrive(), "row 1 missing"));

    Assert.isTrue(failure instanceof BackupVerificationException, String(failure));
    Assert.areEqual("view.settings", (await readdir(aside)).join());
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(path.dirname(aside)));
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

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(
      directory, settings, new RestoreDrive(), why === "the copy fails its check" ? "row 1 missing" : null, migrations));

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

    const restore = DatabaseRestoreTests.create(directory, settings, new RestoreDrive(), "row 1 missing");
    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(restore), RestoreUnfinishedException);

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

    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, new RestoreDrive(), problem));

    Assert.areEqual(isHeld, existsSync(mark), name);
  }

  @TestMethod
  @TestData("the request stays", false)
  @TestData("the folder isn't on the drive", true)
  @TestData("the last look at the database finds another log", false)
  public async keepsTheHoldWhileTheRestoreHasNotEnded(what: string, isHeldAfter: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const mark = path.join(directory.backupsFolder, `${DatabaseRestoreTests.BACKUP}-held`);
    await writeFile(mark, "\n20261002T080000Z unknown\n");
    const file = directory.locateModuleDatabase("notes");
    let isRequestGone = false;
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture((_step, name) => {
      const isLastFlush = isRequestGone && name.startsWith("flush ");
      isRequestGone ||= name === "remove notes.sqlite-restore";
      if (what === "the request stays" ? isRequestGone : what === "the folder isn't on the drive" && isLastFlush)
        return Promise.reject(new Error("The step failed."));
      return isLastFlush ? writeFile(`${file}-wal`, "theirs") : Promise.resolve();
    });

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, drive)), RestoreUnfinishedException);
    const isHeld = existsSync(mark);
    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.isTrue(isHeld, what);
    Assert.areEqual(isHeldAfter, existsSync(mark), what);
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
  public async leavesAnEarlierFolderOfTheSameNameAsItIs(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const aside = DatabaseRestoreTests.locateAside(directory);
    await mkdir(aside);
    await writeFile(path.join(aside, "notes.sqlite-wal"), "earlier");

    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.isNull(failure);
    Assert.areEqual("damaged log", await DatabaseRestoreTests.readPairAsync(`${aside}-2`));
    Assert.areEqual("notes.sqlite-wal", (await readdir(aside)).join());
    Assert.areEqual("earlier", await readFile(path.join(aside, "notes.sqlite-wal"), "utf8"));
  }

  @TestMethod
  @TestData("")
  @TestData("notes-daily-20261001T080000Z.sqlite\n")
  @TestData("notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nnowhere\n\n\n|||\n\n")
  @TestData("notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nMoving\n\n\n|||\n\n")
  @TestData("../notes-daily-20261001T080000Z.sqlite\n20261002T080000Z\nAsked\n\n\n|||\n\n")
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
  @TestData("link notes.sqlite")
  @TestData("link notes.sqlite-wal")
  @TestData("link notes.sqlite-restoring-20261002T080000Z")
  public async touchesNothingWhenItCannotReadTheRequest(step: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    await DatabaseRestoreTests.endBeforeAsync(directory, settings, step);
    await writeFile(`${directory.locateModuleDatabase("notes")}-restore`, "notes-daily");
    const before = await DatabaseRestoreTests.listAsync(directory);

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings)), RestoreUnfinishedException);

    Assert.areEqual(before, await DatabaseRestoreTests.listAsync(directory));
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
    await DatabaseRestoreTests.requestAsync(directory);
    await DatabaseRestoreTests.endBeforeAsync(directory, settings, "remove notes.sqlite-restoring-20261002T080000Z");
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

    Assert.isNull(failure, kind);
    Assert.isTrue(bytes.equals(await readFile(path.join(`${file}-found-${DatabaseRestoreTests.STAMP}`, "notes.sqlite"))));
    const found = `notes.sqlite-found-${DatabaseRestoreTests.STAMP}`;
    Assert.areEqual("restored", await DatabaseRestoreTests.describeWholeAsync(directory, `,${found},${found}/notes.sqlite`));
  }

  @TestMethod
  public async protectsTheBackupOnTheDriveBeforeItMovesAnythingAndAgainOnceItEnded(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const marker = path.join(directory.backupsFolder, `${DatabaseRestoreTests.BACKUP}-restored`);
    let early = String.empty;
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture(async (_step, name) => {
      if (name !== "create notes.sqlite-restoring-20261002T080000Z")
        return;
      early = await readFile(marker, "utf8");
      await writeFile(marker, "20200101T000000Z\n20200103\n");
    });

    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, drive));

    Assert.isTrue(/^\d{8}T\d{6}Z\n$/u.test(early), early);
    Assert.isTrue(/^\d{8}T\d{6}Z\n$/u.test(await readFile(marker, "utf8")));
    Assert.isTrue(await readFile(marker, "utf8") >= early);
  }

  @TestMethod
  public async keepsTheModuleClosedUntilItsRequestCanBeRemoved(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture((_step, name) =>
      name === "remove notes.sqlite-restore" ? Promise.reject(new Error("The file is held.")) : Promise.resolve());

    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, drive)), RestoreUnfinishedException);
    const text = settings.diagnostics.text;
    const failure = await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.isTrue(text.includes("could not finish restoring") && text.includes("The file is held."), text);
    Assert.isNull(failure);
    Assert.areEqual("restored", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  @TestMethod
  public async leavesTheRestoreForTheNextStartWhenTheAppQuits(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await DatabaseRestoreTests.prepareAsync(folder.path);
    await DatabaseRestoreTests.requestAsync(directory);
    const quitting = new AbortController();
    quitting.abort();
    const restore = DatabaseRestoreTests.create(directory, settings, new RestoreDrive(), "row 1 missing", DatabaseRestoreTests.MIGRATIONS, quitting.signal);

    await Assert.throwsAsync(() => restore.runAsync(), RestoreUnfinishedException);
    await DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings));

    Assert.areEqual("restored", await DatabaseRestoreTests.describeWholeAsync(directory));
  }

  private static create(directory: DataDirectory, settings: SettingsFixture, drive: RestoreDrive = new RestoreDrive(), problem: string | null = null,
    migrations: readonly Migration[] = DatabaseRestoreTests.MIGRATIONS, signal: AbortSignal = new AbortController().signal): DatabaseRestore {
    const file = directory.locateModuleDatabase("notes");
    const source = new RestoreSource("notes", directory.backupsFolder, path.dirname(file), migrations, () => Promise.resolve(problem));
    return new DatabaseRestore(file, source, signal, settings.diagnostics, drive);
  }

  private static async runAsync(restore: DatabaseRestore): Promise<unknown> {
    const outcome = await restore.runAsync();
    await restore.finishAsync();
    return outcome.failure;
  }

  private static async tryAsync(restore: DatabaseRestore): Promise<void> {
    try {
      await DatabaseRestoreTests.runAsync(restore);
    }
    catch (error) {
      if (!(error instanceof RestoreUnfinishedException))
        throw error;
    }
  }

  private static async endBeforeAsync(directory: DataDirectory, settings: SettingsFixture, last: string): Promise<void> {
    let isEnded = false;
    const drive: SteppingRestoreDriveFixture = new SteppingRestoreDriveFixture((_step, name) => {
      isEnded ||= name === last;
      return isEnded ? Promise.reject(new Error("The app ended.")) : Promise.resolve();
    });
    await Assert.throwsAsync(() => DatabaseRestoreTests.runAsync(DatabaseRestoreTests.create(directory, settings, drive)), RestoreUnfinishedException);
  }

  private static async writePairAsync(work: string, target: string, owner: string): Promise<void> {
    const database = new DatabaseSync(work);
    try {
      database.exec("PRAGMA journal_mode = WAL");
      database.exec(`CREATE TABLE items (name TEXT); INSERT INTO items VALUES ('${owner} first')`);
      database.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      database.exec(`INSERT INTO items VALUES ('${owner} second')`);
      await copyFile(work, target);
      await copyFile(`${work}-wal`, `${target}-wal`);
    }
    finally {
      database.close();
    }
  }

  private static readItems(file: string): string {
    const database = new DatabaseSync(file);
    try {
      return database.prepare("SELECT name FROM items ORDER BY rowid").all().map(t => String(t["name"])).join();
    }
    finally {
      database.close();
    }
  }

  private static async describeWholeAsync(directory: DataDirectory, more: string = String.empty): Promise<string> {
    const list = await DatabaseRestoreTests.listAsync(directory);
    const isRestored = list === [...DatabaseRestoreTests.RESTORED.split(","), ...more.split(",").filter(t => t.length > 0)].sort().join();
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
