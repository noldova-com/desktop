/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { HeldLogFixture } from "../../fixtures/held-log.fixture.js";
import { LoggedNotesFixture } from "../../fixtures/logged-notes.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WorkerAnswersFixture } from "../../fixtures/worker-answers.fixture.js";
import { WorkerWatchFixture } from "../../fixtures/worker-watch.fixture.js";
import { ShellLog } from "../../../src/services/database/shell-log.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ShellLogTests {
  private static readonly NAME: string = "notes #1 50% é.sqlite";
  private static readonly WRITES: number = 250;
  private static readonly PAUSE_MILLISECONDS: number = 20;
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly FILL: string = "CREATE TABLE blobs (content BLOB NOT NULL) STRICT; "
    + "WITH RECURSIVE counted (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM counted WHERE n < 24) INSERT INTO blobs SELECT randomblob(1000000) FROM counted";

  @TestMethod
  public async flushesTheLogOnceForTheLastingChangesThatWaitAndNotForTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    using answers = new WorkerAnswersFixture();
    const output = new TextOutputFixture();
    const log = new ShellLog(notes.database, notes.file, output);
    const created = statSync(notes.file).size;
    log.note(true);
    log.start();

    log.note(false);
    log.note(true);
    log.note(true);
    log.note(false);
    log.note(true);
    await ShellLogTests.answeredAsync(answers, 2);
    log.note(false);
    await log.endAsync();
    log.note(true);

    Assert.areEqual("true,true", answers.seen.join(","));
    Assert.areEqual(created, statSync(notes.file).size);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async flushesWhatStillWaitsBeforeItEnds(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    using answers = new WorkerAnswersFixture();
    const log = new ShellLog(notes.database, notes.file, new TextOutputFixture());
    log.start();

    log.note(true);
    log.note(true);
    await log.endAsync();

    Assert.areEqual("true,true", answers.seen.join(","));
  }

  @TestMethod
  public async copiesTheLogIntoTheFileSoItStartsOverBesideAConnectionThatIsOnlyOpen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    using other = new DatabaseSync(notes.file, { readOnly: true });
    other.prepare("SELECT count(*) FROM notes").get();
    using answers = new WorkerAnswersFixture();
    const log = new ShellLog(notes.database, notes.file, new TextOutputFixture());
    log.start();
    const sizes: number[] = [];

    for (let round = 1; round <= 4; round++) {
      ShellLogTests.write(notes, log);
      await ShellLogTests.answeredAsync(answers, round);
      sizes.push(statSync(notes.log).size);
    }
    await log.endAsync();

    Assert.areEqual("true,true,true,true", answers.seen.join(","));
    Assert.areEqual(sizes[0], sizes[3], sizes.join(","));
  }

  @TestMethod
  public async copiesTheRestOfTheLogOnceAReaderHasEndedAlsoWithoutAnotherWrite(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    using reader = new DatabaseSync(notes.file, { readOnly: true });
    using answers = new WorkerAnswersFixture();
    const log = new ShellLog(notes.database, notes.file, new TextOutputFixture(), ShellLogTests.PAUSE_MILLISECONDS);
    log.start();
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();

    ShellLogTests.write(notes, log);
    await ShellLogTests.answeredAsync(answers, 2);
    const behind = statSync(notes.log).size;
    const before = answers.seen.join(",");
    reader.exec("COMMIT");
    const isCopied = await WaitFixture.untilAsync(() => answers.seen.at(-1) === true, ShellLogTests.WAIT_LIMIT_MILLISECONDS);
    notes.add();
    const over = statSync(notes.log).size;
    await log.endAsync();

    Assert.isTrue(/^false(?:,false)+$/u.test(before), before);
    Assert.isTrue(isCopied);
    Assert.areEqual(1, answers.seen.filter(t => t === true).length);
    Assert.areEqual(behind, over);
  }

  @TestMethod
  public async neverHoldsAWriterBackWhileItCopiesALongLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using held = new HeldLogFixture();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    using writer = new DatabaseSync(notes.file, { timeout: 0 });
    const log = new ShellLog(notes.database, notes.file, new TextOutputFixture());
    log.start();
    notes.database.exec(ShellLogTests.FILL);
    ShellLogTests.write(notes, log);
    const isHeld = await WaitFixture.untilAsync(() => held.isHeld, ShellLogTests.WAIT_LIMIT_MILLISECONDS);
    const answers: boolean[] = [];

    held.release();
    const hasCopied = await WaitFixture.untilAsync(() => {
      const isDone = held.hasCopied;
      answers.push(ShellLogTests.canWrite(writer));
      return isDone;
    }, ShellLogTests.WAIT_LIMIT_MILLISECONDS, 1);
    await log.endAsync();

    Assert.isTrue(isHeld);
    Assert.isTrue(hasCopied);
    Assert.isTrue(answers.every(t => t), answers.join(","));
  }

  @TestMethod
  public async saysThatTheLastFlushFailedAsItEnds(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using held = new HeldLogFixture();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    const output = new TextOutputFixture();
    const log = new ShellLog(notes.database, notes.file, output);
    log.start();
    log.note(true);
    const isHeld = await WaitFixture.untilAsync(() => held.isHeld, ShellLogTests.WAIT_LIMIT_MILLISECONDS);

    const ended = log.endAsync();
    held.fail();
    await ended;

    Assert.isTrue(isHeld);
    Assert.isTrue(output.text.endsWith(": disk I/O error\n"), output.text);
  }

  @TestMethod
  public async saysThatItsThreadEndedAndLetsTheDatabasesOwnConnectionCopyTheLogAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    const threads: Worker[] = [];
    using _watch = new WorkerWatchFixture(t => threads.push(t));
    const output = new TextOutputFixture();
    const log = new ShellLog(notes.database, notes.file, output);
    notes.database.exec("PRAGMA wal_autocheckpoint = 1000");
    log.start();
    const kept = notes.readSettings();

    log.note(true);
    await new Promise<void>(resolve => setImmediate(resolve));
    const [thread] = threads;
    thread?.emit("error", new Error("disk I/O error"));
    await thread?.terminate();
    log.note(true);
    await log.endAsync();

    Assert.areEqual(1, threads.length);
    Assert.areEqual("1,0", kept);
    Assert.areEqual("1,1000", notes.readSettings());
    Assert.areEqual(`The thread that flushes the log of the database ${notes.file} ended, so until the next start the runtime's own saves flush the log and copy it into the file: disk I/O error\n`, output.text);
  }

  @TestMethod
  public async saysWithWhichCodeItsThreadEnded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, ShellLogTests.NAME));
    const threads: Worker[] = [];
    using _watch = new WorkerWatchFixture(t => threads.push(t));
    const output = new TextOutputFixture();
    const log = new ShellLog(notes.database, notes.file, output);
    log.start();

    log.note(true);
    await new Promise<void>(resolve => setImmediate(resolve));
    const [thread] = threads;
    thread?.emit("exit", 3);
    await thread?.terminate();
    await log.endAsync();

    Assert.isTrue(output.text.endsWith(": it exited with code 3\n"), output.text);
  }

  private static write(notes: LoggedNotesFixture, log: ShellLog): void {
    for (let i = 0; i < ShellLogTests.WRITES; i++) {
      notes.database.prepare("UPDATE lengths SET length = length + 1").run();
      log.note(false);
    }
  }

  private static canWrite(writer: DatabaseSync): boolean {
    try {
      writer.exec("BEGIN IMMEDIATE");
      writer.exec("ROLLBACK");
      return true;
    }
    catch {
      return false;
    }
  }

  private static async answeredAsync(answers: WorkerAnswersFixture, count: number): Promise<void> {
    Assert.isTrue(await WaitFixture.untilAsync(() => answers.seen.length >= count, ShellLogTests.WAIT_LIMIT_MILLISECONDS), answers.seen.join(","));
  }
}
