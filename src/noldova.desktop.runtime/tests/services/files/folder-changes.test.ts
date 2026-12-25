/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rmSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderChanges } from "../../../src/services/files/folder-changes.js";
import { FolderStamp } from "../../../src/services/files/folder-stamp.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FolderReadsFixture } from "../../fixtures/folder-reads.fixture.js";
import { FolderStampsFixture } from "../../fixtures/folder-stamps.fixture.js";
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
  public async goesOnWhenTheFolderIsRemovedJustBeforeItsFirstReadOnMacOS(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const target = path.join(folder.path, "installation");
    await mkdir(target);
    using reads = new FolderReadsFixture(target);
    reads.onFirstRead = () => rmSync(target, { recursive: true });
    using _changes = this.follow(target, FolderChangesTests.MAC);

    await mkdir(target);
    const isReturnTold = await WaitFixture.untilAsync(() => this.changes === 1, FolderChangesTests.LIMIT);

    Assert.isTrue(isReturnTold);
    Assert.areEqual(String.empty, this.failures.join("|"));
  }

  @TestMethod
  public async readsNeverTwiceAtOnceOnMacOSAndTellsNothingOnceEnded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using reads = new FolderReadsFixture(folder.path);
    using stamps = new FolderStampsFixture();
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      const counts: number[] = [];
      reads.hold();
      const changes = this.follow(folder.path, FolderChangesTests.MAC);

      mock.timers.tick(500);
      counts.push(reads.count);
      await writeFile(path.join(folder.path, "barrier.json"), "{}");
      reads.release();
      const isTold = await WaitFixture.untilAsync(() => this.changes === 1, FolderChangesTests.LIMIT);
      reads.hold();
      mock.timers.tick(100);
      counts.push(reads.count);
      await writeFile(path.join(folder.path, "late.json"), "{}");
      changes[Symbol.dispose]();
      reads.release();
      await stamps.settledAsync();
      await setImmediate();
      mock.timers.tick(500);
      counts.push(reads.count);

      Assert.isTrue(isTold);
      Assert.areEqual("1 2 2", counts.join(" "));
      Assert.areEqual("read read", stamps.ends.join(" "));
      Assert.areEqual(1, this.changes);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async saysNothingOfAReadOnMacOSThatFailsOnceEnded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const target = path.join(folder.path, "installation");
    await mkdir(target);
    using reads = new FolderReadsFixture(target);
    using stamps = new FolderStampsFixture();
    reads.hold();
    const changes = this.follow(target, FolderChangesTests.MAC);

    const hasStarted = await WaitFixture.untilAsync(() => reads.count === 1, FolderChangesTests.LIMIT);
    changes[Symbol.dispose]();
    await rm(target, { recursive: true });
    await writeFile(target, String.empty);
    reads.release();
    await stamps.settledAsync();
    await setImmediate();

    Assert.isTrue(hasStarted);
    Assert.areEqual("failed", stamps.ends.join(" "));
    Assert.areEqual("0|", `${this.changes}|${this.failures.join()}`);
  }

  @TestMethod
  public async refusesAFolderWhoseFirstReadFailsOnMacOS(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using reads = new FolderReadsFixture(folder.path);
    reads.onFirstRead = () => {
      throw new Error("EPERM");
    };

    Assert.areEqual("EPERM", Assert.throws(() => this.follow(folder.path, FolderChangesTests.MAC), Error).message);
  }

  @TestMethod
  public async stampsAFolderAlikeWhetherItWaitsForTheReadOrNot(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await mkdir(path.join(folder.path, "data"));
    for (const name of ["b.json", "a.json", "c.json"])
      await writeFile(path.join(folder.path, name), name);

    using reads = new FolderReadsFixture(folder.path);
    reads.unreadable = path.join(folder.path, "b.json");
    reads.gone = path.join(folder.path, "c.json");

    const stamps = [FolderStamp.read(folder.path), await FolderStamp.readAsync(folder.path)];

    Assert.areEqual(String(stamps[0]), String(stamps[1]));
    Assert.isTrue(String(stamps[0]).includes("b.json Error: EPERM"), String(stamps[0]));
    Assert.isTrue(String(stamps[0]).includes("c.json 0 0"), String(stamps[0]));
    Assert.areEqual("a.json,b.json,c.json,data", String(stamps[0]).split("\n").map(t => t.split(" ")[0]).join(","));
  }

  @TestMethod
  public async stampsAnotherFileOfTheSameTimeWhoseNumberDiffersOnlyInItsLowestBits(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(path.join(folder.path, "a.json"), "a.json");
    using reads = new FolderReadsFixture(folder.path);
    reads.inode = 0x0123_0000_0000_1000n;
    const before = [FolderStamp.read(folder.path), await FolderStamp.readAsync(folder.path)];

    reads.inode = 0x0123_0000_0000_1001n;
    const after = [FolderStamp.read(folder.path), await FolderStamp.readAsync(folder.path)];

    Assert.areEqual(String(before[0]), String(before[1]));
    Assert.areEqual(String(after[0]), String(after[1]));
    Assert.areNotEqual(String(before[0]), String(after[0]));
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
