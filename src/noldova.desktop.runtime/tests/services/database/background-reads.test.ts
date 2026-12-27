/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { realpath, rename } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import type { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DatabaseDamagedException, DatabaseIoException, DataDirectory, ModuleDatabase, ReadNotFinishedException } from "@noldova/desktop.runtime";

import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { FailingReadThreadFixture } from "../../fixtures/failing-read-thread.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { ReadOrderFixture } from "../../fixtures/read-order.fixture.js";
import { RefusedThreadFixture } from "../../fixtures/refused-thread.fixture.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WorkerAnswersFixture } from "../../fixtures/worker-answers.fixture.js";
import { WorkerWatchFixture } from "../../fixtures/worker-watch.fixture.js";

@TestClass
export class BackgroundReadsTests {
  private static readonly ADD: string = "INSERT INTO notes (title) VALUES (?)";
  private static readonly TITLES: string = "SELECT title FROM notes ORDER BY id";
  private static readonly ECHO: string = "SELECT ? AS title";
  private static readonly COUNT_TO: string = "WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < ?) SELECT max(n) AS title FROM numbers";
  private static readonly LONG_COUNT: number = 1_000_000;
  private static readonly READ_ONLY_CODE: number = 8;

  @TestMethod
  public async seesWhatWasCommittedAndNothingOfAnOpenTransaction(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using database = await BackgroundReadsTests.openAsync(directory);
    using other = new DatabaseSync(directory.locateModuleDatabase("notes"));

    database.run(BackgroundReadsTests.ADD, "First");
    const first = await database.readAllAsync(BackgroundReadsTests.TITLES);
    other.exec("BEGIN IMMEDIATE");
    other.prepare(BackgroundReadsTests.ADD).run("Second");
    const open = await database.readAllAsync(BackgroundReadsTests.TITLES);
    other.exec("COMMIT");
    const committed = await database.readAllAsync("SELECT title FROM notes WHERE id > ? AND title <> ?", [1, "First"]);

    Assert.areEqual("First", BackgroundReadsTests.titlesOf(first));
    Assert.areEqual("First", BackgroundReadsTests.titlesOf(open));
    Assert.areEqual("Second", BackgroundReadsTests.titlesOf(committed));
  }

