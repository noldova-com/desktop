/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";
import timers from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DatabaseBusyException } from "@noldova/desktop.runtime";

import { StartupCancelledException } from "../../../src/exceptions/startup-cancelled.exception.js";
import { DatabaseSnapshot } from "../../../src/services/database/database-snapshot.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class DatabaseSnapshotTests {
  private static readonly RELEASE_WAIT: number = 10_000;

  @TestMethod
  public async keepsOthersFromChangingTheDatabaseUntilItIsClosed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    using other = DatabaseSnapshotTests.create(file);

    const snapshot = await DatabaseSnapshot.openAsync(file, 0, () => undefined);
    const refused = Assert.throws(() => other.exec("BEGIN EXCLUSIVE"), Error);
    const text = snapshot.connection.prepare("SELECT text FROM notes").get()?.["text"];
    snapshot.close();
    other.exec("BEGIN EXCLUSIVE");

    Assert.areEqual("database is locked", refused.message);
    Assert.areEqual("Kept", text);
    Assert.isFalse(snapshot.connection.isOpen);
  }

  @TestMethod
  public async waitsForALockedDatabaseAndReportsWhileItWaits(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    using holder = DatabaseSnapshotTests.create(file);
    holder.exec("BEGIN EXCLUSIVE; UPDATE notes SET text = 'Changed'");
    let reports = 0;

    const snapshot = await DatabaseSnapshot.openAsync(file, DatabaseSnapshotTests.RELEASE_WAIT, () => {
      reports++;
      if (reports === 2)
        holder.exec("COMMIT");
    });
    const text = snapshot.connection.prepare("SELECT text FROM notes").get()?.["text"];
    snapshot.close();

    Assert.areEqual(2, reports);
    Assert.areEqual("Changed", text);
  }

  @TestMethod
  public async closesItsConnectionWhenTheWaitRunsOut(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    using holder = DatabaseSnapshotTests.create(file);
    holder.exec("BEGIN EXCLUSIVE");
    const close = mock.method(DatabaseSync.prototype, "close");

    const refused = await Assert.throwsAsync(() => DatabaseSnapshot.openAsync(file, 0, () => undefined), DatabaseBusyException);
    close.mock.restore();
    holder.exec("COMMIT; BEGIN EXCLUSIVE");

    Assert.areEqual(file, refused.file);
    Assert.areEqual(1, close.mock.callCount());
  }

  @TestMethod
  public async triesALastTimeWhenTheWaitEndsAndNotLater(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    using holder = DatabaseSnapshotTests.create(file);
    holder.exec("BEGIN EXCLUSIVE");
    const pauses: number[] = [];
    let time = 0;
    const now = mock.method(performance, "now", () => time);
    const wait = mock.method(timers, "setTimeout", (milliseconds: number) => {
      pauses.push(milliseconds);
      time += milliseconds;
      return Promise.resolve();
    });
    syncBuiltinESMExports();

    const refused = await Assert.throwsAsync(() => DatabaseSnapshot.openAsync(file, 120, () => undefined), Error);
    now.mock.restore();
    wait.mock.restore();
    syncBuiltinESMExports();

    Assert.isTrue(refused instanceof DatabaseBusyException, String(refused));
    Assert.areEqual("50,50,20", pauses.join(","));
  }

  @TestMethod
  public async closesItsConnectionWhenAReportStopsTheWait(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    using holder = DatabaseSnapshotTests.create(file);
    holder.exec("BEGIN EXCLUSIVE");
    const close = mock.method(DatabaseSync.prototype, "close");

    await Assert.throwsAsync(
      () => DatabaseSnapshot.openAsync(file, DatabaseSnapshotTests.RELEASE_WAIT, () => {
        throw new StartupCancelledException();
      }),
      StartupCancelledException);
    close.mock.restore();
    holder.exec("COMMIT; BEGIN EXCLUSIVE");

    Assert.areEqual(1, close.mock.callCount());
  }

  @TestMethod
  public async closesItsConnectionWhenTheFileIsNoDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "notes.sqlite");
    await writeFile(file, "no database".repeat(1000));
    const close = mock.method(DatabaseSync.prototype, "close");

    const exception = await Assert.throwsAsync(() => DatabaseSnapshot.openAsync(file, 0, () => undefined), Error);
    close.mock.restore();

    Assert.areEqual("file is not a database", exception.message);
    Assert.areEqual(1, close.mock.callCount());
  }

  private static create(file: string): DatabaseSync {
    const connection = new DatabaseSync(file);
    connection.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('Kept')");
    return connection;
  }
}
