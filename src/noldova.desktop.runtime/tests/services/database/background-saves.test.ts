/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import type { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DatabaseBusyException, SaveNotFlushedException } from "@noldova/desktop.runtime";

import { DisposableSavesFixture } from "../../fixtures/disposable-saves.fixture.js";
import { FailingWorkerStartFixture } from "../../fixtures/failing-worker-start.fixture.js";
import { LoggedNotesFixture } from "../../fixtures/logged-notes.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { UnhandledRejectionsFixture } from "../../fixtures/unhandled-rejections.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WorkerAnswersFixture } from "../../fixtures/worker-answers.fixture.js";
import { WorkerWatchFixture } from "../../fixtures/worker-watch.fixture.js";

@TestClass
export class BackgroundSavesTests {
  private static readonly NAME: string = "notes #1 50% é.sqlite";
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly SHORT_WAIT_MILLISECONDS: number = 100;
  private static readonly LOG_LIMIT_BYTES: number = 4_096_000;
  private static readonly PAGE_BYTES: number = 4_096;
  private static readonly OTHER_VERSION: number = 101;

  @TestMethod
  public async saysASaveIsOnTheDiskAndLeavesAShortLogAsItIs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const output = new TextOutputFixture();
    using saves = BackgroundSavesTests.start(notes, output);

    notes.add();
    const size = statSync(notes.log).size;
    await Promise.all([saves.savedAsync(), saves.savedAsync()]);
    await saves.savedAsync();
    const isReady = !await WaitFixture.isPendingAsync(saves.readyAsync());
    const kept = statSync(notes.log).size;
    saves.stop();

