/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackgroundSaves } from "../../../src/services/database/background-saves.js";
import { LoggedNotesFixture } from "../../fixtures/logged-notes.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class BackgroundSavesTests {
  private static readonly NAME: string = "notes #1 50% é.sqlite";
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly SHORT_WAIT_MILLISECONDS: number = 100;
  private static readonly LOG_HEADER_BYTES: number = 32;
  private static readonly FRAME_BYTES: number = 4_120;
  private static readonly PAGE_BYTES: number = 4_096;
  private static readonly SMALL_LOG_BYTES: number = 60_000;

  @TestMethod
  public async saysASaveIsOnTheDiskAndLeavesAShortLogAsItIs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const output = new TextOutputFixture();
    const saves = new BackgroundSaves(notes.file, () => Promise.resolve(), output);

    notes.add();
    const size = statSync(notes.log).size;
    await Promise.all([saves.savedAsync(), saves.savedAsync()]);
    await saves.savedAsync();
    const isReady = !await WaitFixture.isPendingAsync(saves.readyAsync());
    saves.stop(() => undefined);

    Assert.isTrue(isReady);
    Assert.areEqual(size, statSync(notes.log).size);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async startsALongLogAnewWhileNewSavesWaitAndKeepsTheVersion(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const saves = new BackgroundSaves(notes.file, () => Promise.resolve(), new TextOutputFixture(), 1);
    notes.add();

    notes.database.exec("BEGIN IMMEDIATE");
    const first = saves.savedAsync();
    const hasClosed = await WaitFixture.untilAsync(() => WaitFixture.isPendingAsync(saves.readyAsync()), BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS, 1);
    notes.add();
    notes.database.exec("COMMIT");
    const size = statSync(notes.log).size;
    await saves.readyAsync();
    await Promise.all([first, saves.savedAsync()]);
    const hasRestarted = await WaitFixture.untilAsync(() => statSync(notes.log).size < size, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    saves.stop(() => undefined);

    Assert.isTrue(hasClosed);
    Assert.isTrue(hasRestarted);
    Assert.areEqual(LoggedNotesFixture.expected(2), LoggedNotesFixture.describe(notes.file));
  }

  @TestMethod
  public async savesOnWhenAnOpenTransactionKeepsTheLogFromStartingAnew(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const saves = new BackgroundSaves(notes.file, () => Promise.resolve(), new TextOutputFixture(), 1, BackgroundSavesTests.SHORT_WAIT_MILLISECONDS);
    notes.add();
    const size = statSync(notes.log).size;
    notes.database.exec("BEGIN IMMEDIATE");

    await saves.savedAsync();
    const second = saves.savedAsync();
    await WaitFixture.untilAsync(() => WaitFixture.isPendingAsync(saves.readyAsync()), BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS, 1);
    const third = saves.savedAsync();
    await Promise.all([second, third, saves.readyAsync()]);
    const kept = statSync(notes.log).size;
    notes.database.exec("COMMIT");
    saves.stop(() => undefined);

    Assert.areEqual(size, kept);
  }

  @TestMethod
  public async fallsBackWhenItsThreadFailsAndSaysWhy(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "missing.sqlite");
    const output = new TextOutputFixture();
    const fallBack = Promise.withResolvers<void>();
    const saves = new BackgroundSaves(file, () => fallBack.promise, output);

    const save = saves.savedAsync();
    const hasClosed = await WaitFixture.untilAsync(() => WaitFixture.isPendingAsync(saves.readyAsync()), BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS);
    const later = saves.savedAsync();
    fallBack.resolve();
    await Promise.all([save, later, saves.readyAsync(), saves.savedAsync()]);
    saves.stop(() => {
      throw new Error("never flushed");
    });

    Assert.isTrue(hasClosed);
    Assert.isTrue(output.text.startsWith(`The thread that saves the database ${file} in the background ended`), output.text);
  }

  @TestMethod
  public async fallsBackWhenItsThreadEndsWithoutAnError(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const output = new TextOutputFixture();
    let fallBacks = 0;
    process.once("worker", worker => void worker.terminate());
    const saves = new BackgroundSaves(notes.file, () => {
      fallBacks += 1;
      return Promise.resolve();
    }, output);

    await saves.savedAsync();
    await saves.readyAsync();

    Assert.areEqual(1, fallBacks);
    Assert.isTrue(output.text.endsWith("it exited with code 1\n"), output.text);
  }

  @TestMethod
  public async refusesTheWaitingSavesWhenTheFallBackFailsToo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const saves = new BackgroundSaves(path.join(folder.path, "missing.sqlite"), () => Promise.reject(new Error("no disk")), new TextOutputFixture());

    const failure = await Assert.throwsAsync(() => saves.savedAsync(), Error);
    await Promise.all([saves.readyAsync(), saves.savedAsync()]);

    Assert.areEqual("no disk", failure.message);
  }

  @TestMethod
  public async settlesTheWaitingSavesWithTheFlushOfItsStop(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, BackgroundSavesTests.NAME));
    const output = new TextOutputFixture();
    const ended = Promise.withResolvers<void>();
    process.once("worker", worker => worker.once("exit", () => ended.resolve()));
    const flushed = new BackgroundSaves(notes.file, () => Promise.resolve(), output);
    const refused = new BackgroundSaves(notes.file, () => Promise.resolve(), output);
    const save = flushed.savedAsync();
    const other = refused.savedAsync().then(() => null, (error: unknown) => error);
    let flushes = 0;

    flushed.stop(() => {
      flushes += 1;
    });
    flushed.stop(() => {
      flushes += 1;
    });
    refused.stop(() => {
      throw new Error("no disk");
    }, 0);
    await save;
    await ended.promise;

    Assert.areEqual("Error: no disk", String(await other));
    Assert.areEqual(1, flushes);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsEveryReportedSaveWhereverAPowerLossCutsTheLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const created = statSync(notes.log).size;
    const sizes: number[] = [];
    for (let i = 0; i < 6; i++) {
      notes.add();
      sizes.push(statSync(notes.log).size);
    }
    const content = readFileSync(notes.file);
    const log = LoggedNotesFixture.readLog(notes.file);
    const copy = path.join(folder.path, "cut.sqlite");
    const seen: string[] = [];
    const expected: string[] = [];

    for (let frame = created; frame <= log.length; frame += BackgroundSavesTests.FRAME_BYTES)
      for (const cut of [frame, frame + 12, frame + 2_000].filter(t => t <= log.length)) {
        LoggedNotesFixture.write(copy, content, log.subarray(0, cut));
        seen.push(`${cut}: ${LoggedNotesFixture.describe(copy)}`);
        expected.push(`${cut}: ${LoggedNotesFixture.expected(sizes.filter(t => t <= cut).length)}`);
      }

    Assert.areEqual(0, (log.length - BackgroundSavesTests.LOG_HEADER_BYTES) % BackgroundSavesTests.FRAME_BYTES);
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
    const before = readFileSync(notes.file);
    const log = LoggedNotesFixture.readLog(notes.file);
    const saves = new BackgroundSaves(notes.file, () => Promise.resolve(), new TextOutputFixture(), 1);
    await saves.savedAsync();
    await WaitFixture.untilAsync(() => statSync(notes.log).size < log.length && statSync(notes.log).size > 0, BackgroundSavesTests.WAIT_LIMIT_MILLISECONDS, 1);
    await saves.savedAsync();
    saves.stop(() => undefined);
    const after = readFileSync(notes.file);
    const restarted = LoggedNotesFixture.readLog(notes.file);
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
    Assert.areEqual(LoggedNotesFixture.expected(6), [...new Set(seen)].join("\n"));
  }

  @TestMethod
  public async keepsEveryReportedSaveInCopiesTakenWhileItsThreadWorks(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    const saves = new BackgroundSaves(notes.file, () => Promise.resolve(), new TextOutputFixture(), BackgroundSavesTests.SMALL_LOG_BYTES);
    const copy = path.join(folder.path, "taken.sqlite");
    const seen: string[] = [];
    const expected: string[] = [];
    let restarts = 0;
    let size = 0;

    for (let i = 0; i < 40; i++) {
      await saves.readyAsync();
      notes.add();
      await saves.savedAsync();
      notes.copyTo(copy);
      const taken = LoggedNotesFixture.readLog(copy).length;
      restarts += taken < size ? 1 : 0;
      size = taken;
      seen.push(LoggedNotesFixture.describe(copy));
      expected.push(LoggedNotesFixture.expected(notes.count));
    }
    saves.stop(() => undefined);

    Assert.areEqual(expected.join("\n"), seen.join("\n"));
    Assert.isTrue(restarts > 1, String(restarts));
  }
}
