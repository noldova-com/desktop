/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { appendFileSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { ShellChange, ShellSaveKind } from "@noldova/desktop.runtime";

import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { RefusedThreadFixture } from "../../fixtures/refused-thread.fixture.js";
import { WorkerWatchFixture } from "../../fixtures/worker-watch.fixture.js";
import { ShellWriter } from "../../../src/services/database/shell-writer.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ShellWriterTests {
  private static readonly INSERT: string = "INSERT INTO rows (value) VALUES (?)";
  private static readonly LOST: ShellChange = new ShellChange("INSERT INTO missing (value) VALUES (?)", "lost");
  private static readonly FAILURE: string = "no such table: missing";
  private static readonly ENDED: string = "the thread that writes the shell's database ended before it saved this";

  @TestMethod
  public async writesUrgentChangesFirstThenRecordsThenTheOthersInTheirOrder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const written: boolean[] = [];
    const writer = new ShellWriter(file, t => written.push(t));

    const answers = Promise.all([
      writer.saveAsync([ShellWriterTests.insert("first")], ShellSaveKind.State),
      writer.saveAsync([ShellWriterTests.insert("setting")], ShellSaveKind.Kept),
      writer.saveAsync([ShellWriterTests.insert("window"), new ShellChange("UPDATE rows SET value = ? WHERE value = ?", "moved", "window")], ShellSaveKind.State),
      writer.saveAsync([ShellWriterTests.insert("program")], ShellSaveKind.Record),
      writer.saveAsync([ShellWriterTests.insert("revoked")], ShellSaveKind.Urgent)
    ]);
    await writer.settledAsync();
    const settled = ShellWriterTests.read(file);
    await writer.endAsync();

    Assert.areEqual("null,null,null,null,null", (await answers).map(t => String(t)).join(","));
    Assert.areEqual("first,revoked,program,setting,moved", settled);
    Assert.areEqual("true,false,false,false,true", written.join(","));
  }

  @TestMethod
  public async writesProgramsRecordsLastOnceItFinishes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined);
    held.hold();

    const answers = ShellWriterTests.saveEachKindAsync(writer);
    const finished = writer.finishAsync();
    held.release();
    await finished;
    await writer.endAsync();

    Assert.areEqual("null,null,null,null", (await answers).map(t => String(t)).join(","));
    Assert.areEqual("setting,revoked,window,program", ShellWriterTests.read(file));
  }

  @TestMethod
  @TestData(ShellSaveKind.Urgent, 0)
  @TestData(ShellSaveKind.Kept, 0)
  @TestData(ShellSaveKind.State, 0)
  @TestData(ShellSaveKind.Urgent, 1)
  @TestData(ShellSaveKind.Kept, 1)
  @TestData(ShellSaveKind.State, 1)
  public async triesAChangeAgainInItsPlaceWhenItFailsOnceItFinishes(kind: ShellSaveKind, before: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined);
    held.hold();
    held.fail(1, before);

    const answers = Promise.all(["first", "second", "third"].map(t => writer.saveAsync([ShellWriterTests.insert(t)], kind)));
    const isHeld = await held.waitUntilHeldAsync();
    const finished = writer.finishAsync();
    held.release();
    await finished;
    await writer.endAsync();

    Assert.isTrue(isHeld);
    Assert.areEqual("null,null,null", (await answers).map(t => String(t)).join(","));
    Assert.areEqual("first,second,third", ShellWriterTests.read(file));
  }

  @TestMethod
  public async triesAWaitingUrgentChangeAlsoAfterAnotherFailedForGoodOnceItFinishes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined);
    held.hold();

    const setting = writer.saveAsync([ShellWriterTests.LOST], ShellSaveKind.Kept);
    const window = writer.saveAsync([ShellWriterTests.insert("window")], ShellSaveKind.State);
    const program = writer.saveAsync([ShellWriterTests.insert("program")], ShellSaveKind.Record);
    const revoked = writer.saveAsync([ShellWriterTests.insert("revoked")], ShellSaveKind.Urgent);
    const finished = writer.finishAsync();
    held.release();
    await finished;
    await writer.endAsync();

    const reason = ShellWriterTests.FAILURE;
    Assert.areEqual([reason, reason, reason, "null"].join(), (await Promise.all([setting, window, program, revoked])).map(t => String(t)).join(","));
    Assert.areEqual("revoked", ShellWriterTests.read(file));
  }

  @TestMethod
  public async givesUpEveryChangeAfterAnUrgentOneThatFailsOnceItFinishes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined);
    held.hold();
    held.fail(3);

    const answers = ShellWriterTests.saveEachKindAsync(writer);
    const second = writer.saveAsync([ShellWriterTests.insert("denied")], ShellSaveKind.Urgent);
    const finished = writer.finishAsync();
    held.release();
    await finished;
    await writer.endAsync();

    Assert.isTrue([...await answers, await second].every(t => t === HeldWriterFixture.REASON));
    Assert.areEqual(String.empty, ShellWriterTests.read(file));
  }

  @TestMethod
  public async flushesUrgentAndKeptChangesBeforeItAnswersAndNoOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined);
    const flushes: string[] = [];

    for (const kind of Object.values(ShellSaveKind)) {
      await writer.saveAsync([ShellWriterTests.insert(kind)], kind);
      flushes.push(`${kind}=${held.synchronous}`);
    }
    await writer.endAsync();

    Assert.areEqual("Urgent=2,Record=1,State=1,Kept=2", flushes.join(","));
    Assert.isTrue(held.flushesTheDrivesCache);
  }

  @TestMethod
  public async writesOverAChangeWhoseFlushFailedSoACrashLaterCantBringItBack(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using reader = new DatabaseSync(file);
    reader.prepare("SELECT value FROM rows").all();
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined, 1);
    const first = await writer.saveAsync([ShellWriterTests.insert("first")], ShellSaveKind.Kept);
    held.fail();

    const lost = await writer.saveAsync([ShellWriterTests.insert("lost")], ShellSaveKind.Kept);
    ShellWriterTests.leaveInLog(file, path.join(folder.path, "same.sqlite"), "lost");
    const before = ShellWriterTests.readAfterCrash(file, path.join(folder.path, "before.sqlite"));
    held.recover();
    const isRewritten = await held.waitForCommitsAsync(2);
    const after = ShellWriterTests.readAfterCrash(file, path.join(folder.path, "after.sqlite"));
    await writer.endAsync();

    Assert.areEqual(`null ${HeldWriterFixture.REASON}`, `${first} ${lost}`);
    Assert.areEqual("first,lost", before);
    Assert.isTrue(isRewritten);
    Assert.areEqual("first", after);
  }

  @TestMethod
  public async owesTheWriteUntilAFlushedOneSucceedsAndMakesItAtTheLatestAsItFinishes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using held = new HeldWriterFixture();
    const writer = new ShellWriter(file, () => undefined);
    held.fail(1);

    const failed = await writer.saveAsync([ShellWriterTests.insert("lost")], ShellSaveKind.Kept);
    await writer.saveAsync([ShellWriterTests.insert("window")], ShellSaveKind.State);
    const before = held.commits;
    await writer.finishAsync();
    const after = held.commits;
    await writer.endAsync();

    Assert.areEqual(HeldWriterFixture.REASON, failed);
    Assert.areEqual("1,2,2", [before, after, held.commits].join(","));
    Assert.areEqual("window", ShellWriterTests.read(file));
  }

  @TestMethod
  public async leavesNothingOfChangesThatFailHalfwayAndWritesTheOnesAfterThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const written: boolean[] = [];
    const writer = new ShellWriter(file, t => written.push(t));

    const failed = writer.saveAsync([ShellWriterTests.insert("half"), ShellWriterTests.LOST], ShellSaveKind.Record);
    const next = writer.saveAsync([ShellWriterTests.insert("next")], ShellSaveKind.State);
    const answers = await Promise.all([failed, next]);
    await writer.endAsync();

    Assert.areEqual(`${ShellWriterTests.FAILURE}|null`, answers.map(t => String(t)).join("|"));
    Assert.areEqual("next", ShellWriterTests.read(file));
    Assert.areEqual("true", written.join(","));
  }

  @TestMethod
  public async givesUpTheChangesAfterALastingOneThatFailsOnlyOnceItFinishes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const writer = new ShellWriter(file, () => undefined);

    const answers = Promise.all([
      writer.saveAsync([ShellWriterTests.LOST], ShellSaveKind.Record),
      writer.saveAsync([ShellWriterTests.insert("layout")], ShellSaveKind.State),
      writer.saveAsync([new ShellChange("INSERT INTO rows (value) VALUES (NULL)")], ShellSaveKind.State),
      writer.saveAsync([ShellWriterTests.insert("given up")], ShellSaveKind.State),
      writer.saveAsync([ShellWriterTests.insert("passing")], ShellSaveKind.Record)
    ]);
    await writer.finishAsync();
    const later = await writer.saveAsync([ShellWriterTests.insert("later")], ShellSaveKind.Record);
    await writer.endAsync();
    const refused = await writer.saveAsync([ShellWriterTests.insert("refused")], ShellSaveKind.State);

    const reason = "NOT NULL constraint failed: rows.value";
    Assert.areEqual([ShellWriterTests.FAILURE, "null", reason, reason, reason].join("|"), (await answers).map(t => String(t)).join("|"));
    Assert.areEqual(reason, later);
    Assert.areEqual(ShellWriterTests.ENDED, refused);
    Assert.areEqual("layout", ShellWriterTests.read(file));
  }

  @TestMethod
  public async answersTheFailureOfItsThreadAndStartsAnotherForTheNextChange(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    using holder = new DatabaseSync(file);
    const writer = new ShellWriter(file, () => undefined);
    const threads: Worker[] = [];
    using _watch = new WorkerWatchFixture(t => threads.push(t));
    holder.exec("BEGIN IMMEDIATE");

    const stopped = writer.saveAsync([ShellWriterTests.insert("stopped")], ShellSaveKind.State);
    await new Promise<void>(resolve => setImmediate(resolve));
    const [thread] = threads;
    thread?.emit("error", new Error("out of memory"));
    const answer = await stopped;
    const terminated = thread?.terminate();
    holder.exec("COMMIT");
    await terminated;
    const next = await writer.saveAsync([ShellWriterTests.insert("next")], ShellSaveKind.State);
    await writer.endAsync();

    Assert.areEqual(1, threads.length);
    Assert.areEqual("out of memory", answer);
    Assert.isNull(next);
    Assert.areEqual("next", ShellWriterTests.read(file));
  }

  @TestMethod
  public async startsAnotherThreadForTheNextChangeWhenItsThreadEndedWithNothingToWrite(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const writer = new ShellWriter(file, () => undefined);
    const threads: Worker[] = [];
    using _watch = new WorkerWatchFixture(t => threads.push(t));
    writer.start();
    await new Promise<void>(resolve => setImmediate(resolve));

    await threads[0]?.terminate();
    const next = await writer.saveAsync([ShellWriterTests.insert("next")], ShellSaveKind.State);
    await writer.endAsync();

    Assert.areEqual(1, threads.length);
    Assert.isNull(next);
    Assert.areEqual("next", ShellWriterTests.read(file));
  }

  @TestMethod
  public async answersEachChangeWhenNoThreadCanStartAndWritesAgainOnceOneCan(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const writer = new ShellWriter(file, () => undefined);
    const failures: (string | null)[] = [];

    {
      using _refused = new RefusedThreadFixture("shellWriterScript");
      writer.start();
      failures.push(...await Promise.all([
        writer.saveAsync([ShellWriterTests.insert("first")], ShellSaveKind.Record),
        writer.saveAsync([ShellWriterTests.insert("second")], ShellSaveKind.State)
      ]));
      await writer.settledAsync();
    }
    const next = await writer.saveAsync([ShellWriterTests.insert("next")], ShellSaveKind.State);
    await writer.finishAsync();
    await writer.endAsync();

    Assert.areEqual(2, failures.length);
    Assert.isTrue(failures.every(t => t?.includes(RefusedThreadFixture.REASON) === true), failures.join("|"));
    Assert.isNull(next);
    Assert.areEqual("next", ShellWriterTests.read(file));
  }

  @TestMethod
  public async endsAtOnceWhenNothingWasWritten(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "unused.sqlite");
    const started = new ShellWriter(file, () => undefined);
    started.start();

    await Promise.all([started.endAsync(), new ShellWriter(file, () => undefined).endAsync()]);

    Assert.isFalse(existsSync(file));
  }

  private static insert(value: string): ShellChange {
    return new ShellChange(ShellWriterTests.INSERT, value);
  }

  private static saveEachKindAsync(writer: ShellWriter): Promise<(string | null)[]> {
    return Promise.all([
      writer.saveAsync([ShellWriterTests.insert("setting")], ShellSaveKind.Kept),
      writer.saveAsync([ShellWriterTests.insert("program")], ShellSaveKind.Record),
      writer.saveAsync([ShellWriterTests.insert("window")], ShellSaveKind.State),
      writer.saveAsync([ShellWriterTests.insert("revoked")], ShellSaveKind.Urgent)
    ]);
  }

  private static leaveInLog(file: string, copy: string, value: string): void {
    const length = readFileSync(`${file}-wal`).length;
    copyFileSync(file, copy);
    copyFileSync(`${file}-wal`, `${copy}-wal`);
    using database = new DatabaseSync(copy);
    database.prepare(ShellWriterTests.INSERT).run(value);
    appendFileSync(`${file}-wal`, readFileSync(`${copy}-wal`).subarray(length));
  }

  private static readAfterCrash(file: string, copy: string): string {
    copyFileSync(file, copy);
    copyFileSync(`${file}-wal`, `${copy}-wal`);
    return ShellWriterTests.read(copy);
  }

  private static create(folder: string): string {
    const file = path.join(folder, "states.sqlite");
    using database = new DatabaseSync(file);
    database.exec("PRAGMA journal_mode = WAL");
    database.exec("CREATE TABLE rows (value TEXT NOT NULL) STRICT");
    return file;
  }

  private static read(file: string): string {
    using database = new DatabaseSync(file, { readOnly: true });
    return database.prepare("SELECT value FROM rows ORDER BY rowid").all().map(t => String(t["value"])).join(",");
  }
}