    Assert.isTrue(isReady);
    Assert.areEqual(size, kept);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async holdsNewSavesBackFromBeforeTheLogIsCopiedUntilTheNextOneHasBegun(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    using saves = BackgroundSavesTests.start(notes);
    notes.add();
    notes.lengthenLog();
    const size = statSync(notes.log).size;

    await saves.savedAsync();
    const isHeld = await WaitFixture.isPendingAsync(saves.readyAsync());
    await saves.readyAsync();
    const begun = statSync(notes.log).size;
    notes.add();
    await saves.savedAsync();
    saves.stop();

    Assert.isTrue(size >= BackgroundSavesTests.LOG_LIMIT_BYTES, String(size));
    Assert.isTrue(isHeld);
    Assert.isTrue(begun > 0 && begun < size, String(begun));
    Assert.areEqual(LoggedNotesFixture.expected(2), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async leavesTheLogAsItIsWithoutWaitingWhileAnotherConnectionReadsWhatWasThereBefore(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using reader = new DatabaseSync(notes.file, { readOnly: true });
    const output = new TextOutputFixture();
    using saves = BackgroundSavesTests.start(notes, output, 2 * BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    notes.add();
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();
    notes.lengthenLog();

    await saves.savedAsync();
    await saves.readyAsync();
    notes.add();
    await saves.savedAsync();
    await saves.readyAsync();
    const kept = statSync(notes.log).size;
    reader.exec("COMMIT");
    notes.add();
    await saves.savedAsync();
    await saves.readyAsync();
    const begun = statSync(notes.log).size;
    saves.stop();

    Assert.isTrue(kept >= BackgroundSavesTests.LOG_LIMIT_BYTES, String(kept));
    Assert.isTrue(begun > 0 && begun < kept, String(begun));
    Assert.areEqual(LoggedNotesFixture.expected(3), LoggedNotesFixture.describe(notes.file));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsAVersionAnotherConnectionWritesWhileTheLogStartsAnew(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using other = new DatabaseSync(notes.file, { timeout: BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS });
    other.exec("PRAGMA synchronous = NORMAL; PRAGMA wal_autocheckpoint = 0");
    const output = new TextOutputFixture();
    using saves = BackgroundSavesTests.start(notes, output, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    notes.lengthenLog();

    await saves.savedAsync();
    const isFirst = BackgroundSavesTests.lockEmptyLog(other, notes.log);
    other.exec(`PRAGMA user_version = ${BackgroundSavesTests.OTHER_VERSION}`);
    await delay(BackgroundSavesTests.SHORT_WAIT_MILLISECONDS);
    other.exec("COMMIT");
    await saves.readyAsync();
    const kept = other.prepare("PRAGMA user_version").get()?.["user_version"];
    saves.stop();

    Assert.isTrue(isFirst);
    Assert.areEqual(BackgroundSavesTests.OTHER_VERSION, kept);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async holdsNewSavesBackUntilTheLogHasBegunThoughAnotherConnectionLocksItAndWritesNothing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using other = new DatabaseSync(notes.file, { timeout: BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS });
    const output = new TextOutputFixture();
    using answers = new WorkerAnswersFixture();
    using saves = BackgroundSavesTests.start(notes, output, BackgroundSavesTests.SHORT_WAIT_MILLISECONDS);
    notes.lengthenLog();

    await saves.savedAsync();
    const isFirst = BackgroundSavesTests.lockEmptyLog(other, notes.log);
    const before = answers.seen.length;
    const isRefused = await WaitFixture.untilAsync(() => answers.seen.slice(before).filter(t => t === false).length > 1, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    const isHeld = await WaitFixture.isPendingAsync(saves.readyAsync());
    const empty = statSync(notes.log).size;
    other.exec("COMMIT");
    await saves.readyAsync();
    const begun = statSync(notes.log).size;
    notes.add();
    await saves.savedAsync();
    saves.stop();

    Assert.isTrue(isFirst);
    Assert.isTrue(isRefused);
    Assert.isTrue(isHeld);
    Assert.areEqual(0, empty);
    Assert.isTrue(begun > 0);
    Assert.areEqual(String.empty, output.text);
    Assert.areEqual(LoggedNotesFixture.expected(1), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async reportsASaveMadeDuringAFlushOnlyAfterAFlushOfItsOwn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    using answers = new WorkerAnswersFixture();
    using saves = BackgroundSavesTests.start(notes);
    answers.isHolding = true;

    notes.add();
    const first = saves.savedAsync();
    Assert.isTrue(await WaitFixture.untilAsync(() => answers.heldCount === 1, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS));
    notes.add();
    const second = saves.savedAsync();
    answers.release();
    await first;
    Assert.isTrue(await WaitFixture.untilAsync(() => answers.heldCount === 1, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS));
    const isSecondPending = await WaitFixture.isPendingAsync(second);
    answers.release();
    await second;
    saves.stop();

    Assert.isTrue(isSecondPending);
    Assert.areEqual(2, answers.seen.length);
  }

  @TestMethod
  public async savesOnWhenAnOpenTransactionKeepsTheLogFromStartingAnew(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    using other = new DatabaseSync(notes.file, { timeout: BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS });
    const output = new TextOutputFixture();
    using saves = BackgroundSavesTests.start(notes, output, BackgroundSavesTests.SHORT_WAIT_MILLISECONDS);
    notes.lengthenLog();
    const size = statSync(notes.log).size;
    other.exec("BEGIN IMMEDIATE");

    await saves.savedAsync();
    const second = saves.savedAsync();
    const isHeld = await WaitFixture.isPendingAsync(saves.readyAsync());
    const third = saves.savedAsync();
    await Promise.all([second, third, saves.readyAsync()]);
    const kept = statSync(notes.log).size;
    other.exec("COMMIT");
    saves.stop();

    Assert.isTrue(isHeld);
    Assert.areEqual(size, kept);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async refusesASaveWhoseTransactionIsStillOpen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using saves = new DisposableSavesFixture(notes);
    notes.database.exec("BEGIN");

    const before = await Assert.throwsAsync(() => saves.savedAsync(), SaveNotFlushedException);
    notes.database.exec("COMMIT");
    saves.start();
    notes.database.exec("BEGIN");
    const after = await Assert.throwsAsync(() => saves.savedAsync(), SaveNotFlushedException);
    notes.database.exec("COMMIT");
    await saves.savedAsync();
    saves.stop();

    Assert.areEqual("its transaction is still open", before.reason);
    Assert.areEqual(notes.file, after.file);
  }

  @TestMethod
  public async keepsWaitingForTheDiskAtEachSaveWhenItsThreadCannotStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using saves = new DisposableSavesFixture(notes);
    let failure: Error;
    {
      using _ = new FailingWorkerStartFixture("no more threads");
      failure = Assert.throws(() => saves.start(), Error);
    }

    const settings = notes.readSettings();
    await saves.savedAsync();
    saves.start();
    const started = notes.readSettings();
    await saves.savedAsync();
    saves.stop();

    Assert.areEqual("no more threads", failure.message);
    Assert.areEqual("2,1000", settings);
    Assert.areEqual("1,0", started);
  }

  @TestMethod
  public async refusesEveryWaitingSaveWhenItsThreadFailsAndThenWaitsForTheDiskItself(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    const missing = path.join(folder.path, "missing.sqlite");
    using saves = new DisposableSavesFixture(notes, output, undefined, missing);
    saves.start();
    notes.add();

    const failures = await Promise.all([saves.savedAsync(), saves.savedAsync()].map(t => t.then(() => null, (error: unknown) => error)));
    await saves.readyAsync();
    const settings = notes.readSettings();
    await saves.savedAsync();
    const size = statSync(notes.log).size;
    saves.stop();

    Assert.isTrue(failures.every(t => t instanceof SaveNotFlushedException), failures.join());
    Assert.areEqual("2,1000", settings);
    Assert.areEqual(0, size);
    Assert.isTrue(output.text.startsWith(`The thread that saves the database ${missing} in the background ended`), output.text);
  }

  @TestMethod
  public async ignoresWhatItsThreadStillSaysAfterItsStop(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    const ended = Promise.withResolvers<void>();
    using answers = new WorkerAnswersFixture();
    using _ = new WorkerWatchFixture(t => void t.once("exit", () => ended.resolve()));
    using saves = BackgroundSavesTests.start(notes, output);
    answers.isHolding = true;
    notes.lengthenLog();
    const save = saves.savedAsync();
    const isHeld = await WaitFixture.untilAsync(() => answers.heldCount === 1, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);

    saves.stop();
    answers.release();
    const isReady = !await WaitFixture.isPendingAsync(saves.readyAsync());
    await save;
    await ended.promise;
    notes.add();
    await saves.savedAsync();

    Assert.isTrue(isHeld);
    Assert.areEqual(true, answers.seen.at(0));
    Assert.isTrue(isReady);
    Assert.areEqual("2,1000", notes.readSettings());
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async ignoresAnAnswerThatComesBetweenItsThreadsErrorAndExitAndSavesOnWithoutIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    const started = Promise.withResolvers<Worker>();
    using answers = new WorkerAnswersFixture();
    using _ = new WorkerWatchFixture(t => started.resolve(t));
    using saves = BackgroundSavesTests.start(notes, output);
    answers.isHolding = true;
    notes.lengthenLog();
    const refused = saves.savedAsync().then(() => null, (error: unknown) => error);
    const isHeld = await WaitFixture.untilAsync(() => answers.heldCount === 1, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);

    const worker = await started.promise;
    worker.emit("error", new RangeError("The thread broke."));
    answers.release();
    const isReady = !await WaitFixture.isPendingAsync(saves.readyAsync());
    const failure = await refused;
    await worker.terminate();
    notes.add();
    await saves.savedAsync();
    const size = statSync(notes.log).size;
    saves.stop();

    Assert.isTrue(isHeld);
    Assert.areEqual(true, answers.seen.at(0));
    Assert.isTrue(failure instanceof SaveNotFlushedException, String(failure));
    Assert.isTrue(isReady);
    Assert.areEqual(0, size);
  }

  @TestMethod
  public async saysOnlyOnceThatItsThreadEndedWhenItFailsAndThenExits(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    const ended = Promise.withResolvers<void>();
    using _ = new WorkerWatchFixture(t => void t.once("exit", () => ended.resolve()));
    using saves = new DisposableSavesFixture(notes, output, undefined, path.join(folder.path, "missing.sqlite"));

    saves.start();
    await ended.promise;
    saves.stop();

    Assert.areEqual(2, output.text.split("The thread that saves the database ").length);
  }

  @TestMethod
  public async saysNoToEachSaveUntilAFlushWorksAgainOnceItsThreadHasEnded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    notes.add();
    using reader = new DatabaseSync(notes.file, { readOnly: true });
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();
    const output = new TextOutputFixture();
    using _ = new WorkerWatchFixture(t => void t.terminate());
    using saves = BackgroundSavesTests.start(notes, output);
    notes.add();

    const first = await Assert.throwsAsync(() => saves.savedAsync(), SaveNotFlushedException);
    const second = await Assert.throwsAsync(() => saves.savedAsync(), DatabaseBusyException);
    const third = await Assert.throwsAsync(() => saves.savedAsync(), DatabaseBusyException);
    reader.exec("COMMIT");
    await saves.savedAsync();
    const size = statSync(notes.log).size;
    await saves.savedAsync();
    saves.stop();

    Assert.isTrue(first.reason.startsWith("it exited with code "), first.reason);
    Assert.areEqual(notes.file, second.file);
    Assert.areEqual(notes.file, third.file);
    Assert.areEqual(0, size);
  }

  @TestMethod
  public async waitsForTheDiskAgainOnlyOnceTheTransactionOpenAtItsThreadsEndIsOver(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using _ = new WorkerWatchFixture(t => void t.terminate());
    using saves = BackgroundSavesTests.start(notes, output);
    notes.database.exec("BEGIN");
    notes.add();

    await WaitFixture.untilAsync(() => output.text.length > 0, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    const during = notes.readSettings();
    notes.database.exec("COMMIT");
    await saves.savedAsync();
    const after = notes.readSettings();
    saves.stop();

    Assert.areEqual("1,0", during);
    Assert.areEqual("2,1000", after);
  }

  @TestMethod
  public async leavesNoUnhandledRejectionWhenNobodyAwaitsARefusedSave(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const output = new TextOutputFixture();
    using unhandled = new UnhandledRejectionsFixture();
    using _ = new WorkerWatchFixture(t => void t.terminate());
    using saves = BackgroundSavesTests.start(notes, output);

    void saves.savedAsync();
    const hasFailed = await WaitFixture.untilAsync(() => output.text.length > 0, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    await WaitFixture.untilAsync(() => !notes.database.isTransaction, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    await new Promise<void>(resolve => {
      setImmediate(resolve);
    });
    saves.stop();

    Assert.isTrue(hasFailed);
    Assert.areEqual(0, unhandled.errors.length);
  }

  @TestMethod
  public async settlesTheWaitingSavesWithTheFlushOfItsStop(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const output = new TextOutputFixture();
    using saves = BackgroundSavesTests.start(notes, output);
    notes.add();
    const save = saves.savedAsync();

    saves.stop();
    await save;
    saves.stop();
    await saves.savedAsync();

    Assert.areEqual(0, statSync(notes.log).size);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async refusesTheWaitingAndLaterSavesWhenTheFlushOfItsStopFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    notes.add();
    using reader = new DatabaseSync(notes.file, { readOnly: true });
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();
    const output = new TextOutputFixture();
    using saves = BackgroundSavesTests.start(notes, output);
    notes.add();
    const save = saves.savedAsync().then(() => null, (error: unknown) => error);

    saves.stop();
    const refused = await save;
    const later = await Assert.throwsAsync(() => saves.savedAsync(), DatabaseBusyException);
    reader.exec("COMMIT");

    Assert.isTrue(refused instanceof DatabaseBusyException, String(refused));
    Assert.areEqual(notes.file, later.file);
    Assert.isTrue(output.text.startsWith(`The runtime could not flush the last saves of the database ${notes.file} as it closed: `), output.text);
  }

  @TestMethod
  public async hasClosedItsThreadsConnectionWhenItsStopReturns(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using unstarted = new LoggedNotesFixture(path.join(folder.path, "unstarted.sqlite"));
    const ended = Promise.withResolvers<void>();
    using _ = new WorkerWatchFixture(t => void t.once("exit", () => ended.resolve()));
    using stopped = BackgroundSavesTests.start(unstarted);
    stopped.stop();
    const first = BackgroundSavesTests.leaveLog(unstarted);
    await ended.promise;
    const later = BackgroundSavesTests.leaveLog(unstarted);

    using held = new LoggedNotesFixture(path.join(folder.path, "held.sqlite"));
    using reader = new DatabaseSync(held.file, { readOnly: true });
    using saves = BackgroundSavesTests.start(held, new TextOutputFixture(), BackgroundSavesTests.SHORT_WAIT_MILLISECONDS);
    held.add();
    held.lengthenLog();
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();
    await saves.savedAsync();
    const isRestarting = await WaitFixture.isPendingAsync(saves.readyAsync());
    saves.stop();
    reader.close();
    const last = BackgroundSavesTests.leaveLog(held);

    Assert.areEqual("delete,delete", [first, later].join());
    Assert.isTrue(isRestarting);
    Assert.areEqual("delete", last);
  }

  @TestMethod
  public async keepsEveryReportedSaveWhereverAPowerLossCutsWhatItHadNotFlushed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using saves = BackgroundSavesTests.start(notes);
    const copy = path.join(folder.path, "cut.sqlite");
    const seen: string[] = [];
    const expected: string[] = [];

    for (let i = 0; i < 4; i++) {
      notes.add();
      await saves.savedAsync();
      const reported = notes.count;
      const flushed = statSync(notes.log).size;
      notes.add();
      const content = readFileSync(notes.file);
      const log = LoggedNotesFixture.readLog(notes.file);
      for (let cut = flushed; cut < log.length; cut += BackgroundSavesTests.PAGE_BYTES / 2) {
        LoggedNotesFixture.write(copy, content, log.subarray(0, cut));
        seen.push(LoggedNotesFixture.describe(copy));
        expected.push(LoggedNotesFixture.expected(reported));
      }
    }
    saves.stop();

    Assert.isTrue(seen.length > 4, String(seen.length));
    Assert.areEqual(expected.join("\n"), seen.join("\n"));
  }

  @TestMethod
  public async keepsEveryReportedSaveWhereverAPowerLossStopsTheCopyOfTheLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    notes.add();
    notes.database.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
    for (let i = 0; i < 5; i++)
      notes.add();
    notes.lengthenLog();
    const before = readFileSync(notes.file);
    const log = LoggedNotesFixture.readLog(notes.file);
    using saves = BackgroundSavesTests.start(notes);
    await saves.savedAsync();
    await saves.readyAsync();
    const after = readFileSync(notes.file);
    const restarted = LoggedNotesFixture.readLog(notes.file);
    saves.stop();
    const copy = path.join(folder.path, "copied.sqlite");
    const seen: string[] = [];

    for (let copied = 0; copied <= after.length; copied += BackgroundSavesTests.PAGE_BYTES / 2) {
      LoggedNotesFixture.write(copy, Buffer.concat([after.subarray(0, copied), before.subarray(copied)]), log);
      seen.push(LoggedNotesFixture.describe(copy));
    }
    for (const started of [Buffer.alloc(0), restarted, Buffer.concat([restarted, log.subarray(restarted.length)])]) {
      LoggedNotesFixture.write(copy, after, started);
      seen.push(LoggedNotesFixture.describe(copy));
    }

    Assert.isTrue(after.length > before.length);
    Assert.isTrue(restarted.length > 0 && restarted.length < log.length);
    Assert.areEqual(LoggedNotesFixture.expected(6), [...new Set(seen)].join("\n"));
  }

  @TestMethod
  public async keepsEveryReportedSaveInCopiesTakenWhileItsThreadWorks(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using saves = BackgroundSavesTests.start(notes);
    const copy = path.join(folder.path, "taken.sqlite");
    const seen: string[] = [];
    const expected: string[] = [];
    let restarts = 0;
    let size = 0;

    for (let i = 0; i < 12; i++) {
      await saves.readyAsync();
      notes.add();
      if (i % 4 === 0)
        notes.lengthenLog();
      await saves.savedAsync();
      notes.copyTo(copy);
      const taken = LoggedNotesFixture.readLog(copy).length;
      restarts += taken < size ? 1 : 0;
      size = taken;
      seen.push(LoggedNotesFixture.describe(copy));
      expected.push(LoggedNotesFixture.expected(notes.count));
    }
    saves.stop();

    Assert.areEqual(expected.join("\n"), seen.join("\n"));
    Assert.isTrue(restarts > 1, String(restarts));
  }

  private static start(notes: LoggedNotesFixture, output: TextOutputFixture = new TextOutputFixture(), busyTimeout?: number): DisposableSavesFixture {
    const saves = new DisposableSavesFixture(notes, output, busyTimeout);
    saves.start();
    return saves;
  }

  private static leaveLog(notes: LoggedNotesFixture): string {
    const mode = String(notes.database.prepare("PRAGMA journal_mode = DELETE").get()?.["journal_mode"]);
    notes.database.exec("PRAGMA journal_mode = WAL");
    return mode;
  }

  private static lockEmptyLog(other: DatabaseSync, log: string): boolean {
    const deadline = performance.now() + BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS;
    while (statSync(log).size > 0)
      if (performance.now() >= deadline)
        return false;
    other.exec("BEGIN IMMEDIATE");
    return statSync(log).size === 0;
  }
}
