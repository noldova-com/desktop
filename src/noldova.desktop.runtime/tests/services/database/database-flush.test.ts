/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DatabaseBusyException } from "@noldova/desktop.runtime";

import { CheckpointFixture } from "../../fixtures/checkpoint.fixture.js";
import { Resources } from "../../../src/resources.js";
import { DatabaseFlush } from "../../../src/services/database/database-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class DatabaseFlushTests {
  private static readonly NAME: string = "notes #1 50% é.sqlite";

  @TestMethod
  public async movesTheLogIntoTheFileWhileAConnectionIsOpen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using database = DatabaseFlushTests.create(file);
    const created = statSync(file).size;

    await new DatabaseFlush().runAsync(file);

    Assert.isTrue(statSync(file).size > created);
    Assert.areEqual(1, Number(database.prepare("SELECT count(*) AS count FROM notes").get()?.["count"]));
  }

  @TestMethod
  public async failsOnAMissingFileWithoutCreatingIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);

    await Assert.throwsAsync(() => new DatabaseFlush().runAsync(file), Error);

    Assert.isFalse(existsSync(file));
  }

  @TestMethod
  public async saysTheDatabaseIsBusyWhenAnotherConnectionKeepsWriting(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using database = DatabaseFlushTests.create(file);
    database.exec("BEGIN IMMEDIATE");

    const failure = await Assert.throwsAsync(() => new DatabaseFlush(0).runAsync(file), DatabaseBusyException);

    Assert.areEqual(file, failure.file);
  }

  @TestMethod
  public async saysTheDatabaseIsBusyWhenItsOwnConnectionCannotFlushInTime(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using writer = DatabaseFlushTests.create(file);
    using database = new DatabaseSync(file, { timeout: 0 });
    writer.exec("BEGIN IMMEDIATE");

    const failure = Assert.throws(() => new DatabaseFlush(0).run(database, file), DatabaseBusyException);
    writer.exec("COMMIT");
    new DatabaseFlush(0).run(database, file);

    Assert.areEqual(file, failure.file);
  }

  @TestMethod
  public async asksForAFullFlushOfTheDriveOnlyWhileItFlushes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using database = DatabaseFlushTests.create(file);
    using flushes = new CheckpointFixture(() => DatabaseFlushTests.readFullFlush(database));

    flushes.failOnce("EIO");
    Assert.throws(() => new DatabaseFlush().run(database, file), Error);
    const failed = DatabaseFlushTests.readFullFlush(database);
    new DatabaseFlush().run(database, file);

    Assert.areEqual("1,1", flushes.flushes.join(","));
    Assert.areEqual("0,0", [failed, DatabaseFlushTests.readFullFlush(database)].join(","));
  }

  @TestMethod
  public async asksForAFullFlushOfTheDriveInItsThread(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using _database = DatabaseFlushTests.create(file);
    const worker = new Worker(Resources.databaseFlushScript, {
      eval: true,
      workerData: {
        location: pathToFileURL(file).href,
        timeout: 0,
        synchronous: Resources.openSynchronousStatement,
        fullFlush: Resources.fullFlushStatement,
        statement: "PRAGMA checkpoint_fullfsync",
        column: "checkpoint_fullfsync"
      }
    });

    const [[answer]] = await Promise.all([once(worker, "message"), once(worker, "exit")]);

    Assert.areEqual("1", String(answer));
  }

  @TestMethod
  public async waitsNoLongerThanItsOwnLimitForAWriterThatFollowsABusyCheckpoint(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using writer = DatabaseFlushTests.create(file);
    using database = new DatabaseSync(file, { timeout: 30000 });
    let time = 0;
    using flushes = new CheckpointFixture(() => {
      time += 10;
      return DatabaseFlushTests.readBusyTimeout(database);
    });
    writer.exec("BEGIN IMMEDIATE");
    flushes.stayBusyOnce();
    const now = mock.method(performance, "now", () => time);

    const failure = Assert.throws(() => new DatabaseFlush(20).run(database, file), DatabaseBusyException);
    now.mock.restore();
    const restored = DatabaseFlushTests.readBusyTimeout(database);

    Assert.areEqual(file, failure.file);
    Assert.areEqual("0,0", flushes.flushes.join(","));
    Assert.areEqual("30000", restored);
  }

  @TestMethod
  public async flushesOnItsOwnConnectionWhileAThreadFlushesToo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseFlushTests.NAME);
    using database = DatabaseFlushTests.create(file);
    const created = statSync(file).size;
    const background = new DatabaseFlush().runAsync(file).then(() => null, (error: unknown) => error);

    new DatabaseFlush().run(database, file);
    const flushed = statSync(file).size;
    const failure = await background;

    Assert.isTrue(flushed > created);
    Assert.isTrue(Object.isNull(failure) || failure instanceof DatabaseBusyException, String(failure));
  }

  private static readFullFlush(database: DatabaseSync): string {
    return String(database.prepare("PRAGMA checkpoint_fullfsync").get()?.["checkpoint_fullfsync"]);
  }

  private static readBusyTimeout(database: DatabaseSync): string {
    return String(database.prepare("PRAGMA busy_timeout").get()?.["timeout"]);
  }

  private static create(file: string): DatabaseSync {
    const database = new DatabaseSync(file);
    database.exec("PRAGMA journal_mode = WAL; CREATE TABLE notes (title TEXT NOT NULL) STRICT; INSERT INTO notes VALUES ('Kept')");
    return database;
  }
}
