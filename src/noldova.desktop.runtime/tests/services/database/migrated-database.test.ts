/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  DatabaseBusyException, DatabaseIoException, DataDirectory, type IModuleDatabase, type MigratedDatabase, Migration, MigrationException, ModuleDatabase,
  UnknownSchemaException
} from "@noldova/desktop.runtime";

import { CheckpointFixture } from "../../fixtures/checkpoint.fixture.js";
import { CloseFixture } from "../../fixtures/close.fixture.js";
import { DatabaseLockFixture } from "../../fixtures/database-lock.fixture.js";
import { EarlierModuleDatabaseFixture } from "../../fixtures/earlier-module-database.fixture.js";
import { ErrorCodeFixture } from "../../fixtures/error-code.fixture.js";
import { FailedStatFixture } from "../../fixtures/failed-stat.fixture.js";
import { HeldFlushFixture } from "../../fixtures/held-flush.fixture.js";
import { HeldRenameFixture } from "../../fixtures/held-rename.fixture.js";
import { MigrationHistory } from "../../../src/services/database/migration-history.js";
import { MemoryDatabaseFixture } from "../../fixtures/memory-database.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { RivalAfterStatementFixture } from "../../fixtures/rival-after-statement.fixture.js";
import { RivalOpenerFixture } from "../../fixtures/rival-opener.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { Resources } from "../../../src/resources.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";
import { SqliteStatementFailureFixture } from "../../fixtures/sqlite-statement-failure.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class MigratedDatabaseTests {
  private static readonly MOMENT: Date = new Date("2026-10-02T08:09:10.111Z");
  private static readonly LEVELS: Migration = new Migration("read-levels", [
    "CREATE TABLE levels (level INTEGER NOT NULL) STRICT",
    "INSERT INTO levels SELECT synchronous FROM pragma_synchronous"
  ]);
  private static readonly LEVELS_AGAIN: Migration = new Migration("read-levels-again", ["INSERT INTO levels SELECT synchronous FROM pragma_synchronous"]);
  private static readonly READ_LEVEL: string = "INSERT INTO levels SELECT synchronous FROM pragma_synchronous";
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 5_000;
  private static readonly LARGE_TITLE_MARK: string = "reclaimed-note-534 ";
  private static readonly LARGE_TITLE: string = MigratedDatabaseTests.LARGE_TITLE_MARK.repeat(10_000);
  private static readonly HOLDER: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const { parentPort, workerData } = require('node:worker_threads');",
    "const database = new DatabaseSync(workerData, { timeout: 30000 });",
    "database.exec('BEGIN IMMEDIATE');",
    "database.exec('INSERT INTO levels (level) VALUES (7)');",
    "parentPort.postMessage('held');",
    "Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);",
    "database.exec('COMMIT');",
    "database.close();"
  ].join("\n");
  private static readonly RIVAL: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const { parentPort, workerData } = require('node:worker_threads');",
    "const database = new DatabaseSync(workerData.file, { timeout: 30000 });",
    "database.exec('BEGIN IMMEDIATE');",
    "parentPort.once('message', () => {",
    "  database.exec(workerData.script);",
    "  database.exec('COMMIT');",
    "  database.close();",
    "});",
    "parentPort.postMessage('held');"
  ].join("\n");
  private static readonly GENUINE: string = "levels-before-migration-2-20261001T080000Z.sqlite";
  private static readonly SECOND: string = "INSERT INTO levels (level) VALUES (20); INSERT INTO migration_history VALUES (2, 'second');";
  private static readonly THIRD: string = "INSERT INTO levels (level) VALUES (30); INSERT INTO migration_history VALUES (3, 'third');";
  private static readonly FIRST: string =
    "CREATE TABLE levels (level INTEGER NOT NULL) STRICT; INSERT INTO levels VALUES (1); INSERT INTO migration_history VALUES (1, 'first');";
  private static readonly RIVALS: ReadonlyMap<string, string> = new Map([
    ["first", MigratedDatabaseTests.FIRST],
    ["all", `${MigratedDatabaseTests.FIRST}${MigratedDatabaseTests.SECOND}${MigratedDatabaseTests.THIRD}`],
    ["second", MigratedDatabaseTests.SECOND],
    ["second and third", `${MigratedDatabaseTests.SECOND}${MigratedDatabaseTests.THIRD}`],
    ["third", MigratedDatabaseTests.THIRD],
    ["unknown", "INSERT INTO migration_history VALUES (2, 'other');"]
  ]);
  private static readonly THREE: readonly Migration[] = [
    new Migration("first", ["CREATE TABLE levels (level INTEGER NOT NULL) STRICT", "INSERT INTO levels VALUES (1)"]),
    new Migration("second", ["INSERT INTO levels VALUES (2)"]),
    new Migration("third", ["INSERT INTO levels VALUES (3)"])
  ];
  private static readonly READER: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const { parentPort, workerData } = require('node:worker_threads');",
    "const database = new DatabaseSync(workerData.file);",
    "database.exec('BEGIN');",
    "database.prepare('SELECT count(*) FROM notes').get();",
    "parentPort.postMessage('reading');",
    "Atomics.wait(new Int32Array(workerData.release), 0, 0);",
    "database.exec('COMMIT');",
    "database.close();"
  ].join("\n");
  private static readonly WRITER: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const { parentPort, workerData } = require('node:worker_threads');",
    "const database = new DatabaseSync(workerData.file, { timeout: 30000 });",
    "database.exec('BEGIN IMMEDIATE');",
    "parentPort.postMessage('writing');",
    "Atomics.wait(new Int32Array(workerData.release), 0, 0);",
    "database.exec('COMMIT');",
    "database.close();"
  ].join("\n");

  @TestMethod
  public async createsWithoutFlushingMigratesWithoutFlushingEachCommitAndFlushesEachCommitOnceOpen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const created = await ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS]);
    const createdLevel = String(created.read("PRAGMA synchronous")?.["synchronous"]);
    created.close();

    using reopened = await ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS, MigratedDatabaseTests.LEVELS_AGAIN]);

    Assert.areEqual("0,1", reopened.readAll("SELECT level FROM levels").map(t => String(t["level"])).join(","));
    Assert.areEqual("2", createdLevel);
    Assert.areEqual("2", String(reopened.read("PRAGMA synchronous")?.["synchronous"]));
  }

  @TestMethod
  public async runsAnUnflushedChangeWithoutFlushingItsCommitAndFlushesEachCommitAfterIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "levels", [MigratedDatabaseTests.LEVELS]);

    database.runUnflushed(MigratedDatabaseTests.READ_LEVEL);
    const afterChange = String(database.read("PRAGMA synchronous")?.["synchronous"]);
    Assert.throws(() => database.runUnflushed("INSERT INTO levels (level) VALUES (NULL)"), Error);
    database.run(MigratedDatabaseTests.READ_LEVEL);

    Assert.areEqual("0,1,2", database.readAll("SELECT level FROM levels").map(t => String(t["level"])).join(","));
    Assert.areEqual("2", afterChange);
    Assert.areEqual("2", String(database.read("PRAGMA synchronous")?.["synchronous"]));
  }

  @TestMethod
  public async runsAnUnflushedChangeInsideATransactionAsPartOfItAndLeavesItsCommitFlushed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "levels", [MigratedDatabaseTests.LEVELS]);

    const changes = database.transaction(() => Number(database.runUnflushed(MigratedDatabaseTests.READ_LEVEL).changes));
    Assert.throws(() => database.transaction(() => {
      database.runUnflushed(MigratedDatabaseTests.READ_LEVEL);
      throw new Error("rolled back");
    }), Error);

    Assert.areEqual(1, changes);
    Assert.areEqual("0,2", database.readAll("SELECT level FROM levels").map(t => String(t["level"])).join(","));
    Assert.areEqual("2", String(database.read("PRAGMA synchronous")?.["synchronous"]));
  }

  @TestMethod
  public async savesInTheBackgroundUntilItClosesAndKeepsWhatItSaved(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const database = await ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS]);
    const saves = database.backgroundSaves;
    await Promise.all([saves.readyAsync(), saves.savedAsync()]);

    saves.start();
    saves.start();
    await saves.readyAsync();
    database.run(MigratedDatabaseTests.READ_LEVEL);
    database.runUnflushed(MigratedDatabaseTests.READ_LEVEL);
    database.transaction(() => database.run(MigratedDatabaseTests.READ_LEVEL).changes);
    await saves.savedAsync();
    const settings = MigratedDatabaseTests.readSaveSettings(database);
    database.run(MigratedDatabaseTests.READ_LEVEL);
    const last = saves.savedAsync();
    database.close();
    await Promise.all([last, saves.savedAsync()]);
    using reopened = await ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS]);

    Assert.areEqual("1,0", settings);
    Assert.areEqual("0,1,1,1,1", reopened.readAll("SELECT level FROM levels").map(t => String(t["level"])).join(","));
    Assert.areEqual("2,1000", MigratedDatabaseTests.readSaveSettings(reopened));
  }

  @TestMethod
  public leavesADatabaseWithoutBackgroundSavesUsable(): void {
    const database: IModuleDatabase = new EarlierModuleDatabaseFixture();

    Assert.isUndefined(database.backgroundSaves);
  }

  @TestMethod
  public async waitsForAnotherConnectionToLetGoRatherThanFailingBusy(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using database = await ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS]);
    const holder = new Worker(MigratedDatabaseTests.HOLDER, { eval: true, workerData: directory.locateModuleDatabase("levels") });
    const ended = once(holder, "exit");
    await once(holder, "message");

    database.run("INSERT INTO levels (level) VALUES (?)", 9);
    await ended;

    Assert.areEqual("0,7,9", database.readAll("SELECT level FROM levels ORDER BY rowid").map(t => String(t["level"])).join(","));
  }

  @TestMethod
  @TestData("second and third", "1,20,30", "")
  @TestData("second", "1,20,3", "levels-before-migration-3-20261002T080910Z.sqlite")
  @TestData("unknown", "refused", "")
  public async readsTheHistoryAgainOnceAnotherOpenerThatHeldTheWriterCommits(name: string, levels: string, made: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigratedDatabaseTests.prepareRaceAsync(folder.path, 1);
    const workerData = { file: directory.locateModuleDatabase("levels"), script: MigratedDatabaseTests.RIVALS.get(name) };
    const rival = new Worker(MigratedDatabaseTests.RIVAL, { eval: true, workerData });
    const ended = once(rival, "exit");
    await once(rival, "message");
    const prepare = MigrationHistory.prepare.bind(MigrationHistory);
    let reads = 0;
    const reading = mock.method(MigrationHistory, "prepare", (...values: Parameters<typeof MigrationHistory.prepare>): readonly string[] => {
      const applied = prepare(...values);
      if (++reads === 1)
        rival.postMessage("commit");
      return applied;
    });

    let read: string;
    try {
      read = await MigratedDatabaseTests.openRaceAsync(directory);
    }
    finally {
      reading.mock.restore();
      await ended;
    }

    Assert.areEqual(levels, read, name);
    Assert.areEqual([MigratedDatabaseTests.GENUINE, made].filter(t => t.length > 0).join(), await MigratedDatabaseTests.listBackupsAsync(directory), name);
  }

  @TestMethod
  @TestData("all", 0, 1, "1,20,30", "")
  @TestData("first", 0, 1, "1,2,3", "levels-before-migration-2-20261002T080910Z.sqlite")
  @TestData("third", 1, 2, "1,2,30", "levels-before-migration-2-20261002T080910Z.sqlite")
  @TestData("second", 0, 2, "1,20,3", "levels-before-migration-3-20261002T080910Z.sqlite")
  public async skipsWhatAnotherOpenerCommitsBeforeEachMigration(
    name: string, count: number, turn: number, levels: string, made: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigratedDatabaseTests.prepareRaceAsync(folder.path, count);
    using _rival = new RivalOpenerFixture(directory.locateModuleDatabase("levels"), turn, String(MigratedDatabaseTests.RIVALS.get(name)));

    const read = await MigratedDatabaseTests.openRaceAsync(directory);

    Assert.areEqual(levels, read, name);
    Assert.areEqual(made, (await MigratedDatabaseTests.listBackupsAsync(directory)).split(",").filter(t => t !== MigratedDatabaseTests.GENUINE).join(), name);
  }

  @TestMethod
  public async namesTheFileAndTheCodeWhenSqliteFailsToReadOrWriteIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const name = path.basename(directory.locateModuleDatabase("notes"));
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const thrown = Assert.throws(() => database.transaction(() => {
      throw SqliteIoFailureFixture.create(778);
    }), DatabaseIoException);
    using _failure = new SqliteIoFailureFixture(name);

    const failures = [
      Assert.throws(() => database.read("SELECT title FROM notes"), DatabaseIoException),
      Assert.throws(() => database.readAll("SELECT title FROM notes"), DatabaseIoException),
      Assert.throws(() => database.run("INSERT INTO notes (title) VALUES (?)", "First"), DatabaseIoException),
      Assert.throws(() => database.transaction(() => 1), DatabaseIoException)
    ];

    Assert.areEqual(`${name},${name},${name},${name}`, failures.map(t => path.basename(t.file)).join(","));
    Assert.areEqual(`The database ${failures[0]?.file} failed: disk I/O error (SQLite code 266, SQLITE_IOERR_READ).`, failures[0]?.message);
    Assert.areEqual(`${name} 778`, `${path.basename(thrown.file)} ${thrown.errcode}`);
  }

  @TestMethod
  public async namesTheBackupsTemporaryCopyNotTheDatabaseWhenSqliteFailsToWriteItBeforeAMigration(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS])).close();
    const copy = "levels-before-migration-2-20261002T080910Z.sqlite.tmp";
    using _failure = new SqliteIoFailureFixture(copy);

    const exception = await Assert.throwsAsync(
      () => ModuleDatabase.openAsync(directory, "levels", [MigratedDatabaseTests.LEVELS, MigratedDatabaseTests.LEVELS_AGAIN], MigratedDatabaseTests.MOMENT, new TextOutputFixture()),
      DatabaseIoException);

    Assert.areEqual(path.join(directory.backupsFolder, copy), exception.file);
  }

  @TestMethod
  public namesAnInMemoryDatabaseAsSqliteDoesWhenItFailsToReadOrWrite(): void {
    using database = new MemoryDatabaseFixture();

    const exception = Assert.throws(() => database.transaction(() => {
      throw SqliteIoFailureFixture.create(266);
    }), DatabaseIoException);

    Assert.areEqual(":memory:", exception.file);
  }

  @TestMethod
  public async rejectsAnOpeningWithTheFileAndTheCodeWhenSqliteFailsToReadOrWriteIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const name = path.basename(directory.locateModuleDatabase("notes"));
    using _failure = new SqliteIoFailureFixture(name);

    const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]), DatabaseIoException);

    Assert.areEqual(`${name} 266`, `${path.basename(exception.file)} ${exception.errcode}`);
  }

  @TestMethod
  public async flushesANewDatabasesFileBeforeItsFirstCommitButNotWhileItOpensNorAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using held = new HeldFlushFixture(file);
    using flushes = new CheckpointFixture(() => String(statSync(file).size));
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    await new Promise(resolve => setImmediate(resolve));
    const created = String(statSync(file).size);
    const opened = flushes.flushes.length;

    database.run("INSERT INTO notes (title) VALUES (?)", "First");
    database.transaction(() => database.run("INSERT INTO notes (title) VALUES (?)", "Second"));

    Assert.areEqual(0, opened);
    Assert.areEqual(created, flushes.flushes.join(","));
    Assert.isTrue(statSync(file).size > Number(created));
    Assert.areEqual(file, held.held.join(","));
    held.release();
    Assert.isTrue(await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));
    database.close();
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    reopened.run("INSERT INTO notes (title) VALUES (?)", "Third");
    Assert.areEqual(created, flushes.flushes.join(","));
    Assert.areEqual(file, held.held.join(","));
    Assert.areEqual("First,Second,Third", reopened.readAll("SELECT title FROM notes ORDER BY id").map(t => t["title"]).join(","));
  }

  @TestMethod
  public async keepsTheWholeLogOfALargeNewDatabaseForItsFlush(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const large = new Migration("create-large", ["CREATE TABLE large (content BLOB NOT NULL) STRICT", "INSERT INTO large VALUES (zeroblob(8000000))", "PRAGMA wal_autocheckpoint = 1", "PRAGMA auto_vacuum = FULL"]);
    using _held = new HeldFlushFixture(file);
    using flushes = new CheckpointFixture(() => String(statSync(file).size));

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, large]);
    const limit = database.read("PRAGMA wal_autocheckpoint")?.["wal_autocheckpoint"];
    const mode = database.read("PRAGMA auto_vacuum")?.["auto_vacuum"];

    Assert.areEqual(1, flushes.flushes.length);
    Assert.isTrue(Number(flushes.flushes[0]) < 1_000_000, flushes.flushes.join(","));
    Assert.isTrue(statSync(file).size > 8_000_000, String(statSync(file).size));
    Assert.areEqual("1000", String(limit));
    Assert.areEqual("2", String(mode));
  }

  @TestMethod
  public async flushesANewDatabaseThatClosesBeforeItsFlush(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const failing = new Migration("fail", ["CREATE TABLE notes (id INTEGER) STRICT"]);
    using _failedFlush = new HeldFlushFixture(directory.locateModuleDatabase("failed"));
    using _closedFlush = new HeldFlushFixture(directory.locateModuleDatabase("closed"));
    using closes = new CloseFixture();

    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "failed", [ModuleDatabaseFixture.NOTES, failing]), MigrationException);
    const closed = await ModuleDatabase.openAsync(directory, "closed", [ModuleDatabaseFixture.NOTES]);
    closed.close();
    const used = await ModuleDatabase.openAsync(directory, "used", [ModuleDatabaseFixture.NOTES]);
    used.run("INSERT INTO notes (title) VALUES (?)", "Kept");
    used.close();

    Assert.areEqual("2 1", closes.read(directory.locateModuleDatabase("failed")));
    Assert.areEqual("2 1", closes.read(directory.locateModuleDatabase("closed")));
    Assert.areEqual("2 0", closes.read(directory.locateModuleDatabase("used")));
  }

  @TestMethod
  public async movesTheLogIntoANewDatabasesFileWhenItClosesWhileAnotherConnectionReadsIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using _held = new HeldFlushFixture(file);
    const database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const created = statSync(file).size;
    using reader = new DatabaseSync(file);
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();

    database.close();

    Assert.isTrue(statSync(file).size > created, `${statSync(file).size} of ${created} bytes`);
    Assert.areEqual("0 0", MigratedDatabaseTests.readUnmoved(file));
  }

  @TestMethod
  public async flushesALogThatAnotherConnectionKeptFromTheCloseOnceThatConnectionLetsGo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using held = new HeldFlushFixture(file);
    const closed = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    using reader = new DatabaseSync(file);
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();
    const writer = new DatabaseSync(file);
    writer.exec("INSERT INTO notes (title) VALUES ('After the reader began')");
    writer.close();
    closed.close();
    const left = MigratedDatabaseTests.readUnmoved(file);

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    Assert.isTrue(await WaitFixture.untilAsync(() => held.held.length === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));
    using flushes = new CheckpointFixture(() => "flushed");
    database.run("INSERT INTO notes (title) VALUES (?)", "While the reader holds the log");
    database.transaction(() => database.run("INSERT INTO notes (title) VALUES (?)", "In a transaction"));
    const tried = flushes.flushes.length;
    reader.exec("COMMIT");
    const count = database.read("SELECT count(*) AS count FROM notes")?.["count"];
    database.read("SELECT count(*) FROM notes");

    Assert.areNotEqual("0 0", left);
    Assert.areEqual(2, tried);
    Assert.areEqual(3, flushes.flushes.length);
    Assert.areEqual(3, Number(count));
    Assert.areEqual("0 0", MigratedDatabaseTests.readUnmoved(file));
  }

  @TestMethod
  public async letsAWriteThroughAtOnceWhileAnOlderReaderKeepsALeftLogFromItsFlushInTheBackground(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using held = new HeldFlushFixture(file);
    const closed = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    using reader = new DatabaseSync(file);
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();
    const writer = new DatabaseSync(file);
    writer.exec("INSERT INTO notes (title) VALUES ('After the reader began')");
    writer.close();
    closed.close();
    const diagnostics = new TextOutputFixture();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], new Date(), diagnostics);
    held.release();
    const hasEnded = await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS);
    using other = new DatabaseSync(file, { timeout: 0 });
    other.exec("INSERT INTO notes (title) VALUES ('While the reader is open')");
    database.run("INSERT INTO notes (title) VALUES (?)", "While the reader is open too");
    const unmoved = MigratedDatabaseTests.readUnmoved(file);
    reader.exec("COMMIT");
    const count = database.read("SELECT count(*) AS count FROM notes")?.["count"];

    Assert.isTrue(hasEnded);
    Assert.areNotEqual("0 0", unmoved);
    Assert.areEqual(3, Number(count));
    Assert.areEqual("0 0", MigratedDatabaseTests.readUnmoved(file));
    Assert.areEqual(String.empty, diagnostics.text);
  }

  @TestMethod
  public async refusesAStatementWhoseFlushOfALeftLogFailsForAnotherReasonThanABusyDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using _held = new HeldFlushFixture(file);
    using other = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    using flushes = new CheckpointFixture(() => "flushed");
    flushes.failOnce("EIO");

    const failure = Assert.throws(() => database.run("INSERT INTO notes (title) VALUES (?)", "Refused"), Error);

    Assert.areEqual("EIO: failed by the test", failure.message);
    Assert.areEqual(0, Number(other.read("SELECT count(*) AS count FROM notes")?.["count"]));
  }

  @TestMethod
  public async refusesAFirstWriteWhoseFlushFailsAndFlushesAgainOnTheNext(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using held = new HeldFlushFixture(directory.locateModuleDatabase("notes"));
    using flushes = new CheckpointFixture(() => "flushed");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    flushes.failOnce("EIO");
    const refused = Assert.throws(() => database.transaction(() => database.run("INSERT INTO notes (title) VALUES (?)", "Rolled back")), Error);
    flushes.failOnce("EIO");
    Assert.throws(() => database.run("INSERT INTO notes (title) VALUES (?)", "Never run"), Error);
    database.run("INSERT INTO notes (title) VALUES (?)", "Kept");
    database.run("INSERT INTO notes (title) VALUES (?)", "Kept too");

    Assert.areEqual("EIO: failed by the test", refused.message);
    Assert.areEqual("flushed,flushed,flushed", flushes.flushes.join(","));
    Assert.areEqual("Kept,Kept too", database.readAll("SELECT title FROM notes ORDER BY id").map(t => t["title"]).join(","));
    Assert.areEqual(0, held.settled);
  }

  @TestMethod
  public async flushesANewDatabasesFileBeforeAWriteThroughAReadAndRefusesItWhenThatFlushFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using held = new HeldFlushFixture(file);
    using flushes = new CheckpointFixture(() => String(statSync(file).size));
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const created = String(statSync(file).size);

    flushes.failOnce("EIO");
    const refused = Assert.throws(() => database.read("INSERT INTO notes (title) VALUES (?) RETURNING id", "Never run"), Error);
    const written = database.read("INSERT INTO notes (title) VALUES (?) RETURNING id", "Through read");
    database.readAll("INSERT INTO notes (title) VALUES (?) RETURNING id", "Through readAll");

    Assert.areEqual("EIO: failed by the test", refused.message);
    Assert.isTrue(statSync(file).size > Number(created));
    Assert.areEqual("1", String(written?.["id"]));
    Assert.areEqual("Through read,Through readAll", database.readAll("SELECT title FROM notes ORDER BY id").map(t => t["title"]).join(","));
    Assert.areEqual(`${created},${created}`, flushes.flushes.join(","));
    Assert.areEqual(0, held.settled);
  }

  @TestMethod
  public async saysWhenItCouldNotFlushANewDatabaseAndFlushesItOnTheFirstWrite(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const output = new TextOutputFixture();
    using held = new HeldFlushFixture(file);
    using flushes = new CheckpointFixture(() => "flushed");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);

    held.fail("EIO");
    Assert.isTrue(await WaitFixture.untilAsync(() => output.text.length > 0, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));
    database.run("INSERT INTO notes (title) VALUES (?)", "Flushed first");

    Assert.areEqual(`The runtime could not flush the database ${file} to disk in the background, so its first write flushes it: Error: EIO: held by the test\n`, output.text);
    Assert.areEqual("flushed", flushes.flushes.join(","));
  }

  @TestMethod
  public async runsAFirstWriteOnceACheckpointThatIsStillRunningEnds(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _held = new HeldFlushFixture(directory.locateModuleDatabase("notes"));
    using flushes = new CheckpointFixture(() => "flushed");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    flushes.stayBusyOnce();
    database.run("INSERT INTO notes (title) VALUES (?)", "Kept");

    Assert.areEqual("Kept", database.readAll("SELECT title FROM notes").map(t => t["title"]).join(","));
    Assert.areEqual("flushed,flushed", flushes.flushes.join(","));
  }

  @TestMethod
  public async staysQuietWhenAFirstWriteFlushedTheFileBeforeTheBackgroundFlushFailed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const output = new TextOutputFixture();
    using held = new HeldFlushFixture(file);
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);
    Assert.isTrue(await WaitFixture.untilAsync(() => held.held.length === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));

    database.run("INSERT INTO notes (title) VALUES (?)", "Flushed first");
    held.fail("EIO");
    Assert.isTrue(await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));
    await new Promise(resolve => setImmediate(resolve));

    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async keepsItsLockOnANewDatabaseThroughTheFlushOfItsFirstStatement(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    {
      using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
      database.run("INSERT INTO notes (title) VALUES (?)", "Kept");

      Assert.areEqual("held", DatabaseLockFixture.read(file));
    }

    using reopened = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    Assert.areEqual("Kept", reopened.readAll("SELECT title FROM notes").map(t => t["title"]).join(","));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async keepsItsLockOnANewDatabaseThroughTheFlushInTheBackground(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using held = new HeldFlushFixture(file);
    using flushes = new CheckpointFixture(() => "flushed");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const created = statSync(file).size;

    held.release();
    Assert.isTrue(await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));
    const lock = DatabaseLockFixture.read(file);
    database.run("INSERT INTO notes (title) VALUES (?)", "Kept");

    Assert.areEqual("held", lock);
    Assert.isTrue(statSync(file).size > created);
    Assert.areEqual(String.empty, flushes.flushes.join(","));
  }

  @TestMethod
  public async startsNoFlushForADatabaseThatClosedOrRanAStatementFirst(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using closedHeld = new HeldFlushFixture(directory.locateModuleDatabase("closed"));
    (await ModuleDatabase.openAsync(directory, "closed", [ModuleDatabaseFixture.NOTES])).close();
    await new Promise(resolve => setImmediate(resolve));
    using usedHeld = new HeldFlushFixture(directory.locateModuleDatabase("used"));
    using used = await ModuleDatabase.openAsync(directory, "used", [ModuleDatabaseFixture.NOTES]);
    used.read("SELECT 1");
    await new Promise(resolve => setImmediate(resolve));

    Assert.areEqual(String.empty, [...closedHeld.held, ...usedHeld.held].join(","));
  }

  @TestMethod
  public async leavesNothingInItsFolderOnceItClosesWhileItsFlushRunsInTheBackground(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const diagnostics = new TextOutputFixture();
    using held = new HeldFlushFixture(file);
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, diagnostics);
    const writer = new DatabaseSync(file);
    writer.exec("BEGIN IMMEDIATE");
    held.release();
    const hasStarted = await WaitFixture.untilAsync(() => held.flushes[0]?.state[Resources.flushStateIndex] === Resources.flushRunning, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS);

    database.close();
    writer.exec("ROLLBACK");
    writer.close();
    const left = readdirSync(path.dirname(file)).join(",");
    await rm(path.dirname(file), { recursive: true });
    const hasEnded = await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS);

    Assert.isTrue(hasStarted);
    Assert.areEqual(path.basename(file), left);
    Assert.isTrue(hasEnded);
    Assert.isFalse(existsSync(path.dirname(file)));
    Assert.areEqual(String.empty, diagnostics.text);
  }

  @TestMethod
  public async neverOpensItsFileInTheBackgroundOnceItHasClosed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using held = new HeldFlushFixture(file);
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const isHeld = await WaitFixture.untilAsync(() => held.held.length === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS);

    database.close();
    held.release();
    const hasEnded = await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS);

    Assert.isTrue(isHeld);
    Assert.isTrue(hasEnded);
    Assert.areEqual(Resources.flushStopped, held.flushes[0]?.state[Resources.flushStateIndex]);
  }

  @TestMethod
  public async staysQuietWhenTheDatabaseClosesBeforeItsFlushFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const output = new TextOutputFixture();
    using held = new HeldFlushFixture(file);
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);
    Assert.isTrue(await WaitFixture.untilAsync(() => held.held.length === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));

    database.close();
    held.fail("EIO");
    Assert.isTrue(await WaitFixture.untilAsync(() => held.settled === 1, MigratedDatabaseTests.WAIT_LIMIT_MILLISECONDS));
    await new Promise(resolve => setImmediate(resolve));

    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async opensAZeroedFileWithItsDataWhenSqliteReadsItWithItsLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const [contents, log] = await MigratedDatabaseTests.writeLoggedDatabaseAsync();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, Buffer.alloc(contents.length));
    await writeFile(`${file}-wal`, log);
    const output = new TextOutputFixture();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);

    Assert.areEqual("Kept in the log", database.readAll("SELECT title FROM notes").map(t => t["title"]).join(","));
    Assert.isFalse((await readdir(path.dirname(file))).some(t => t.includes("unreadable")));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async movesAnEmptyFileAsideWithItsLogAndCreatesTheDatabaseAnew(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const [, log] = await MigratedDatabaseTests.writeLoggedDatabaseAsync();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, String.empty);
    await writeFile(`${file}-wal`, log);
    const output = new TextOutputFixture();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);

    const kept = `${file}-unreadable-20261002T080910Z`;
    Assert.areEqual(0, database.readAll("SELECT title FROM notes").length);
    Assert.areEqual("notes.sqlite,notes.sqlite-wal", (await readdir(kept)).sort().join(","));
    Assert.areEqual(0, (await readFile(path.join(kept, "notes.sqlite"))).length);
    Assert.isTrue(log.equals(await readFile(path.join(kept, "notes.sqlite-wal"))));
    Assert.areEqual(`The database ${file} had no first page SQLite could read, so the runtime moved it, with its log if it had one, to ${kept} and created it anew.\n`, output.text);
  }

  @TestMethod
  public async failsWhenAFileCannotBeMovedAsideForAnotherReason(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, String.empty);
    await writeFile(`${file}-wal`, "no write-ahead log");
    using held = new HeldRenameFixture(path.join(`${file}-unreadable-20261002T080910Z`, "notes.sqlite-wal"), ["EIO"]);

    const error = await Assert.throwsAsync(
      () => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, new TextOutputFixture()), Error);

    Assert.areEqual("EIO", ErrorCodeFixture.of(error));
    Assert.areEqual(1, held.attempts);
  }

  @TestMethod
  public async failsWhenTheFileCannotBeMeasuredForAnotherReason(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const failure = new RangeError("The file cannot be measured.");
    using _stat = new FailedStatFixture(file, failure);

    const error = await Assert.throwsAsync(
      () => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, new TextOutputFixture()), RangeError);

    Assert.areEqual(failure, error);
    Assert.isFalse(existsSync(file));
  }

  @TestMethod
  public async movesAZeroedFileAsideWithALogSqliteCannotReadButOpensAnEmptyFileWhereItIs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const empty = directory.locateModuleDatabase("drafts");
    await mkdir(path.dirname(file), { recursive: true });
    await mkdir(path.dirname(empty), { recursive: true });
    await writeFile(file, Buffer.alloc(4_096));
    await writeFile(`${file}-wal`, "no write-ahead log");
    await writeFile(empty, String.empty);
    const output = new TextOutputFixture();

    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);
    using drafts = await ModuleDatabase.openAsync(directory, "drafts", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, output);

    const kept = `${file}-unreadable-20261002T080910Z`;
    Assert.areEqual("create-notes", database.appliedMigrations.join(","));
    Assert.areEqual("create-notes", drafts.appliedMigrations.join(","));
    Assert.isTrue((await readdir(kept)).includes("notes.sqlite-wal"));
    Assert.areEqual(4_096, (await readFile(path.join(kept, "notes.sqlite"))).filter(t => t === 0).length);
    Assert.areEqual("no write-ahead log", await readFile(path.join(kept, "notes.sqlite-wal"), "utf8"));
    Assert.isFalse((await readdir(path.dirname(empty))).some(t => t.includes("unreadable")));
    Assert.areEqual(`The database ${file} had no first page SQLite could read, so the runtime moved it, with its log if it had one, to ${kept} and created it anew.\n`, output.text);
  }

  @TestMethod
  public async refusesADamagedOrLargeFileAndLeavesItWhereItIs(): Promise<void> {
    const damaged = [
      Buffer.concat([Buffer.from("SQLite format 3\u0000"), Buffer.alloc(4_080, 0xff)]),
      Buffer.from("not a database"),
      Buffer.alloc(65_537)
    ];
    for (const contents of damaged) {
      await using folder = await TemporaryFolderFixture.createAsync();
      const directory = new DataDirectory(folder.path);
      const file = directory.locateModuleDatabase("notes");
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, contents);

      await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]), Error);

      Assert.isTrue(contents.equals(await readFile(file)));
      Assert.isFalse((await readdir(path.dirname(file))).some(t => t.includes("unreadable")));
    }
  }

  @TestMethod
  public async commitsATransactionAndRollsItBackWhenItsActionThrows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);

    const count = database.transaction(() => {
      database.run("INSERT INTO notes (title) VALUES (?)", "First");
      database.run("INSERT INTO notes (title) VALUES (?)", "Second");
      return database.readAll("SELECT id FROM notes").length;
    });
    const failure = Assert.throws(() => database.transaction(() => {
      database.run("INSERT INTO notes (title) VALUES (?)", "Third");
      throw new RangeError("stop");
    }), RangeError);

    Assert.areEqual(2, count);
    Assert.areEqual("stop", failure.message);
    Assert.areEqual("First,Second", database.readAll("SELECT title FROM notes ORDER BY id").map(t => t["title"]).join(","));
  }

  @TestMethod
  public async refusesATransactionWhoseActionReturnsAThenableAndCommitsNothing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);
    const sneaky = (): unknown => {
      database.run("INSERT INTO notes (title) VALUES (?)", "Too early");
      return { then: (): void => undefined };
    };

    const failure = Assert.throws(() => database.transaction(sneaky), ArgumentException);

    Assert.isTrue(failure.message.startsWith("A transaction's action must finish before it returns"));
    Assert.areEqual(0, database.readAll("SELECT title FROM notes").length);
    database.transaction(() => database.run("INSERT INTO notes (title) VALUES (?)", "After"));
    Assert.areEqual(1, database.readAll("SELECT title FROM notes").length);
  }

  @TestMethod
  public async opensWithDeletedBytesZeroedAndIncrementalAutoVacuum(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.areEqual("1", String(database.read("PRAGMA secure_delete")?.["secure_delete"]));
    Assert.areEqual("2", String(database.read("PRAGMA auto_vacuum")?.["auto_vacuum"]));
  }

  @TestMethod
  public async leavesNoTextOfADeletedRowAndShrinksTheFileOnceItsSpaceIsReclaimed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    database.run("INSERT INTO notes (title) VALUES (?)", MigratedDatabaseTests.LARGE_TITLE);
    database.read("PRAGMA wal_checkpoint(TRUNCATE)");
    const before = statSync(file).size;

    database.run("DELETE FROM notes");
    await database.reclaimSpaceAsync();

    Assert.areEqual("0", String(database.read("PRAGMA freelist_count")?.["freelist_count"]));
    Assert.isTrue(statSync(file).size * 4 < before, `${statSync(file).size} of ${before} bytes`);
    Assert.areEqual(0, statSync(`${file}-wal`).size);
    Assert.isFalse((await readFile(file)).includes(MigratedDatabaseTests.LARGE_TITLE_MARK));
  }

  @TestMethod
  public async rejectsAReclaimWhoseLogAnotherConnectionKeepsAndWritesItBackOnTheNext(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    database.run("PRAGMA busy_timeout = 0");
    database.run("INSERT INTO notes (title) VALUES (?)", "Kept in the log");
    const release = new SharedArrayBuffer(4);
    const reader = new Worker(MigratedDatabaseTests.READER, { eval: true, workerData: { file, release } });
    const ended = once(reader, "exit");
    await once(reader, "message");

    let failure: DatabaseBusyException;
    let logged: number;
    try {
      failure = await Assert.throwsAsync(() => database.reclaimSpaceAsync(), DatabaseBusyException);
      logged = statSync(`${file}-wal`).size;
    }
    finally {
      Atomics.store(new Int32Array(release), 0, 1);
      Atomics.notify(new Int32Array(release), 0);
      await ended;
    }
    await database.reclaimSpaceAsync();

    Assert.areEqual(path.basename(file), path.basename(failure.file));
    Assert.isTrue(logged > 0);
    Assert.areEqual(0, statSync(`${file}-wal`).size);
  }

  @TestMethod
  public async rejectsAReclaimThatAWriterHoldsOffAndFreesThePagesOnTheNext(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    database.run("PRAGMA busy_timeout = 0");
    database.run("INSERT INTO notes (title) VALUES (?)", MigratedDatabaseTests.LARGE_TITLE);
    database.run("DELETE FROM notes");
    const release = new SharedArrayBuffer(4);
    const writer = new Worker(MigratedDatabaseTests.WRITER, { eval: true, workerData: { file, release } });
    const ended = once(writer, "exit");
    await once(writer, "message");

    let failure: DatabaseBusyException;
    let held: number;
    try {
      failure = await Assert.throwsAsync(() => database.reclaimSpaceAsync(), DatabaseBusyException);
      held = Number(database.read("PRAGMA freelist_count")?.["freelist_count"]);
    }
    finally {
      Atomics.store(new Int32Array(release), 0, 1);
      Atomics.notify(new Int32Array(release), 0);
      await ended;
    }
    await database.reclaimSpaceAsync();

    Assert.areEqual(path.basename(file), path.basename(failure.file));
    Assert.isTrue(held > 0);
    Assert.areEqual("0", String(database.read("PRAGMA freelist_count")?.["freelist_count"]));
  }

  @TestMethod
  public async rejectsAReclaimThatSqliteFailsToReadWithTheFilesIoFailure(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    using _failure = new SqliteIoFailureFixture(path.basename(file));

    const failure = await Assert.throwsAsync(() => database.reclaimSpaceAsync(), DatabaseIoException);

    Assert.areEqual(path.basename(file), path.basename(failure.file));
  }

  @TestMethod
  public async convertsAFileInAnotherAutoVacuumModeOnceKeepingItsRows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.close();
    const older = new DatabaseSync(file);
    older.exec("PRAGMA auto_vacuum = NONE");
    older.exec("VACUUM");
    older.prepare("INSERT INTO notes (title) VALUES (?)").run("Older row");
    older.close();

    const converted = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    const logged = statSync(`${file}-wal`).size;
    const mode = String(converted.read("PRAGMA auto_vacuum")?.["auto_vacuum"]);
    converted.run("INSERT INTO notes (title) VALUES (?)", MigratedDatabaseTests.LARGE_TITLE);
    converted.run("DELETE FROM notes WHERE title = ?", MigratedDatabaseTests.LARGE_TITLE);
    const freed = Number(converted.read("PRAGMA freelist_count")?.["freelist_count"]);
    converted.close();
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.areEqual("2", mode);
    Assert.areEqual(0, logged);
    Assert.areEqual("Older row", reopened.readAll("SELECT title FROM notes").map(t => t["title"]).join(","));
    Assert.isTrue(freed > 0);
    Assert.areEqual(freed, Number(reopened.read("PRAGMA freelist_count")?.["freelist_count"]));
  }

  @TestMethod
  public async opensAFileInItsOldModeWhenItsConversionFailsAndConvertsItOnTheNextOpen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    const older = new DatabaseSync(file);
    older.exec("PRAGMA auto_vacuum = NONE");
    older.exec("VACUUM");
    older.prepare("INSERT INTO notes (title) VALUES (?)").run("Older row");
    older.close();
    const diagnostics = new TextOutputFixture();

    const kept = await MigratedDatabaseTests.openWithFailingVacuumAsync(directory, diagnostics);
    const oldMode = String(kept.read("PRAGMA auto_vacuum")?.["auto_vacuum"]);
    const oldRows = kept.readAll("SELECT title FROM notes").map(t => t["title"]).join(",");
    kept.close();
    using converted = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.areEqual("0", oldMode);
    Assert.areEqual("Older row", oldRows);
    Assert.areEqual(`The runtime could not convert the database ${file} to incremental auto_vacuum, so it opened in its old mode, where freed space stays in the file, and the next open tries again: Error: database or disk is full\n`, diagnostics.text);
    Assert.areEqual("2", String(converted.read("PRAGMA auto_vacuum")?.["auto_vacuum"]));
    Assert.areEqual("Older row", converted.readAll("SELECT title FROM notes").map(t => t["title"]).join(","));
  }

  @TestMethod
  @TestData("none", "1,2,3")
  @TestData("all", "1,20,30")
  public async opensANewDatabaseWhoseHistoryAnotherOpenerCreatesRightAfterItsTablesWereListed(name: string, levels: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigratedDatabaseTests.prepareRaceAsync(folder.path, 0);
    const script = `${Resources.createHistoryStatement}; ${MigratedDatabaseTests.RIVALS.get(name) ?? String.empty}`;
    using rival = new RivalAfterStatementFixture(directory.locateModuleDatabase("levels"), Resources.readTablesStatement, script);

    const read = await MigratedDatabaseTests.openRaceAsync(directory);

    Assert.isTrue(rival.hasCommitted, name);
    Assert.areEqual(levels, read, name);
    Assert.areEqual(String.empty, await MigratedDatabaseTests.listBackupsAsync(directory), name);
  }

  private static async prepareRaceAsync(root: string, count: number): Promise<DataDirectory> {
    const directory = new DataDirectory(root);
    if (count > 0)
      (await ModuleDatabase.openAsync(directory, "levels", MigratedDatabaseTests.THREE.slice(0, count))).close();
    await mkdir(directory.backupsFolder, { recursive: true });
    if (count > 0)
      await writeFile(path.join(directory.backupsFolder, MigratedDatabaseTests.GENUINE), "the genuine copy");
    return directory;
  }

  private static async openRaceAsync(directory: DataDirectory): Promise<string> {
    try {
      using database = await ModuleDatabase.openAsync(
        directory, "levels", MigratedDatabaseTests.THREE, MigratedDatabaseTests.MOMENT, new TextOutputFixture());
      return database.readAll("SELECT level FROM levels ORDER BY rowid").map(t => String(t["level"])).join();
    }
    catch (error) {
      if (!(error instanceof UnknownSchemaException))
        throw error;
      return "refused";
    }
  }

  private static async listBackupsAsync(directory: DataDirectory): Promise<string> {
    return (await readdir(directory.backupsFolder)).filter(t => t.endsWith(".sqlite")).sort().join();
  }

  private static readSaveSettings(database: MigratedDatabase): string {
    return [database.read("PRAGMA synchronous")?.["synchronous"], database.read("PRAGMA wal_autocheckpoint")?.["wal_autocheckpoint"]].map(t => String(t)).join(",");
  }

  private static async openWithFailingVacuumAsync(directory: DataDirectory, diagnostics: TextOutputFixture): Promise<ModuleDatabase> {
    using _full = new SqliteStatementFailureFixture("VACUUM", 13, "database or disk is full");
    return await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], MigratedDatabaseTests.MOMENT, diagnostics);
  }

  private static readUnmoved(file: string): string {
    const database = new DatabaseSync(file, { timeout: 0 });
    try {
      const moved = database.prepare("PRAGMA wal_checkpoint(NOOP)").get();
      return `${String(moved?.["busy"])} ${Number(moved?.["log"]) - Number(moved?.["checkpointed"])}`;
    }
    finally {
      database.close();
    }
  }

  private static async writeLoggedDatabaseAsync(): Promise<[Buffer, Buffer]> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const created = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
    created.run("INSERT INTO notes (title) VALUES (?)", "Kept in the log");
    created.close();
    using database = new DatabaseSync(file);
    database.exec("VACUUM");
    return [await readFile(file), await readFile(`${file}-wal`)];
  }
}
