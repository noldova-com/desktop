/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, EraseOutcome, ModuleDatabase } from "@noldova/desktop.runtime";

import { Resources } from "../../../src/resources.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { DisposableSavesFixture } from "../../fixtures/disposable-saves.fixture.js";
import { FailingWorkerStartFixture } from "../../fixtures/failing-worker-start.fixture.js";
import { FolderSpaceFixture } from "../../fixtures/folder-space.fixture.js";
import { LoggedNotesFixture } from "../../fixtures/logged-notes.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { ReplacedTextFixture } from "../../fixtures/replaced-text.fixture.js";
import { RewritingRuntimeFixture } from "../../fixtures/rewriting-runtime.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { VisitsFixture } from "../../fixtures/visits.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class DatabaseRewriteTests {
  private static readonly NAME: string = "notes #1 50% é.sqlite";
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly SHORT_WAIT_MILLISECONDS: number = 100;
  private static readonly BEGUN_LOG_BYTES: number = 1_000_000;
  private static readonly PAGE_BYTES: number = 4_096;

  @TestMethod
  @TestData("a table with indexes", true, false)
  @TestData("rows that grow", false, true)
  @TestData("rows that grow in a table with indexes", true, true)
  public async leavesNothingOfDeletedRowsInTheFileOrItsLog(_name: string, isIndexed: boolean, isGrowing: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const file = directory.locateModuleDatabase("visits");
    const visits = new VisitsFixture(isIndexed, isGrowing);
    using database = await ModuleDatabase.openAsync(directory, "visits", [visits.migration]);
    database.backgroundSaves.start();
    visits.fill(database);
    visits.deleteMarked(database);
    await database.backgroundSaves.savedAsync();
    await database.backgroundSaves.readyAsync();
    await database.reclaimSpaceAsync();
    const before = VisitsFixture.countRests(file);

    const outcome = await database.backgroundSaves.eraseDeletedAsync();
    const after = VisitsFixture.countRests(file) + VisitsFixture.countRests(`${file}-wal`);
    await database.backgroundSaves.readyAsync();
    const isLeft = existsSync(`${file}-rewrite`);

    Assert.isTrue(before > 0, String(before));
    Assert.areEqual(EraseOutcome.Erased, outcome);
    Assert.areEqual(0, after);
    Assert.isFalse(isLeft);
    Assert.areEqual("ok,1800", VisitsFixture.describe(database));
    Assert.areEqual("2", String(database.read("PRAGMA auto_vacuum")?.["auto_vacuum"]));
  }

  @TestMethod
  public async endsInTheMiddleWithAWholeFileAndNothingLeftOverWhenTheDatabaseCloses(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const notes = new LoggedNotesFixture(path.join(folder.path, DatabaseRewriteTests.NAME));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    using _ = new ReplacedTextFixture("vacuumStatement", RewritingRuntimeFixture.ENDLESS);
    notes.add();

    const first = saves.eraseDeletedAsync();
    const second = saves.eraseDeletedAsync();
    const isBegun = await WaitFixture.untilAsync(() => statSync(notes.log).size > DatabaseRewriteTests.BEGUN_LOG_BYTES, DatabaseRewriteTests.WAIT_LIMIT_MILLISECONDS);
    saves.stop();
    notes[Symbol.dispose]();
    const left = readdirSync(folder.path).join();
    const outcomes = [await first, await second, await saves.eraseDeletedAsync()].join();

    Assert.isTrue(isBegun);
    Assert.areEqual(DatabaseRewriteTests.NAME, left);
    Assert.areEqual("Stopped,Stopped,Stopped", outcomes);
    Assert.areEqual(LoggedNotesFixture.expected(1), LoggedNotesFixture.describe(notes.file));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async rewritesNothingWithTooLittleSpaceAndKeepsTheDeleteAndLaterSaves(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    const measured: number[] = [];

    let outcome: EraseOutcome;
    {
      using _ = new FolderSpaceFixture(() => {
        measured.push(readdirSync(folder.path).filter(t => t.endsWith("-rewrite")).length);
        return 1;
      });
      outcome = await saves.eraseDeletedAsync();
    }
    const isReady = !await WaitFixture.isPendingAsync(saves.readyAsync());
    notes.add();
    await saves.savedAsync();
    saves.stop();

    Assert.areEqual(EraseOutcome.TooLittleSpace, outcome);
    Assert.areEqual("1", measured.join());
    Assert.isTrue(isReady);
    Assert.isTrue(output.text.includes("0 MB"), output.text);
    Assert.isTrue(output.text.includes(notes.file), output.text);
    Assert.isFalse(existsSync(`${notes.file}-rewrite`));
    Assert.areEqual(LoggedNotesFixture.expected(1), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async saysSoAndEmptiesTheLogWhenTheDriveRunsFullMeanwhile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    using _ = new ReplacedTextFixture("vacuumStatement", `PRAGMA max_page_count = 3000; ${RewritingRuntimeFixture.ENDLESS}`);
    notes.add();

    const outcome = await saves.eraseDeletedAsync();
    const filled = statSync(notes.log).size;
    await saves.readyAsync();
    const emptied = statSync(notes.log).size;
    saves.stop();

    Assert.areEqual(EraseOutcome.TooLittleSpace, outcome);
    Assert.isTrue(output.text.includes("database or disk is full"), output.text);
    Assert.isTrue(filled >= Resources.backgroundLogLimitBytes, String(filled));
    Assert.isTrue(emptied < DatabaseRewriteTests.BEGUN_LOG_BYTES, String(emptied));
    Assert.areEqual(LoggedNotesFixture.expected(1), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async runsOnceMoreForAllCallsMadeWhileOneRuns(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    using _ = new ReplacedTextFixture("vacuumStatement", "VACUUM; INSERT INTO lengths VALUES (9)");

    const calls = [saves.eraseDeletedAsync(), saves.eraseDeletedAsync(), saves.eraseDeletedAsync()];
    const isHeld = await WaitFixture.isPendingAsync(saves.readyAsync());
    const outcomes = await Promise.all(calls);
    await saves.readyAsync();
    const runs = notes.database.prepare("SELECT count(*) AS count FROM lengths WHERE length = 9").get()?.["count"];
    const log = statSync(notes.log).size;
    saves.stop();

    Assert.isTrue(isHeld);
    Assert.areEqual("Erased,Erased,Erased", outcomes.join());
    Assert.areEqual(2, runs);
    Assert.isTrue(log > 0);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async flushesTheSavesMadeBeforeItFirstAndHoldsNewOnesBackMeanwhile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using saves = DatabaseRewriteTests.start(notes);
    const order: string[] = [];

    notes.add();
    const first = saves.savedAsync().then(() => order.push("first"));
    notes.add();
    const second = saves.savedAsync().then(() => order.push("second"));
    const erased = saves.eraseDeletedAsync().then(t => order.push(t));
    await first;
    const isHeld = await WaitFixture.isPendingAsync(saves.readyAsync());
    await Promise.all([second, erased]);
    await saves.readyAsync();
    notes.add();
    await saves.savedAsync();
    saves.stop();

    Assert.isTrue(isHeld);
    Assert.areEqual("first,second,Erased", order.join());
    Assert.areEqual(LoggedNotesFixture.expected(3), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async saysThatTheLogIsKeptWhileAnotherConnectionReadsAndErasesItOnALaterCall(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using reader = new DatabaseSync(notes.file, { readOnly: true });
    using saves = DatabaseRewriteTests.start(notes);
    notes.add();
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();

    const kept = await saves.eraseDeletedAsync();
    await saves.readyAsync();
    const log = statSync(notes.log).size;
    reader.exec("COMMIT");
    const erased = await saves.eraseDeletedAsync();
    await saves.readyAsync();
    saves.stop();

    Assert.areEqual(EraseOutcome.LogKept, kept);
    Assert.isTrue(log > 0);
    Assert.areEqual(EraseOutcome.Erased, erased);
  }

  @TestMethod
  public async rewritesNothingWhileAnotherConnectionWrites(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using other = new DatabaseSync(notes.file);
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    other.exec("BEGIN IMMEDIATE");

    const outcome = await saves.eraseDeletedAsync();
    const isReady = !await WaitFixture.isPendingAsync(saves.readyAsync());
    other.exec("COMMIT");
    saves.stop();

    Assert.areEqual(EraseOutcome.Busy, outcome);
    Assert.isTrue(isReady);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async failsAndSaysWhyWhileNoThreadSavesInTheBackground(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = new DisposableSavesFixture(notes, output);

    const outcome = await saves.eraseDeletedAsync();

    Assert.areEqual(EraseOutcome.Failed, outcome);
    Assert.isTrue(output.text.includes("no thread saves it in the background"), output.text);
  }

  @TestMethod
  public async failsAndSavesOnWhenItsThreadCannotStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);

    let erasing: Promise<EraseOutcome>;
    {
      using _ = new FailingWorkerStartFixture("no more threads");
      erasing = saves.eraseDeletedAsync();
    }
    const outcome = await erasing;
    await saves.readyAsync();
    notes.add();
    await saves.savedAsync();
    saves.stop();

    Assert.areEqual(EraseOutcome.Failed, outcome);
    Assert.isTrue(output.text.includes("no more threads"), output.text);
    Assert.areEqual(LoggedNotesFixture.expected(1), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async failsWhenItsProcessCannotStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    const executable = process.execPath;

    let erasing: Promise<EraseOutcome>;
    try {
      process.execPath = path.join(folder.path, "missing");
      erasing = saves.eraseDeletedAsync();
    }
    finally {
      process.execPath = executable;
    }
    const outcome = await erasing;
    saves.stop();

    Assert.areEqual(EraseOutcome.Failed, outcome);
    Assert.isTrue(output.text.includes("ENOENT"), output.text);
  }

  @TestMethod
  public async failsWhenItsProcessEndsEarly(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using saves = DatabaseRewriteTests.start(notes, output);
    using _ = new ReplacedTextFixture("rewriteScript", "process.exit(3);");

    const outcome = await saves.eraseDeletedAsync();
    saves.stop();

    Assert.areEqual(EraseOutcome.Failed, outcome);
    Assert.isTrue(output.text.includes("its process ended early"), output.text);
  }

  @TestMethod
  public async failsOnADamagedDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    notes.add();
    notes.database.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
    DatabaseRewriteTests.damage(notes.file);
    using saves = DatabaseRewriteTests.start(notes, output);

    const outcome = await saves.eraseDeletedAsync();
    saves.stop();

    Assert.areEqual(EraseOutcome.Failed, outcome);
    Assert.isTrue(output.text.includes("malformed"), output.text);
  }

  @TestMethod
  public async endsWithTheRuntimeThatDiesAndLeavesAWholeFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    const log = `${file}-wal`;
    await using runtime = new RewritingRuntimeFixture(file);

    const isBegun = await WaitFixture.untilAsync(
      () => existsSync(log) && statSync(log).size > DatabaseRewriteTests.BEGUN_LOG_BYTES, DatabaseRewriteTests.WAIT_LIMIT_MILLISECONDS);
    await runtime.killAsync();
    {
      using next = new DatabaseSync(file, { timeout: DatabaseRewriteTests.WAIT_LIMIT_MILLISECONDS });
      next.exec("BEGIN IMMEDIATE; COMMIT");
    }

    Assert.isTrue(isBegun);
    Assert.areEqual(LoggedNotesFixture.expected(1), LoggedNotesFixture.describe(file));
  }

  @TestMethod
  public async removesWhatACrashLeftWhenTheDatabaseOpens(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const left = `${directory.locateModuleDatabase("notes")}-rewrite`;
    mkdirSync(left, { recursive: true });
    writeFileSync(path.join(left, "etilqs_1"), "a person's data");

    using _ = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);

    Assert.isFalse(existsSync(left));
  }

  @TestMethod
  public async opensTheDatabaseAndSaysSoWhenWhatACrashLeftCannotBeRemoved(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const removing = mock.method(fs, "rmSync", () => {
      throw new Error("in use");
    });
    syncBuiltinESMExports();
    let count: number;
    try {
      using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES], new Date(), output);
      count = database.readAll("SELECT id FROM notes").length;
    }
    finally {
      removing.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areEqual(0, count);
    Assert.isTrue(output.text.includes("in use"), output.text);
    Assert.isTrue(output.text.includes("notes.sqlite-rewrite"), output.text);
  }

  private static start(notes: LoggedNotesFixture, output: TextOutputFixture = new TextOutputFixture()): DisposableSavesFixture {
    const saves = new DisposableSavesFixture(notes, output, DatabaseRewriteTests.SHORT_WAIT_MILLISECONDS);
    saves.start();
    return saves;
  }

  private static damage(file: string): void {
    const size = statSync(file).size;
    const content = fs.readFileSync(file);
    content.fill(0xff, DatabaseRewriteTests.PAGE_BYTES, size);
    writeFileSync(file, content);
  }
}
