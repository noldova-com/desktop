/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ShellChange } from "@noldova/desktop.runtime";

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
  public async writesTheChangesInOrderAndTheLastingOnesAheadOfTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const written: boolean[] = [];
    const writer = new ShellWriter(file, t => written.push(t));

    const answers = Promise.all([
      writer.saveAsync([ShellWriterTests.insert("first")], false),
      writer.saveAsync([ShellWriterTests.insert("passing")], false),
      writer.saveAsync([ShellWriterTests.insert("lasting")], true),
      writer.saveAsync([ShellWriterTests.insert("last"), new ShellChange("UPDATE rows SET value = ? WHERE value = ?", "later", "last")], true)
    ]);
    await writer.settledAsync();
    const settled = ShellWriterTests.read(file);
    await writer.endAsync();

    Assert.areEqual("null,null,null,null", (await answers).map(t => String(t)).join(","));
    Assert.areEqual("first,lasting,later,passing", settled);
    Assert.areEqual("false,true,true,false", written.join(","));
  }

  @TestMethod
  public async leavesNothingOfChangesThatFailHalfwayAndWritesTheOnesAfterThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = ShellWriterTests.create(folder.path);
    const written: boolean[] = [];
    const writer = new ShellWriter(file, t => written.push(t));

    const failed = writer.saveAsync([ShellWriterTests.insert("half"), ShellWriterTests.LOST], false);
    const next = writer.saveAsync([ShellWriterTests.insert("next")], true);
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
      writer.saveAsync([ShellWriterTests.LOST], false),
      writer.saveAsync([ShellWriterTests.insert("layout")], true),
      writer.saveAsync([new ShellChange("INSERT INTO rows (value) VALUES (NULL)")], true),
      writer.saveAsync([ShellWriterTests.insert("given up")], true),
      writer.saveAsync([ShellWriterTests.insert("passing")], false)
    ]);
    await writer.finishAsync();
    const later = await writer.saveAsync([ShellWriterTests.insert("later")], false);
    await writer.endAsync();
    const refused = await writer.saveAsync([ShellWriterTests.insert("refused")], true);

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

    const stopped = writer.saveAsync([ShellWriterTests.insert("stopped")], true);
    await new Promise<void>(resolve => setImmediate(resolve));
    const [thread] = threads;
    thread?.emit("error", new Error("out of memory"));
    const answer = await stopped;
    const terminated = thread?.terminate();
    holder.exec("COMMIT");
    await terminated;
    const next = await writer.saveAsync([ShellWriterTests.insert("next")], true);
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
    const next = await writer.saveAsync([ShellWriterTests.insert("next")], true);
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
        writer.saveAsync([ShellWriterTests.insert("first")], false),
        writer.saveAsync([ShellWriterTests.insert("second")], true)
      ]));
      await writer.settledAsync();
    }
    const next = await writer.saveAsync([ShellWriterTests.insert("next")], true);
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
