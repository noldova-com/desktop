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

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WindowStateWriter } from "../../../src/services/window-state/window-state-writer.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class WindowStateWriterTests {
  @TestMethod
  public async runsEachStatementInOrderAndHasSavedThemAllOnceItEnds(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = WindowStateWriterTests.create(folder.path);
    const writer = new WindowStateWriter(file);

    const answers = Promise.all([
      writer.runAsync("INSERT INTO rows (value) VALUES (?)", ["first"]),
      writer.runAsync("INSERT INTO rows (value) VALUES (?)", ["second"]),
      writer.runAsync("UPDATE rows SET value = ? WHERE value = ?", ["third", "first"])
    ]);
    await writer[Symbol.asyncDispose]();

    Assert.areEqual("null,null,null", (await answers).map(t => String(t)).join(","));
    Assert.areEqual("third,second", WindowStateWriterTests.read(file));
  }

  @TestMethod
  public async answersTheFailureForAFailedStatementAndTheWritesQueuedBehindItThenStartsAgainForTheNext(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = WindowStateWriterTests.create(folder.path);
    const writer = new WindowStateWriter(file);

    const failed = writer.runAsync("INSERT INTO missing (value) VALUES (?)", ["lost"]);
    const queued = writer.runAsync("INSERT INTO rows (value) VALUES (?)", ["queued"]);
    const answers = await Promise.all([failed, queued]);
    const next = await writer.runAsync("INSERT INTO rows (value) VALUES (?)", ["next"]);
    await writer[Symbol.asyncDispose]();

    Assert.areEqual("no such table: missing|no such table: missing|null", [...answers, next].map(t => String(t)).join("|"));
    Assert.areEqual("next", WindowStateWriterTests.read(file));
  }

  @TestMethod
  public async endsAtOnceWhenNothingWasWritten(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "unused.sqlite");

    await new WindowStateWriter(file)[Symbol.asyncDispose]();

    Assert.isFalse(existsSync(file));
  }

  private static create(folder: string): string {
    const file = path.join(folder, "states.sqlite");
    const database = new DatabaseSync(file);
    try {
      database.exec("PRAGMA journal_mode = WAL");
      database.exec("CREATE TABLE rows (value TEXT NOT NULL) STRICT");
    }
    finally {
      database.close();
    }
    return file;
  }

  private static read(file: string): string {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("SELECT value FROM rows ORDER BY rowid").all().map(t => String(t["value"])).join(",");
    }
    finally {
      database.close();
    }
  }
}
