/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DataDirectory, Migration, MigrationException, ModuleDatabase, UnknownSchemaException, UpdateBackup } from "@noldova/desktop.runtime";

import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ModuleDatabaseTests {
  private static readonly MOMENT: Date = new Date("2026-10-02T08:09:10.111Z");
  private static readonly UPDATE_MOMENT: Date = new Date("2026-10-01T08:09:10.111Z");
  private static readonly PAGES_OF_TEXT: number = 10_000;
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
    Assert.areEqual(path.join(directory.backupsFolder, "notes-before-migration-2-20261002T080910Z.sqlite"), String(database.backup));
    Assert.areEqual(".backup-guard,notes-before-migration-2-20261002T080910Z.sqlite", (await readdir(directory.backupsFolder)).sort().join(","));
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

    const migrations = ["notes-before-migration-2-20260901T080910Z.sqlite", "notes-before-migration-2-20261002T080910Z.sqlite"];
    Assert.areEqual([".backup-guard", ...migrations, ...kept].sort().join(","), (await readdir(directory.backupsFolder)).sort().join(","));
  }

  @TestMethod
  public async letsTheUpdateBackupStandForTheMigrationBackupOfADatabaseNothingWroteSince(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATE_MOMENT);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    const update = "notes-before-update-20261001T080910Z.sqlite";
    Assert.areEqual(path.join(directory.backupsFolder, update), String(database.backup));
    Assert.areEqual([".backup-guard", update, `${update}-source`].join(","), (await readdir(directory.backupsFolder)).sort().join(","));
  }

  @TestMethod
  public async copiesTheDatabaseForAMigrationWhenItWasWrittenSinceItsUpdateBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATE_MOMENT);
    {
      using written = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
      written.run("INSERT INTO notes (title) VALUES ('Written after the update')");
      written.run("INSERT INTO notes (title) VALUES (?)", "x".repeat(ModuleDatabaseTests.PAGES_OF_TEXT));
    }

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    const migration = path.join(directory.backupsFolder, "notes-before-migration-2-20261002T080910Z.sqlite");
    Assert.areEqual(migration, String(database.backup));
    const copy = new DatabaseSync(migration, { readOnly: true });
    try {
      Assert.areEqual("Written after the update", copy.prepare("SELECT title FROM notes ORDER BY rowid").get()?.["title"]);
    }
    finally {
      copy.close();
    }
  }

  @TestMethod
  public async copiesTheDatabaseForAMigrationWhileItsLogHoldsWrites(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATE_MOMENT);
    const writer = new DatabaseSync(directory.locateModuleDatabase("notes"));
    let backup: string | null;
    try {
      writer.exec("PRAGMA wal_autocheckpoint = 0");
      writer.prepare("INSERT INTO notes (title) VALUES (?)").run("Still in the log");
      using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);
      backup = database.backup;
    }
    finally {
      writer.close();
    }

    const migration = path.join(directory.backupsFolder, "notes-before-migration-2-20261002T080910Z.sqlite");
    Assert.areEqual(migration, String(backup));
    const copy = new DatabaseSync(migration, { readOnly: true });
    try {
      Assert.areEqual("Still in the log", copy.prepare("SELECT title FROM notes").get()?.["title"]);
    }
    finally {
      copy.close();
    }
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
  public async replaysAMigrationInterruptedMidwayAfterBackingUpTheDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const interrupted = new Migration("create-tags", ["CREATE TABLE tags (note INTEGER NOT NULL, tag TEXT NOT NULL) STRICT", "INSERT INTO missing VALUES (1)"]);
    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, interrupted]), MigrationException);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
    Assert.areEqual("1 create-notes,2 create-tags", ModuleDatabaseTests.readHistory(directory.locateModuleDatabase("notes")));
    Assert.areEqual(".backup-guard,notes-before-migration-2-20261002T080910Z.sqlite", (await readdir(directory.backupsFolder)).sort().join(","));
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