  @TestMethod
  public async refusesAStatementThatChangesTheDatabaseAndGoesOnReading(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));

    const failure = await Assert.throwsAsync(() => database.readAllAsync(`${BackgroundReadsTests.ADD} RETURNING title`, ["Never"]), Error);
    const rows = await database.readAllAsync(BackgroundReadsTests.TITLES);

    Assert.areEqual(BackgroundReadsTests.READ_ONLY_CODE, "errcode" in failure ? failure.errcode : null);
    Assert.areEqual("attempt to write a readonly database", failure.message);
    Assert.areEqual(0, rows.length);
  }

  @TestMethod
  public async runsReadsInTheirOrderInOneThreadAndNeverOneThatWasStoppedBeforeItsTurn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    using answers = new WorkerAnswersFixture();
    const stop = new AbortController();
    const reason = new Error("A newer search came.");

    answers.isHolding = true;
    const first = database.readAllAsync(BackgroundReadsTests.ECHO, ["first"]);
    const stopped = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.ECHO, ["stopped"], stop.signal), Error);
    const last = database.readAllAsync(BackgroundReadsTests.ECHO, ["last"], new AbortController().signal);
    await WaitFixture.reachAsync("the first answer", () => answers.heldCount === 1);
    stop.abort(reason);
    const failure = await stopped;
    answers.isHolding = false;
    answers.release();
    const read = [...await first, ...await last];

    Assert.areEqual(reason, failure);
    Assert.areEqual("first,last", BackgroundReadsTests.titlesOf(read));
    Assert.areEqual(2, answers.seen.length);
  }

  @TestMethod
  public async rejectsAStoppedReadAtOnceWhileItsThreadStillRunsIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    using answers = new WorkerAnswersFixture();
    const stop = new AbortController();
    const reason = new Error("The search was closed.");

    answers.isHolding = true;
    const running = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.ECHO, ["running"], stop.signal), Error);
    const next = database.readAllAsync(BackgroundReadsTests.ECHO, ["next"]);
    await WaitFixture.reachAsync("the first answer", () => answers.heldCount === 1);
    stop.abort(reason);
    const failure = await running;
    const late = await Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.ECHO, ["late"], stop.signal), Error);
    const seen = answers.seen.length;
    answers.isHolding = false;
    answers.release();

    Assert.areEqual(reason, failure);
    Assert.areEqual(reason, late);
    Assert.areEqual(1, seen);
    Assert.areEqual("next", BackgroundReadsTests.titlesOf(await next));
  }

  @TestMethod
  public async refusesTheReadsLeftWhenItEndsAndLetsGoOfTheFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using database = await BackgroundReadsTests.openAsync(directory);
    const file = await realpath(directory.locateModuleDatabase("notes"));

    await database.readAllAsync(BackgroundReadsTests.TITLES);
    const running = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.COUNT_TO, [BackgroundReadsTests.LONG_COUNT]), ReadNotFinishedException);
    const waiting = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.TITLES), ReadNotFinishedException);
    await database.endReadsAsync();
    await database.endReadsAsync();
    const later = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.TITLES), ReadNotFinishedException);
    const isUsable = database.readAll(BackgroundReadsTests.TITLES).length === 0;
    database.close();
    await rename(file, path.join(folder.path, "moved.sqlite"));

    const message = `A read of the database ${file} in the background didn't finish: the database is closing`;
    Assert.areEqual([message, message, message].join(), [await running, await waiting, await later].map(t => t.message).join());
    Assert.isTrue(isUsable);
  }

  @TestMethod
  public async endsTheThreadBeforeACloseReturnsWhileItReads(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using database = await BackgroundReadsTests.openAsync(directory);
    await database.readAllAsync(BackgroundReadsTests.TITLES);

    const running = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.COUNT_TO, [BackgroundReadsTests.LONG_COUNT]), ReadNotFinishedException);
    const reclaiming = Assert.throwsAsync(() => database.reclaimSpaceAsync(), Error);
    await WaitFixture.isPendingAsync(reclaiming);
    database.close();
    await rename(directory.locateModuleDatabase("notes"), path.join(folder.path, "moved.sqlite"));

    Assert.areEqual("the database is closing", (await running).reason);
    Assert.areEqual("database is not open", (await reclaiming).message);
  }

  @TestMethod
  public async emptiesTheLogOnlyOnceTheRunningReadHasEnded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    using answers = new WorkerAnswersFixture();

    answers.isHolding = true;
    const first = database.readAllAsync(BackgroundReadsTests.ECHO, ["first"]);
    const next = database.readAllAsync(BackgroundReadsTests.ECHO, ["next"]);
    await WaitFixture.reachAsync("the first answer", () => answers.heldCount === 1);
    const reclaiming = database.reclaimSpaceAsync();
    const isWaiting = await WaitFixture.isPendingAsync(reclaiming);
    answers.isHolding = false;
    answers.release();
    const seen = answers.seen.length;
    await reclaiming;

    Assert.isTrue(isWaiting);
    Assert.areEqual(1, seen);
    Assert.areEqual("first,next", BackgroundReadsTests.titlesOf([...await first, ...await next]));
  }

  @TestMethod
  public async emptiesTheLogTwiceAfterOneReadThoughNoOtherFollows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    using answers = new WorkerAnswersFixture();
    let reclaimed = 0;

    answers.isHolding = true;
    const read = database.readAllAsync(BackgroundReadsTests.ECHO, ["only"]);
    await WaitFixture.reachAsync("the answer", () => answers.heldCount === 1);
    const reclaiming = (async (): Promise<void> => {
      await database.reclaimSpaceAsync();
      reclaimed++;
      await database.reclaimSpaceAsync();
      reclaimed++;
    })();
    await WaitFixture.isPendingAsync(reclaiming);
    const before = reclaimed;
    answers.release();
    await WaitFixture.reachAsync("the second emptying of the log", () => reclaimed === 2);

    Assert.areEqual(0, before);
    Assert.areEqual("only", BackgroundReadsTests.titlesOf(await read));
  }

  @TestMethod
  public async startsNoReadBeforeTheLogIsEmptiedWhetherItsThreadIsIdleOrFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    const workers: Worker[] = [];
    using _watch = new WorkerWatchFixture(t => workers.push(t));
    using order = new ReadOrderFixture();

    await database.readAllAsync(BackgroundReadsTests.ECHO, ["warm"]);
    const idle = database.reclaimSpaceAsync();
    const afterIdle = await database.readAllAsync(BackgroundReadsTests.ECHO, ["after idle"]);
    await idle;
    const idleSteps = order.steps.splice(0).join();
    const running = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.COUNT_TO, [BackgroundReadsTests.LONG_COUNT]), ReadNotFinishedException);
    const failing = database.reclaimSpaceAsync();
    const afterFailure = database.readAllAsync(BackgroundReadsTests.ECHO, ["after failure"]);
    await workers[0]?.terminate();
    await running;
    await failing;

    Assert.areEqual("after idle,after failure", BackgroundReadsTests.titlesOf([...afterIdle, ...await afterFailure]));
    Assert.areEqual("read,checkpoint,read", idleSteps);
    Assert.areEqual("read,checkpoint,read", order.steps.join());
  }

  @TestMethod
  @TestData("BEGIN")
  @TestData("SAVEPOINT kept")
  public async refusesAReadThatLeavesATransactionOpenAndSeesTheNewestCommitInTheNext(statement: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));

    const failure = await Assert.throwsAsync(() => database.readAllAsync(statement), Error);
    const before = await database.readAllAsync(BackgroundReadsTests.TITLES);
    database.run(BackgroundReadsTests.ADD, "First");
    const after = await database.readAllAsync(BackgroundReadsTests.TITLES);

    Assert.areEqual("A read in the background can't leave a transaction open.", failure.message);
    Assert.areEqual(0, before.length);
    Assert.areEqual("First", BackgroundReadsTests.titlesOf(after));
  }

  @TestMethod
  public async readsWithTheValuesItWasAskedWithThoughTheyChangeBeforeItsTurn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    using answers = new WorkerAnswersFixture();
    const bytes = new Uint8Array([1]);
    const shared = new Uint8Array(new SharedArrayBuffer(4), 1, 2);
    shared.set([3, 4]);
    const values = ["asked", bytes, shared];

    answers.isHolding = true;
    const first = database.readAllAsync(BackgroundReadsTests.ECHO, ["first"]);
    const queued = database.readAllAsync("SELECT ? || hex(?) || hex(?) AS title", values);
    await WaitFixture.reachAsync("the first answer", () => answers.heldCount === 1);
    values[0] = "changed";
    bytes[0] = 2;
    shared.fill(5);
    answers.isHolding = false;
    answers.release();

    Assert.areEqual("first,asked010304", BackgroundReadsTests.titlesOf([...await first, ...await queued]));
  }

  @TestMethod
  public async startsANewThreadAfterOneEndedDuringAReadOrBetweenTwo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    const workers: Worker[] = [];

    using _first = new WorkerWatchFixture(t => workers.push(t));
    await database.readAllAsync(BackgroundReadsTests.ECHO, ["warm"]);
    const running = Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.COUNT_TO, [BackgroundReadsTests.LONG_COUNT]), ReadNotFinishedException);
    const next = database.readAllAsync(BackgroundReadsTests.ECHO, ["next"]);
    using _second = new WorkerWatchFixture(t => workers.push(t));
    await workers[0]?.terminate();
    const ended = await running;
    const second = await next;
    await workers[1]?.terminate();
    const third = await database.readAllAsync(BackgroundReadsTests.ECHO, ["last"]);

    Assert.areEqual("it exited with code 1", ended.reason);
    Assert.areEqual(2, workers.length);
    Assert.areEqual("next,last", BackgroundReadsTests.titlesOf([...second, ...third]));
  }

  @TestMethod
  public async goesOnAfterItsThreadFailedBetweenTwoReads(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    const workers: Worker[] = [];
    using _watch = new WorkerWatchFixture(t => workers.push(t));
    using answers = new WorkerAnswersFixture();

    answers.isHolding = true;
    const first = database.readAllAsync(BackgroundReadsTests.ECHO, ["first"]);
    await WaitFixture.reachAsync("the first answer", () => answers.heldCount === 1);
    const reclaiming = database.reclaimSpaceAsync();
    await WaitFixture.isPendingAsync(reclaiming);
    answers.release();
    workers[0]?.emit("error", new Error("The thread ran out of memory."));
    await reclaiming;
    const next = await database.readAllAsync(BackgroundReadsTests.ECHO, ["next"]);
    await workers[0]?.terminate();

    Assert.areEqual("first,next", BackgroundReadsTests.titlesOf([...await first, ...next]));
  }

  @TestMethod
  public async refusesAReadWhoseThreadCannotStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using database = await BackgroundReadsTests.openAsync(new DataDirectory(folder.path));
    let failure: Error;
    {
      using _refused = new RefusedThreadFixture("backgroundReadsScript");
      failure = await Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.TITLES), Error);
    }

    const rows = await database.readAllAsync(BackgroundReadsTests.ECHO, ["next"]);

    Assert.isTrue(failure.message.includes(RefusedThreadFixture.REASON), failure.message);
    Assert.areEqual("next", BackgroundReadsTests.titlesOf(rows));
  }

  @TestMethod
  public async saysThatTheDatabaseIsDamagedAsAReadOnTheMainThreadDoes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await BackgroundReadsTests.openAsync(directory)).close();
    const met: DatabaseDamagedException[] = [];
    using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES], undefined, undefined, undefined, undefined, "Notes", t => met.push(t));
    await CorruptDatabaseFixture.breakHeaderAsync(directory.locateModuleDatabase("notes"));

    const failure = await Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.TITLES), DatabaseDamagedException);

    Assert.areEqual("Notes's database is damaged. 26", `${failure.message} ${failure.errcode}`);
    Assert.areEqual(failure, met[0]);
  }

  @TestMethod
  public async saysThatTheDiskFailedAsAReadOnTheMainThreadDoesAndGoesOnReading(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const met: DatabaseDamagedException[] = [];
    using database = await ModuleDatabase.openAsync(new DataDirectory(folder.path), "notes", [ModuleDatabaseFixture.NOTES], undefined, undefined, undefined, undefined, "Notes", t => met.push(t));
    let expected: DatabaseIoException;
    {
      using _failure = new SqliteIoFailureFixture("notes.sqlite");
      expected = Assert.throws(() => database.readAll(BackgroundReadsTests.TITLES), DatabaseIoException);
    }
    let failure: DatabaseIoException;
    {
      using _thread = new FailingReadThreadFixture();
      failure = await Assert.throwsAsync(() => database.readAllAsync(BackgroundReadsTests.TITLES), DatabaseIoException);
    }
    const rows = await database.readAllAsync(BackgroundReadsTests.ECHO, ["next"]);

    Assert.areEqual(266, failure.errcode);
    Assert.areEqual([expected.message, expected.file, expected.code, expected.errcode, expected.errstr].join(),
      [failure.message, failure.file, failure.code, failure.errcode, failure.errstr].join());
    Assert.areEqual(0, met.length);
    Assert.areEqual("next", BackgroundReadsTests.titlesOf(rows));
  }

  private static openAsync(directory: DataDirectory): Promise<ModuleDatabase> {
    return ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
  }

  private static titlesOf(rows: readonly Record<string, SQLOutputValue>[]): string {
    return rows.map(t => String(t["title"])).join();
  }
}
