/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BackupGuard, DatabaseIoException, RuntimeException } from "@noldova/desktop.runtime";

import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class BackupGuardTests {
  private static readonly REFUSAL_WAIT: number = 5;

  @TestMethod
  public async createsItsFolderAndItsGuardFileWhenItHolds(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "nested", "backups");

    using guard = await BackupGuard.holdAsync(backups);

    Assert.isTrue(guard.isHeld);
    Assert.areEqual(".backup-guard", (await readdir(backups)).join(","));
  }

  @TestMethod
  public async namesItsGuardFileWhenSqliteFailsToReadOrWriteIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const guard = path.join(folder.path, ".backup-guard");
    using _failure = new SqliteIoFailureFixture(".backup-guard");

    const held = await Assert.throwsAsync(() => BackupGuard.holdAsync(folder.path), DatabaseIoException);
    const alone = await Assert.throwsAsync(() => BackupGuard.holdAloneAsync(folder.path, BackupGuardTests.REFUSAL_WAIT), DatabaseIoException);

    Assert.areEqual(`${guard},${guard}`, `${held.file},${alone.file}`);
  }

  @TestMethod
  public async holdsAloneOnlyWhileNoOtherGuardHoldsTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const shared = await BackupGuard.holdAsync(folder.path);

    const refused = await BackupGuard.holdAloneAsync(folder.path, BackupGuardTests.REFUSAL_WAIT);
    shared.release();
    using alone = await BackupGuard.holdAloneAsync(folder.path, BackupGuardTests.REFUSAL_WAIT);

    Assert.isNull(refused);
    Assert.isTrue(alone?.isHeld ?? false);
  }

  @TestMethod
  public async holdsWhenTheFolderIsFreeAgainAndNeverStopsTheThreadUntilThen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const alone = await BackupGuard.holdAloneAsync(folder.path);
    const holdAsync = BackupGuard.holdAsync.bind(BackupGuard);
    const waits: (number | undefined)[] = [];
    const holding = mock.method(BackupGuard, "holdAsync", async (place: string, wait?: number): Promise<BackupGuard> => {
      waits.push(wait);
      try {
        return await holdAsync(place, wait);
      }
      catch (error) {
        alone?.release();
        throw error;
      }
    });

    try {
      using shared = await BackupGuard.holdWhenFreeAsync(folder.path);

      Assert.isTrue(shared.isHeld);
      Assert.areEqual("0,0", waits.join(","));
    }
    finally {
      holding.mock.restore();
    }
  }

  @TestMethod
  public async triesADamagedGuardOnlyOnceWhenItWaitsForAFreeFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(path.join(folder.path, ".backup-guard"), "This is plain text, not a SQLite database, and it is long enough to have a header.");
    const holding = mock.method(BackupGuard, "holdAsync");

    try {
      await Assert.throwsAsync(() => BackupGuard.holdWhenFreeAsync(folder.path), RuntimeException);

      Assert.areEqual(1, holding.mock.callCount());
    }
    finally {
      holding.mock.restore();
    }
  }

  @TestMethod
  public async refusesToHoldWhileTheFolderIsHeldAloneAndHoldsOnceItIsReleased(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const alone = await BackupGuard.holdAloneAsync(folder.path);
    Assert.isTrue(alone?.isHeld ?? false);

    await Assert.throwsAsync(() => BackupGuard.holdAsync(folder.path, BackupGuardTests.REFUSAL_WAIT), Error);
    alone?.release();
    using shared = await BackupGuard.holdAsync(folder.path, BackupGuardTests.REFUSAL_WAIT);

    Assert.isTrue(shared.isHeld);
  }

  @TestMethod
  public async namesItsGuardFileWhenItIsDamagedAndKeepsSqlitesErrorAsTheCause(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const guard = path.join(folder.path, ".backup-guard");
    await writeFile(guard, "This is plain text, not a SQLite database, and it is long enough to have a header.");

    const alone = await Assert.throwsAsync(() => BackupGuard.holdAloneAsync(folder.path, BackupGuardTests.REFUSAL_WAIT), RuntimeException);
    const held = await Assert.throwsAsync(() => BackupGuard.holdAsync(folder.path, BackupGuardTests.REFUSAL_WAIT), RuntimeException);

    for (const failure of [alone, held]) {
      Assert.areEqual(`The backups' guard file ${guard} is damaged, so no backup can be made.`, failure.message);
      Assert.areEqual("Error: file is not a database", String(failure.cause));
    }
  }

  @TestMethod
  public async releasesItsGuardOnceWhetherReleasedOrDisposed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const released = await BackupGuard.holdAsync(folder.path);
    released.release();
    released.release();
    {
      using disposed = await BackupGuard.holdAloneAsync(folder.path);
      Assert.isTrue(disposed?.isHeld ?? false);
    }

    using after = await BackupGuard.holdAloneAsync(folder.path);

    Assert.isFalse(released.isHeld);
    Assert.isTrue(after?.isHeld ?? false);
  }
}
