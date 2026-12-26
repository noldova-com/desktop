/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { closeSync, existsSync, openSync, renameSync, truncateSync, unlinkSync } from "node:fs";
import { copyFile, lstat, mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  BackupVerificationException, DatabaseBackup, DatabaseDamagedException, DatabaseSpaceException, DataDirectory, Migration, MigrationException, MigrationSpaceException,
  ModuleDatabase, RuntimeException, SaveNotFlushedException, StartProgress, UnknownSchemaException, UpdateBackup
} from "@noldova/desktop.runtime";

import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { DatabaseLockFixture } from "../../fixtures/database-lock.fixture.js";
import { FileCloneFixture } from "../../fixtures/file-clone.fixture.js";
import { FullDiskFixture } from "../../fixtures/full-disk.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class ModuleDatabaseTests {
  private static readonly MOMENT: Date = new Date("2026-10-02T08:09:10.111Z");
  private static readonly UPDATED: Date = new Date("2026-10-01T07:08:09.000Z");
  private static readonly LATER: Date = new Date("2026-10-03T09:10:11.000Z");
  private static readonly UPDATE_BACKUP: string = "notes-before-update-20261001T070809Z.sqlite";
  private static readonly MIGRATION_BACKUP: string = "notes-before-migration-2-20261002T080910Z.sqlite";
  private static readonly LONG_TITLE_LENGTH: number = 200_000;
  private static readonly TAGS: Migration = new Migration("create-tags", ["CREATE TABLE tags (note INTEGER NOT NULL, tag TEXT NOT NULL) STRICT"]);

  @TestMethod
  public async runsAFunctionOfTheModulesOwnInItsStatements(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);
    database.run("INSERT INTO notes (title) VALUES ('plan'), ('list')");

    database.addFunction("joined", (left, right) => `${String(left)}-${String(right)}`);
    database.run("UPDATE notes SET title = joined(title, id) WHERE joined(title, 'x') = 'plan-x'");
    const titles = database.readAll("SELECT joined(title, NULL) AS title FROM notes ORDER BY id").map(t => t["title"]);

    Assert.areEqual("plan-1-null,list-null", titles.join(","));
  }

  @TestMethod
  public async throwsFromAStatementWhatTheModulesFunctionThrows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);
    const failure = new RuntimeException("Not packed.");
    database.addFunction("unpacked", _value => {
      throw failure;
    });

    const thrown = Assert.throws(() => database.transaction(() => {
      database.run("INSERT INTO notes (title) VALUES ('plan')");
      database.read("SELECT unpacked(title) FROM notes");
    }), RuntimeException);

    Assert.areEqual(failure, thrown);
    Assert.areEqual(0, database.readAll("SELECT id FROM notes").length);
  }

  @TestMethod
  @TestData(11)
  @TestData(26)
  @TestData(266)
  public async takesNoErrorOfTheModulesFunctionForAFailureOfTheDatabase(errcode: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const met: DatabaseDamagedException[] = [];
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES], undefined, undefined, undefined, undefined, "Notes", t => met.push(t));
    database.run("INSERT INTO notes (title) VALUES ('plan')");
    const failure = SqliteIoFailureFixture.create(errcode);
    database.addFunction("unpacked", (_value, _format) => {
      throw failure;
    });
    const statement = "SELECT unpacked(title, 'zstd') FROM notes";

    const thrown = [
      Assert.throws(() => database.read(statement), Error),
      Assert.throws(() => database.readAll(statement), Error),
      Assert.throws(() => database.run("UPDATE notes SET title = unpacked(title, 'zstd')"), Error),
      Assert.throws(() => database.runUnflushed("UPDATE notes SET title = unpacked(title, 'zstd')"), Error),
      Assert.throws(() => database.transaction(() => {
        database.run("INSERT INTO notes (title) VALUES ('list')");
        database.read(statement);
      }), Error)
    ];

    Assert.isTrue(thrown.every(t => t === failure));
    Assert.areEqual(0, met.length);
    Assert.areEqual("plan", database.readAll("SELECT title FROM notes").map(t => t["title"]).join(","));
  }

  @TestMethod
  public async throwsWhatTheModulesFunctionThrowsAlsoWhenItIsNoError(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);
    const caught: unknown[] = [];
    database.addFunction("unpacked", () => {
      throw "Not packed.";
    });

    try {
      database.read("SELECT unpacked()");
    }
    catch (error) {
      caught.push(error);
    }

    Assert.areEqual("Not packed.", caught.join(","));
  }

  @TestMethod
  @TestData("CREATE INDEX byInitial ON notes (initial(title))", "SELECT id FROM notes")
  @TestData("CREATE VIEW initials AS SELECT initial(title) AS initial FROM notes", "SELECT initial FROM initials")
  @TestData("CREATE TRIGGER named AFTER INSERT ON notes BEGIN UPDATE notes SET title = initial(title); END", "INSERT INTO notes (title) VALUES ('plan')")
  @TestData("ALTER TABLE notes ADD COLUMN first TEXT AS (initial(title)) VIRTUAL", "SELECT first FROM notes")
  @TestData("CREATE TABLE named (title TEXT NOT NULL, first TEXT AS (initial(title)) STORED)", "INSERT INTO named (title) VALUES ('plan')")
  public async keepsTheModulesFunctionOutOfTheSchema(change: string, use: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);
    database.addFunction("initial", title => String(title).slice(0, 1));

    const thrown = Assert.throws(() => {
      database.run(change);
      database.run(use);
    }, Error);

    Assert.isTrue(thrown.message.includes("unsafe use of initial()"), thrown.message);
  }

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
  public async saysWhichBackupItWasRestoredFromUntilTheModuleSettledItInItsTransaction(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const before = created.restoredFrom;
    created.run("CREATE TABLE desktop_restored (backup_made_at TEXT NOT NULL) STRICT");
    const unnamed = created.restoredFrom;
    created.run("INSERT INTO desktop_restored (backup_made_at) VALUES (?)", ModuleDatabaseTests.MOMENT.toISOString());
    created.close();
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.throws(() => reopened.transaction(() => {
      reopened.settleRestored();
      throw new RuntimeException("stopped");
    }), RuntimeException);
    const undone = reopened.restoredFrom;
    reopened.transaction(() => reopened.settleRestored());
    reopened.settleRestored();

    Assert.isNull(before);
    Assert.isNull(unnamed);
    Assert.areEqual(ModuleDatabaseTests.MOMENT.getTime(), Number(undone?.getTime()));
    Assert.isNull(reopened.restoredFrom);
  }

  @TestMethod
  public async backsUpBeforeApplyingNewMigrationsUnderTheModulesName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
    const name = "notes-before-migration-2-20261002T080910Z.sqlite";
    Assert.areEqual(path.join(directory.backupsFolder, name), String(database.backup));
    Assert.areEqual([".backup-guard", name, `${name}-record`].join(","), (await readdir(directory.backupsFolder)).sort().join(","));
  }

  @TestMethod
  public async takesTheUpdatesCopyOfAnUnchangedDatabaseAndReportsBackupAndMigrationProgress(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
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
    const migrationCopy = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
    Assert.areEqual(migrationCopy, String(database.backup));
    Assert.areEqual(migrationCopy, made.join(","));
    Assert.areEqual((await lstat(backup, { bigint: true })).ino, (await lstat(migrationCopy, { bigint: true })).ino);
    Assert.areEqual([".backup-guard", ...[ModuleDatabaseTests.MIGRATION_BACKUP, ModuleDatabaseTests.UPDATE_BACKUP].flatMap(t => [t, `${t}-linked`, `${t}-record`])].join(","), (await readdir(directory.backupsFolder)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
    const [processId, count] = (await readFile(directory.startProgressFile, "utf8")).split(" ").map(t => Number(t));
    Assert.areEqual(process.pid, processId);
    Assert.isTrue(Number(count) >= 4, String(count));
  }

  @TestMethod
  public async keepsTheMigrationBackupWhenALaterUpdateReplacesTheUpdateBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.run("INSERT INTO notes (title) VALUES (?)", "Plan");
    created.close();
    const output = new TextOutputFixture();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, output);
    const made: string[] = [];
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output, made)).close();
    const activeModules = new Set(["notes"]);
    const current = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    const older = path.join(directory.backupsFolder, "notes-before-migration-1-20260901T080910Z.sqlite");
    await copyFile(current, older);
    await BackupRetention.trimAsync(directory.backupsFolder, made, ModuleDatabaseTests.MOMENT, output, activeModules);
    Assert.isFalse(existsSync(older));

    const later = await UpdateBackup.createAsync(directory, ModuleDatabaseTests.LATER, output);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.LATER, output)).close();
    await copyFile(current, older);
    await BackupRetention.trimAsync(directory.backupsFolder, [], ModuleDatabaseTests.LATER, output, activeModules);
    Assert.isFalse(existsSync(older));

    const names = await readdir(directory.backupsFolder);
    Assert.isFalse(names.includes(ModuleDatabaseTests.UPDATE_BACKUP), names.join(","));
    Assert.isTrue(names.includes(path.basename(String(later[0]))), names.join(","));
    Assert.isTrue(names.includes(ModuleDatabaseTests.MIGRATION_BACKUP), names.join(","));
    Assert.areEqual("Plan", ModuleDatabaseTests.readTitle(current));
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(current));
  }

  @TestMethod
  public async quittingBetweenCopyStepsSkipsVerificationAndLeavesTheDatabaseForTheNextStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    await mkdir(directory.logsFolder);
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.run("INSERT INTO notes (title) VALUES (?)", "Plan");
    created.run("INSERT INTO notes (title) VALUES (hex(zeroblob(6000000)))");
    created.close();
    const progress = new StartProgress(directory.startProgressFile);
    const report = progress.report.bind(progress);
    let copies = 0;
    let checks = 0;
    const quit = mock.method(progress, "report", (activity: string = String.empty): void => {
      report(activity);
      if (activity.startsWith("verify "))
        checks++;
      if (activity.startsWith("copy ") && ++copies === 2) {
        const permit = `${directory.startProgressFile}.${activity.slice(5)}`;
        renameSync(permit, `${permit}.quit`);
      }
    });
    const migrations = [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS];
    try {
      const failure = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT,
        new TextOutputFixture(), [], progress), Error);
      Assert.areEqual("The app quit while it was preparing the backup.", failure.message);
    }
    finally {
      quit.mock.restore();
    }
    Assert.areEqual(2, copies);
    Assert.areEqual(0, checks);
    Assert.isFalse(existsSync(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP)));
    const original = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    Assert.areEqual("Plan", original.read("SELECT title FROM notes ORDER BY rowid LIMIT 1")?.["title"]);
    original.close();
    using retry = await ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT);
    Assert.areEqual("create-notes,create-tags", retry.appliedMigrations.join(","));
    Assert.areEqual(2, Number(retry.read("SELECT count(*) AS total FROM notes")?.["total"]));
  }

  @TestMethod
  public async quittingDuringVerificationLeavesTheOriginalDataForTheNextStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.run("INSERT INTO notes (title) VALUES (?)", "Plan");
    created.close();
    await mkdir(directory.logsFolder);
    const progress = new StartProgress(directory.startProgressFile);
    const report = progress.report.bind(progress);
    const quit = mock.method(progress, "report", (activity: string = String.empty): void => {
      report(activity);
      if (activity.startsWith("verify "))
        unlinkSync(`${directory.startProgressFile}.${activity.slice(7)}`);
    });
    const migrations = [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS];
    try {
      const error = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT,
        new TextOutputFixture(), [], progress), Error);
      Assert.areEqual("The app quit while it was preparing the backup.", error.message);
    }
    finally {
      quit.mock.restore();
    }
    const original = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    Assert.areEqual("Plan", original.read("SELECT title FROM notes")?.["title"]);
    original.close();
    Assert.isFalse(existsSync(path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP)));
    using retry = await ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT);
    Assert.areEqual("create-notes,create-tags", retry.appliedMigrations.join(","));
    Assert.areEqual("Plan", retry.read("SELECT title FROM notes")?.["title"]);
  }

  @TestMethod
  public async holdsTheWriterLockWhileMakingTheMigrationBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const other = new DatabaseSync(directory.locateModuleDatabase("notes"), { timeout: 0 });
    const original = DatabaseBackup.createAsync;
    const copying = mock.method(DatabaseBackup, "createAsync", async (...values: Parameters<typeof DatabaseBackup.createAsync>): Promise<string> => {
      const copy = await original(...values);
      const error = Assert.throws(() => other.exec("INSERT INTO notes (title) VALUES ('Concurrent')"), Error);
      Assert.isTrue(error.message.includes("locked"), error.message);
      return copy;
    });
    try {
      using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);
      Assert.areEqual(1, copying.mock.callCount());
      Assert.areEqual("create-notes,create-tags", database.appliedMigrations.join(","));
      other.exec("INSERT INTO notes (title) VALUES ('After')");
    }
    finally {
      copying.mock.restore();
      other.close();
    }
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
    const changed = new DatabaseSync(file);
    try {
      changed.exec("PRAGMA journal_mode = WAL; INSERT INTO notes (title) VALUES ('Later');");
    }
    finally {
      changed.close();
    }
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
  public async movesTheLogIntoTheDatabaseAndClonesItForTheMigrationBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const open = new DatabaseSync(file);
    using clone = new FileCloneFixture();
    try {
      open.exec("PRAGMA wal_autocheckpoint = 0; INSERT INTO notes (title) VALUES ('In the log');");

      using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

      Assert.areEqual(`${path.basename(file)} > ${ModuleDatabaseTests.MIGRATION_BACKUP}.tmp`, clone.clones.map(t => t.split(" > ").map(u => path.basename(u)).join(" > ")).join(","));
      Assert.areEqual("In the log", ModuleDatabaseTests.readTitle(String(database.backup)));
    }
    finally {
      open.close();
    }
  }

  @TestMethod
  @TestData("cut", 11)
  @TestData("without its header", 26)
  public async saysThatADatabaseIsDamagedWhenItCannotOpenIt(damage: string, errcode: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await (damage === "cut" ? CorruptDatabaseFixture.cutToFirstPageAsync(file) : CorruptDatabaseFixture.breakHeaderAsync(file));
    const met: DatabaseDamagedException[] = [];

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], undefined, new TextOutputFixture(),
      undefined, undefined, "Notes", t => met.push(t)), DatabaseDamagedException);

    Assert.areEqual(`Notes's database is damaged. ${file} ${errcode}`, `${exception.message} ${exception.file} ${exception.errcode}`);
    Assert.areEqual(exception, met[0]);
    Assert.areEqual(1, met.length);
  }

  @TestMethod
  public async leavesTheDatabaseOutOfItWhenOnlyTheBackupsGuardFileIsDamagedBeforeAMigration(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const guard = path.join(directory.backupsFolder, ".backup-guard");
    await mkdir(directory.backupsFolder, { recursive: true });
    await writeFile(guard, "This is plain text, not a SQLite database, and it is long enough to have a header.");
    const met: DatabaseDamagedException[] = [];

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], undefined,
      new TextOutputFixture(), undefined, undefined, "Notes", t => met.push(t)), RuntimeException);

    Assert.areEqual(`The backups' guard file ${guard} is damaged, so no backup can be made.`, exception.message);
    Assert.areEqual(0, met.length);
  }

  @TestMethod
  public async saysThatADatabaseIsDamagedForEachStatementThatMeetsTheDamageAndLeavesTheOthersAlone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const migrations = [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS];
    (await ModuleDatabase.openAsync(directory, "notes", migrations)).close();
    await CorruptDatabaseFixture.breakTableAsync(directory.locateModuleDatabase("notes"), "notes");
    const met: DatabaseDamagedException[] = [];

    using database = await ModuleDatabase.openAsync(directory, "notes", migrations, undefined, undefined, undefined, undefined, undefined, t => met.push(t));
    const failures = [
      Assert.throws(() => database.read("SELECT title FROM notes"), DatabaseDamagedException),
      Assert.throws(() => database.readAll("SELECT title FROM notes"), DatabaseDamagedException),
      Assert.throws(() => database.run("INSERT INTO notes (title) VALUES (?)", "First"), DatabaseDamagedException),
      Assert.throws(() => database.runUnflushed("INSERT INTO notes (title) VALUES (?)", "First"), DatabaseDamagedException),
      Assert.throws(() => database.transaction(() => database.read("SELECT title FROM notes")), DatabaseDamagedException)
    ];

    Assert.areEqual("notes's database is damaged.", [...new Set(failures.map(t => t.message))].join());
    Assert.areEqual(failures.length, met.length);
    Assert.isTrue(failures.every((t, index) => t === met[index]));
    database.run("INSERT INTO tags (note, tag) VALUES (1, 'kept')");
    Assert.areEqual("kept", database.read("SELECT tag FROM tags")?.["tag"]);
    Assert.throws(() => database.read("SELECT missing FROM tags"), Error);
    Assert.areEqual(failures.length, met.length);
  }

  @TestMethod
  @TestData("2026-10-01T08:00:00.000Z")
  @TestData(null)
  public async looksForABackupToRestoreOnlyOnceTheDatabaseTurnedOutToBeDamaged(madeAt: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await CorruptDatabaseFixture.breakTableAsync(directory.locateModuleDatabase("notes"), "notes");
    let looked = 0;

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], undefined, undefined, undefined, undefined, undefined, undefined, () => {
      looked++;
      return Promise.resolve(madeAt);
    });
    const before = await database.findRestorableAsync();
    const lookedBefore = looked;
    Assert.throws(() => database.read("SELECT title FROM notes"), DatabaseDamagedException);
    const after = await database.findRestorableAsync();

    Assert.isNull(before);
    Assert.areEqual(0, lookedBefore);
    Assert.areEqual(madeAt, after?.toISOString() ?? null);
    Assert.areEqual(1, looked);
  }

  @TestMethod
  public async findsTheBackupFromBeforeAMigrationOnlyOnceItPassedItsCheck(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const output = new TextOutputFixture();
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], ModuleDatabaseTests.UPDATED, output);
    const beforeAny = await created.findCheckedBackupAsync();
    created.close();
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, output);
    const backup = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    await rm(`${backup}-record`, { force: true });

    const unchecked = await database.findCheckedBackupAsync();
    await BackupRecord.writeAsync(backup, output);
    const checked = await database.findCheckedBackupAsync();

    Assert.isNull(beforeAny);
    Assert.isNull(unchecked);
    Assert.areEqual("2026-10-02T08:09:10.000Z", checked?.toISOString());
  }

  @TestMethod
  public async saysThatADatabaseIsDamagedWhenTheThreadThatSavesItMeetsTheDamage(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const met: DatabaseDamagedException[] = [];

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], undefined, undefined, undefined, undefined, "Notes", t => met.push(t));
    await CorruptDatabaseFixture.breakHeaderAsync(directory.locateModuleDatabase("notes"));
    database.backgroundSaves.start();
    const failure = await Assert.throwsAsync(() => database.backgroundSaves.savedAsync(), SaveNotFlushedException);

    Assert.areEqual(1, met.length);
    Assert.areEqual("Notes's database is damaged. 26", `${String(met[0]?.message)} ${String(met[0]?.errcode)}`);
    Assert.areEqual(met[0], failure.cause);
  }

  @TestMethod
  public async saysThatADatabaseIsDamagedWhenTheFlushOfItsCloseMeetsTheDamage(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const first = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    first.run("INSERT INTO notes (title) VALUES (?)", "x".repeat(ModuleDatabaseTests.LONG_TITLE_LENGTH));
    first.close();
    const met: DatabaseDamagedException[] = [];

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], undefined, undefined, undefined, undefined, "Notes", t => met.push(t));
    database.backgroundSaves.start();
    database.run("INSERT INTO notes (title) VALUES (?)", "Second");
    await CorruptDatabaseFixture.cutToFirstPageAsync(directory.locateModuleDatabase("notes"));
    const save = database.backgroundSaves.savedAsync();
    database.close();
    const failure = await Assert.throwsAsync(() => save, DatabaseDamagedException);

    Assert.areEqual(1, met.length);
    Assert.areEqual(met[0], failure);
    Assert.areEqual("Notes's database is damaged. 11", `${failure.message} ${failure.errcode}`);
  }

  @TestMethod
  public async checksAnOnlineBackupBeforeItMigratesADamagedDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await CorruptDatabaseFixture.damageAsync(directory.locateModuleDatabase("notes"));
    using _clone = new FileCloneFixture(false);

    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT),
      BackupVerificationException);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    Assert.areEqual(1, Number(database.read("SELECT count(*) AS count FROM migration_history")?.["count"]));
    Assert.areEqual(".backup-guard", (await readdir(directory.backupsFolder)).join());
  }

  @TestMethod
  @TestData("the system's clone")
  @TestData("a clone")
  @TestData("a refused clone")
  @PlatformFixture.posixOnly()
  public async keepsItsLockOnTheDatabaseThroughTheMigrationBackup(way: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const migrations = [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS];
    (await ModuleDatabase.openAsync(directory, "older", [ModuleDatabaseFixture.NOTES])).close();
    await mkdir(path.dirname(file), { recursive: true });
    await copyFile(directory.locateModuleDatabase("older"), file);
    using _clone = way === "the system's clone" ? null : new FileCloneFixture(way === "a clone");
    {
      using database = await ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT);
      const kept = DatabaseLockFixture.read(file);
      database.run("INSERT INTO tags (note, tag) VALUES (1, 'kept')");
      closeSync(openSync(file, "r"));

      Assert.areEqual("held", kept);
      Assert.areEqual("free", DatabaseLockFixture.read(file));
    }

    using reopened = await ModuleDatabase.openAsync(directory, "notes", migrations);
    Assert.areEqual("kept", reopened.read("SELECT tag FROM tags")?.["tag"]);
  }

  @TestMethod
  public async leavesTheOlderMigrationBackupsForTheRuntimeToRemoveOnceItHasStarted(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await mkdir(directory.backupsFolder, { recursive: true });
    const kept = ["notes-before-migration-3-20260902T080910Z.sqlite", "notes-before-migration-4-20260903T080910Z.sqlite", "tasks-before-migration-2-20260901T080910Z.sqlite",
      "notes-before-update-20260901T080910Z.sqlite"];
    for (const name of ["notes-before-migration-2-20260901T080910Z.sqlite", ...kept])
      await writeFile(path.join(directory.backupsFolder, name), name);

    using _database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT);

    const migrations = [ModuleDatabaseTests.MIGRATION_BACKUP, `${ModuleDatabaseTests.MIGRATION_BACKUP}-record`];
    Assert.areEqual([".backup-guard", ...migrations, ...kept].sort().join(","), (await readdir(directory.backupsFolder)).sort().join(","));
  }

  @TestMethod
  public async keepsTheCopyFromBeforeTheFirstMigrationWhenTheSecondFailsTwice(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    const broken = new Migration("create-broken", ["INSERT INTO missing VALUES (1)"]);
    const migrations = [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS, broken];
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();

    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT), MigrationException);
    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.LATER), MigrationException);

    const first = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    const next = path.join(directory.backupsFolder, "notes-before-migration-3-20261003T091011Z.sqlite");
    Assert.areEqual("1 create-notes,2 create-tags", ModuleDatabaseTests.readHistory(next));
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(first));
    Assert.isTrue(existsSync(`${first}-record`));
  }

  @TestMethod
  public async replacesThePreviousFailedAttemptsCopyOnlyAfterPublishingANewOne(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    const broken = new Migration("create-broken", ["INSERT INTO missing VALUES (1)"]);
    const migrations = [ModuleDatabaseFixture.NOTES, broken];
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    await UpdateBackup.createAsync(directory, ModuleDatabaseTests.UPDATED, new TextOutputFixture());
    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.MOMENT), MigrationException);
    const first = path.join(directory.backupsFolder, ModuleDatabaseTests.MIGRATION_BACKUP);
    const next = path.join(directory.backupsFolder, "notes-before-migration-2-20261003T091011Z.sqlite");
    const other = path.join(directory.backupsFolder, "tasks-before-migration-2-20260901T080910Z.sqlite");
    await writeFile(other, "kept");
    await mkdir(next);
    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.LATER), Error);
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(first));
    await rm(next, { recursive: true });

    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, ModuleDatabaseTests.LATER), MigrationException);

    Assert.isFalse(existsSync(first));
    Assert.isFalse(existsSync(`${first}-record`));
    Assert.areEqual("1 create-notes", ModuleDatabaseTests.readHistory(next));
    Assert.isTrue(existsSync(other));
    Assert.isTrue(existsSync(path.join(directory.backupsFolder, ModuleDatabaseTests.UPDATE_BACKUP)));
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
  public async keepsFilesAndFoldersItDidNotMakeAmongTheBackupsWhenItOpensAndMigrates(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const staging = path.join(directory.backupsFolder, "notes-before-migration-2-20261002T080910Z.sqlite.tmp-clone");
    const foreign = [path.join(staging, "recovered.sqlite"), path.join(staging, "inner", "notes.txt"), path.join(directory.backupsFolder, "recovered.sqlite.tmp"),
      path.join(directory.backupsFolder, "notes-before-migration-2-20261003T080910Z.sqlite.tmp", "inside"), path.join(directory.backupsFolder, "notes--before-update-20261003T080910Z.sqlite.tmp")];
    for (const file of foreign) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, "foreign");
    }

    using _database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, ModuleDatabaseTests.TAGS], ModuleDatabaseTests.MOMENT, new TextOutputFixture());

    for (const file of foreign)
      Assert.areEqual("foreign", await readFile(file, "utf8"));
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
  @TestData("a small database", 0, 101_700_000)
  @TestData("a large database", 150_000_000, 165_000_000)
  public async saysThatTheDiskIsFullAndHowMuchToFreeWhenTheDatabaseCannotBeOpenedForIt(name: string, size: number, needed: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    if (size > 0)
      truncateSync(file, size);
    using _failure = new SqliteIoFailureFixture("notes.sqlite", 14);
    using _full = new FullDiskFixture(folder.path, 1_700_000);

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]), DatabaseSpaceException);

    Assert.areEqual([file, folder.path, needed, 1_700_000].join(), [exception.file, exception.folder, exception.neededBytes, exception.freeBytes].join(), name);
    Assert.isTrue(exception.cause instanceof Error && "errcode" in exception.cause && exception.cause.errcode === 14, name);
  }

  @TestMethod
  public async saysThatTheDiskIsFullWhenANewModulesFolderCannotBeMade(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using _full = new FullDiskFixture(folder.path, 0);

    const exception = await Assert.throwsAsync(
      () => ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]), DatabaseSpaceException);

    Assert.areEqual([folder.path, 100_000_000, 0].join(), [exception.folder, exception.neededBytes, exception.freeBytes].join());
  }

  @TestMethod
  public async keepsTheFailureOfADatabaseThatCannotBeOpenedOnADiskWithRoom(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    using _failure = new SqliteIoFailureFixture("notes.sqlite", 14);

    const error = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]), Error);

    Assert.isFalse(error instanceof RuntimeException);
    Assert.areEqual("disk I/O error", error.message);
    Assert.areEqual("notes.sqlite", (await readdir(path.dirname(directory.locateModuleDatabase("notes")))).join());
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
    using _clone = new FileCloneFixture(false);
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
