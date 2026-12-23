/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderChanges } from "../../../src/services/files/folder-changes.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WatchPatchFixture } from "../../fixtures/watch-patch.fixture.js";

@TestClass
export class FolderChangesTests {
  private static readonly LIMIT: number = 30_000;
  private static readonly WATCHED: string = "linux";
  private static readonly MAC: string = "darwin";

  private readonly failures: string[] = [];
  private changes: number = 0;

  @TestMethod
  public async tellsOfAChangeInTheFolderOnEachSystem(): Promise<void> {
    for (const platform of [FolderChangesTests.WATCHED, FolderChangesTests.MAC]) {
      await using folder = await TemporaryFolderFixture.createAsync();
      using _changes = this.follow(folder.path, platform);
      this.changes = 0;

      const isTold = await WaitFixture.untilAsync(async () => {
        await writeFile(path.join(folder.path, "barrier.json"), String(performance.now()));
        return this.changes > 0;
      }, FolderChangesTests.LIMIT);

      Assert.isTrue(isTold, platform);
      Assert.areEqual(String.empty, this.failures.join("|"));
    }
  }

  @TestMethod
  public async opensNoWatchOnMacOSWhereClosingOneWaitsForTheSystem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using watches = new WatchPatchFixture();

    const changes = this.follow(folder.path, FolderChangesTests.MAC);
    await writeFile(path.join(folder.path, "barrier.json"), "{}");
    const isTold = await WaitFixture.untilAsync(() => this.changes > 0, FolderChangesTests.LIMIT);
    changes[Symbol.dispose]();
    changes[Symbol.dispose]();

    Assert.isTrue(isTold);
    Assert.areEqual(0, watches.folders.length);
  }

  @TestMethod
  public async tellsOnceOfAFolderRemovedOnMacOSAndAgainWhenItIsBack(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const target = path.join(folder.path, "installation");
    await mkdir(target);
    using _changes = this.follow(target, FolderChangesTests.MAC);

    await rm(target, { recursive: true });
    const isRemovalTold = await WaitFixture.untilAsync(() => this.changes === 1, FolderChangesTests.LIMIT);
    await mkdir(target);
    const isReturnTold = await WaitFixture.untilAsync(() => this.changes === 2, FolderChangesTests.LIMIT);

    Assert.isTrue(isRemovalTold);
    Assert.isTrue(isReturnTold);
    Assert.areEqual(String.empty, this.failures.join("|"));
  }

  @TestMethod
  public async refusesAMissingFolderOnEachSystem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();

    for (const platform of [FolderChangesTests.WATCHED, FolderChangesTests.MAC])
      Assert.isTrue(Assert.throws(() => this.follow(path.join(folder.path, "missing"), platform), Error).message.startsWith("ENOENT"), platform);

    Assert.areEqual(0, this.changes);
  }

  @TestMethod
  public async endsWithTheReasonWhenTheFolderCannotBeReadOnMacOS(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const target = path.join(folder.path, "installation");
    await mkdir(target);
    using _changes = this.follow(target, FolderChangesTests.MAC);

    await rm(target, { recursive: true });
    await writeFile(target, String.empty);
    const hasFailed = await WaitFixture.untilAsync(() => this.failures.length > 0, FolderChangesTests.LIMIT);

    Assert.isTrue(hasFailed);
    Assert.areEqual(1, this.failures.length);
    Assert.isTrue(this.failures[0]?.includes("ENOTDIR") === true, this.failures.join("|"));
  }

  @TestMethod
  public async endsWithTheReasonWhenTheWatchFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using watches = new WatchPatchFixture();
    using _changes = this.follow(folder.path, FolderChangesTests.WATCHED);

    watches.fail(new Error("The watch broke."));
    await setImmediate();

    Assert.areEqual("Error: The watch broke.", this.failures.join("|"));
  }

  private follow(folder: string, platform: string): Disposable {
    return FolderChanges.follow(folder, () => this.changes++, t => this.failures.push(String(t)), platform);
  }
}
