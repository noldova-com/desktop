/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync } from "node:fs";
import { copyFile, lstat, mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DataDirectory, Migration, MigrationException, MigrationSpaceException, ModuleDatabase, RuntimeBuild, StartProgress, UnknownSchemaException, UpdateBackup } from "@noldova/desktop.runtime";

import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class ModuleDatabaseTests {
  private static readonly MOMENT: Date = new Date("2026-10-02T08:09:10.111Z");
  private static readonly UPDATED: Date = new Date("2026-10-01T07:08:09.000Z");
  private static readonly LATER: Date = new Date("2026-10-03T09:10:11.000Z");
  private static readonly UPDATE_BACKUP: string = "notes-before-update-20261001T070809Z.sqlite";
  private static readonly MIGRATION_BACKUP: string = "notes-before-migration-2-20261002T080910Z.sqlite";
  private static readonly TAGS: Migration = new Migration("create-tags", ["CREATE TABLE tags (note INTEGER NOT NULL, tag TEXT NOT NULL) STRICT"]);

  @TestMethod
  public async createsTheDatabaseInTheModulesFolderAndReopensItWithItsData(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);

    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const inserted = created.run("INSERT INTO notes (title) VALUES (?)", "Plan");
    created.close();
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.areEqual(path.join(folder.path, "modules", "notes", "notes.sqlite"), directory.locateModuleDatabase("notes"));
    Assert.isTrue(existsSync(directory.locateModuleDatabase("notes")));
    Assert.areEqual(1, Number(inserted.changes));
    Assert.areEqual(1, Number(inserted.lastInsertRowid));
    Assert.areEqual("create-notes", reopened.appliedMigrations.join(","));
    Assert.areEqual("Plan", reopened.read("SELECT title FROM notes")?.["title"]);
    Assert.isNull(reopened.backup);
    Assert.isFalse(existsSync(directory.backupsFolder));
  }

  @TestMethod
  public async backsUpBeforeApplyingNewMigrationsUnderTheModulesName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
    const name = "notes-before-migration-2-20261002T080910Z.sqlite";
    Assert.areEqual(path.join(directory.backupsFolder, name), String(database.backup));
    Assert.areEqual([".backup-guard", name, `${name}-record`].join(","), (await readdir(directory.backupsFolder)).sort().join(","));
  }

  @TestMethod
  public async keepsTheUpdateBackupAsTheMigrationsBackupUnderASecondNameWhenTheDatabaseHasNotChangedSinceAndAnnouncesEachMigration(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.run("INSERT INTO notes (title) VALUES (?)", "Plan");
    created.close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    const output = new TextOutputFixture();
    const made: string[] = [];
    await mkdir(directory.logsFolder);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output, made,
      new StartProgress(directory.startProgressFile, output, 60_000));

    const backup = path.join(directory.backupsFolder, ModuleDatabaseTests.UPDATE_BACKUP);
    const linked = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
    Assert.areEqual(linked, String(database.backup));
    Assert.areEqual(linked, made.join(","));
    Assert.areEqual((await lstat(backup)).ino, (await lstat(linked)).ino);
    Assert.areEqual([".backup-guard", ModuleDatabaseTests.MIGRATION_BACKUP, `${ModuleDatabaseTests.MIGRATION_BACKUP}-record`, ModuleDatabaseTests.UPDATE_BACKUP,
      `${ModuleDatabaseTests.UPDATE_BACKUP}-record`, `${ModuleDatabaseTests.UPDATE_BACKUP}-source`].join(","), (await readdir(directory.backupsFolder)).sort().join(","));
    Assert.areEqual(`The migration of ${directory.locateModuleDatabase("notes")} kept the update's backup ${backup} as its backup ${linked}, since the database had not changed since that backup.\n`,
      output.text);
    Assert.areEqual(`${process.pid} 2`, await readFile(directory.startProgressFile, "utf8"));
  }

  @TestMethod
  public async keepsTheMigrationsBackupWhenALaterUpdatesBackupRemovesTheUpdateBackupItCameFrom(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.run("INSERT INTO notes (title) VALUES (?)", "Plan");
    created.close();
    const output = new TextOutputFixture();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, output);
    const made: string[] = [];
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output, made)).close();
    await BackupRetention.trimAsync(directory.backupsFolder, made, ModuleDatabaseTests.MOMENT, output);

    const later = await UpdateBackup.createAsync(directory, ModuleDatabaseTests.LATER, output);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.LATER, output)).close();
    await BackupRetention.trimAsync(directory.backupsFolder, [], ModuleDatabaseTests.LATER, output);

    const names = await readdir(directory.backupsFolder);
    Assert.isFalse(names.includes(ModuleDatabaseTests.UPDATE_BACKUP), names.join(","));
    Assert.isTrue(names.includes(path.basename(String(later[0]))), names.join(","));
    Assert.isTrue(names.includes(ModuleDatabaseTests.MIGRATION_BACKUP), names.join(","));
    Assert.areEqual("Plan", ModuleDatabaseTests.readTitle(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP)));
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP)));
  }

  @TestMethod
  public async copiesTheDatabaseWhenTheUpdateBackupCannotTakeASecondName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    const output = new TextOutputFixture();
    const backup = path.join(directory.backupsFolder, ModuleDatabaseTests.UPDATE_BACKUP);
    const linked = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    const link = fs.promises.link;
    const replaced = mock.method(fs.promises, "link", async (existing: string, target: string): Promise<void> => {
      if (existing === backup)
        throw new Error("no links on this drive");
      await link(existing, target);
    });
    syncBuiltinESMExports();
    try {
      using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output);

      Assert.areEqual(linked, String(database.backup));
    }
    finally {
      replaced.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areNotEqual((await lstat(backup)).ino, (await lstat(linked)).ino);
    Assert.areEqual(`The runtime could not keep the update's backup ${backup} as ${linked} too, so the migration makes its own backup: Error: no links on this drive\n`, output.text);
  }

  @TestMethod
  public async copiesTheDatabaseWhenTheUpdateBackupsSourceCannotBeRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    const source = path.join(directory.backupsFolder, `${ModuleDatabaseTests.UPDATE_BACKUP}-source`);
    await rm(source);
    await mkdir(source);
    const output = new TextOutputFixture();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output);

    const linked = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    Assert.areEqual(linked, String(database.backup));
    Assert.areNotEqual((await lstat(path.join(directory.backupsFolder, ModuleDatabaseTests.UPDATE_BACKUP))).ino, (await lstat(linked)).ino);
    Assert.isTrue(output.text.startsWith(`The runtime could not check whether the update's backup of ${directory.locateModuleDatabase("notes")} still matches it, so the migration makes its own backup: Error: EISDIR`),
      output.text);
  }

  @TestMethod
  public async refusesToOpenForWritingWhenItCannotConsumeTheReuseRecord(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await mkdir(`${file}-update-reuse`);

    const error = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS]), Error);

    Assert.isTrue(error.message.includes("EISDIR"), error.message);
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(file));
  }

  @TestMethod
  public async makesAFreshCopyWhenTheReuseRecordCannotBePublished(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const pending: ((version: string) => Promise<void>)[] = [];
    const output = new TextOutputFixture();
    const [backup] = await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, output, t => pending.push(t));
    const marker = `${directory.locateModuleDatabase("notes")}-update-reuse`;
    await writeFile(marker, "incomplete");
    for (const publishAsync of pending)
      await publishAsync(RuntimeBuild.identity.productVersion);

    Assert.isTrue(output.text.includes("EEXIST"), output.text);
    Assert.areEqual("incomplete", await readFile(marker, "utf8"));
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output);
    Assert.areNotEqual((await lstat(String(backup), { bigint: true })).ino, (await lstat(String(database.backup), { bigint: true })).ino);
    Assert.isFalse(existsSync(marker));
  }

  @TestMethod
  public async makesAFreshCopyWhenTheHandoffWasForAnotherVersion(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const pending: ((version: string) => Promise<void>)[] = [];
    const output = new TextOutputFixture();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, output, t => pending.push(t));
    Assert.areEqual(1, pending.length);
    for (const publishAsync of pending)
      await publishAsync("99.0.0");

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output);

    const backup = path.join(directory.backupsFolder, ModuleDatabaseTests.UPDATE_BACKUP);
    Assert.areNotEqual((await lstat(backup, { bigint: true })).ino, (await lstat(String(database.backup), { bigint: true })).ino);
    Assert.isFalse(existsSync(`${directory.locateModuleDatabase("notes")}-update-reuse`));
  }

  @TestMethod
  public async copiesTheDatabaseAgainWhenItChangedSinceTheUpdateBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const file = directory.locateModuleDatabase("notes");
    await utimes(file, ModuleDatabaseTests.UPDATED, ModuleDatabaseTests.UPDATED);
    const before = await lstat(file, { bigint: true });
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    Assert.isTrue(existsSync(`${file}-update-reuse`));
    const changed = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    Assert.isFalse(existsSync(`${file}-update-reuse`));
    changed.run("INSERT INTO notes (title) VALUES (?)", "Later");
    changed.close();
    await utimes(file, ModuleDatabaseTests.UPDATED, ModuleDatabaseTests.UPDATED);
    const after = await lstat(file, { bigint: true });
    Assert.areEqual(before.size, after.size);
    Assert.areEqual(before.mtimeNs, after.mtimeNs);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP), String(database.backup));
    Assert.areEqual("Later", ModuleDatabaseTests.readTitle(String(database.backup)));
  }

  @TestMethod
  public async copiesTheDatabaseAgainWhenTheUpdateBackupNoLongerMatchesItsRecord(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    await utimes(path.join(directory.backupsFolder, ModuleDatabaseTests.UPDATE_BACKUP), ModuleDatabaseTests.UPDATED, ModuleDatabaseTests.UPDATED);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP), String(database.backup));
  }

  @TestMethod
  public async copiesTheDatabaseAgainWhenTheNewestUpdateBackupIsNoFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    await mkdir(path.join(directory.backupsFolder, "notes-before-update-20261001T090000Z.sqlite"));

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP), String(database.backup));
  }

  @TestMethod
  public async copiesADatabaseWhoseLogHoldsDataWithTheLogsData(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "first"));
    const copied = new DataDirectory(path.join(folder.path, "copied"));
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await mkdir(copied.locateModuleFolder("notes"), { recursive: true });
    const open = new DatabaseSync(directory.locateModuleDatabase("notes"));
    try {
      open.exec("PRAGMA wal_autocheckpoint = 0; INSERT INTO notes (title) VALUES ('In the log');");
      for (const suffix of [String.empty, "-wal"])
        await copyFile(`${directory.locateModuleDatabase("notes")}${suffix}`, `${copied.locateModuleDatabase("notes")}${suffix}`);
    }
    finally {
      open.close();
    }

    using database = await ModuleDatabase.openAsync(copied, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual(path.join(copied.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP), String(database.backup));
    Assert.areEqual("In the log", ModuleDatabaseTests.readTitle(String(database.backup)));
  }

  @TestMethod
  public async leavesTheOlderMigrationBackupsForTheRuntimeToRemoveOnceItHasStarted(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await mkdir(directory.backupsFolder, { recursive: true });
    const kept = ["notes-before-migration-3-20260902T080910Z.sqlite", "notes-before-migration-4-20260903T080910Z.sqlite", "tasks-before-migration-2-20260901T080910Z.sqlite",
      "notes-before-update-20260901T080910Z.sqlite"];
    for (const name of ["notes-before-migration-2-20260901T080910Z.sqlite", ...kept])
      await writeFile(path.join(directory.backupsFolder, name), name);

    using _database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    const migrations = ["notes-before-migration-2-20260901T080910Z.sqlite", "notes-before-migration-2-20261002T080910Z.sqlite",
      "notes-before-migration-2-20261002T080910Z.sqlite-record"];
    Assert.areEqual([".backup-guard", ...migrations, ...kept].sort().join(","), (await readdir(directory.backupsFolder)).sort().join(","));
  }

  @TestMethod
  public async removesAnInterruptedBackupsLeftoversWhenItOpens(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await mkdir(directory.backupsFolder);
    const leftover = path.join(directory.backupsFolder, "notes-before-migration-2-20261002T080910Z.sqlite.tmp");
    await writeFile(leftover, "partial");
    await writeFile(`${leftover}-journal`, "partial");

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.areEqual("create-notes", database.appliedMigrations.join(","));
    Assert.areEqual(".backup-guard", (await readdir(directory.backupsFolder)).join(","));
  }

  @TestMethod
  public async refusesADatabaseFromANewerBuildWithoutChangingIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS])).close();

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]), UnknownSchemaException);

    Assert.areEqual("The database of the module notes was written by a newer build.", exception.message);
    Assert.areEqual("1 create-notes,2 create-tags", ModuleDatabaseTests.readHistory(directory.locateModuleDatabase("notes")));
  }

  @TestMethod
  public async rollsBackAFailedMigrationAndKeepsTheEarlierOnes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const broken = new Migration("create-broken", ["CREATE TABLE half (value TEXT) STRICT", "INSERT INTO missing VALUES (1)"]);

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, broken]), MigrationException);

    Assert.areEqual("The migration create-broken of the database of the module notes failed and was rolled back.", exception.message);
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(directory.locateModuleDatabase("notes")));
  }

  @TestMethod
  public async rollsBackAMigrationThatRunsOutOfSpaceSaysHowMuchToFreeAndFinishesItOnceThereIsRoom(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    {
      using before = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
      before.run("INSERT INTO notes (title) VALUES (?)", "Kept");
    }
    const filled = new Migration("create-tags", ["PRAGMA max_page_count = 1", ...ModuleDatabaseTests.TAGS.statements, "CREATE TABLE filler (value BLOB) STRICT",
      "INSERT INTO filler VALUES (zeroblob(1000000))"]);

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, filled]), MigrationSpaceException);

    Assert.areEqual("create-tags", exception.migrationId);
    Assert.areEqual(file, exception.file);
    Assert.isTrue(exception.message.startsWith("There wasn't enough disk space to update the database, and nothing was lost. "), exception.message);
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(file));
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);
    Assert.areEqual("create-notes,create-tags", reopened.appliedMigrations.join(","));
    Assert.areEqual("Kept", reopened.readAll("SELECT title FROM notes").map(t => t["title"]).join());
  }

  @TestMethod
  public async namesTheFailureOfAMigrationWhoseTransactionEndedByItself(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const ended = new Migration("create-broken", ["ROLLBACK", "INSERT INTO missing VALUES (1)"]);

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ended]), MigrationException);

    Assert.areEqual("create-broken", exception.migrationId);
    Assert.isTrue(String(exception.cause).includes("missing"), String(exception.cause));
  }

  @TestMethod
  public async replaysAMigrationInterruptedMidwayAfterBackingUpTheDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const interrupted = new Migration("create-tags", ["CREATE TABLE tags (note INTEGER NOT NULL, tag TEXT NOT NULL) STRICT", "INSERT INTO missing VALUES (1)"]);
    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, interrupted]), MigrationException);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
    Assert.areEqual("1 create-notes,2 create-tags", ModuleDatabaseTests.readHistory(directory.locateModuleDatabase("notes")));
    const backup = "notes-before-migration-2-20261002T080910Z.sqlite";
    Assert.areEqual([".backup-guard", backup, `${backup}-record`].join(","), (await readdir(directory.backupsFolder)).sort().join(","));
    Assert.areEqual(0, database.readAll("SELECT tag FROM tags").length);
  }

  @TestMethod
  public async keepsEachModulesDataInItsOwnDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using notes = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    using tasks = await ModuleDatabase.openAsync(directory, "tasks", [ModuleDatabaseFixture.NOTES]);

    notes.run("INSERT INTO notes (title) VALUES (?)", "Only in notes");

    Assert.areEqual(1, notes.readAll("SELECT title FROM notes").length);
    Assert.areEqual(0, tasks.readAll("SELECT title FROM notes").length);
    Assert.areNotEqual(directory.locateModuleDatabase("notes"), directory.locateModuleDatabase("tasks"));
  }

  private static readTitle(file: string): unknown {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("SELECT title FROM notes").get()?.["title"];
    }
    finally {
      database.close();
    }
  }

  private static readHistory(file: string): string {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("SELECT position, id FROM migration_history ORDER BY position").all().map(t => `${String(t["position"])} ${String(t["id"])}`).join(",");
    }
    finally {
      database.close();
    }
  }
}
