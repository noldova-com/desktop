/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { mkdir, symlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { AddonUnexpectedValueException } from "../../../src/exceptions/addon-unexpected-value.exception.js";
import { MacFolderWatch } from "../../../src/services/files/mac-folder-watch.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { FolderWatchShimFixture } from "../../fixtures/folder-watch-shim.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { RecordingFolderWatchListenerFixture } from "../../fixtures/recording-folder-watch-listener.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class MacFolderWatchTests {
  private static readonly PROGRAM: string = `
    const [file, folder] = process.argv.slice(1);
    const addon = require(file);
    const watch = addon.watchFolder(folder, true, kind => {
      if (kind !== 0)
        return;
      clearInterval(alive);
      addon.closeWatch(watch);
      console.log("closed");
    });
    const alive = setInterval(() => undefined, 1000);`;

  private static readonly THREAD: string = `
    const { parentPort, workerData } = require("node:worker_threads");
    const addon = require(workerData.file);
    addon.watchFolder(workerData.folder, true, kind => parentPort.postMessage(kind));
    setInterval(() => undefined, 1000);`;

  @TestMethod
  public async tellsTheListenerWhatTheAddonReportsUntilItIsClosed(): Promise<void> {
    await using module = await AddonModuleFixture.createAsync(`{
      watchFolder(folder, isRecursive, listener) { listener(0, []); listener(2, [folder, String(isRecursive), null]); listener(1, []); return { listener, closes: 0 }; },
      closeWatch(watch) { watch.closes += 1; watch.listener(2, [String(watch.closes)]); if (watch.closes > 1) throw new Error("closed twice"); }
    }`);
    const listener = new RecordingFolderWatchListenerFixture();

    using watch = new MacFolderWatch(MacFolderWatch.wrap(module.file), "/folder", true, listener);
    watch.close();

    Assert.areEqual(JSON.stringify([1, 1, ["/folder", "true", null]]), JSON.stringify([listener.started, listener.failed, listener.names]));
  }

  @TestMethod
  @TestData("{ watchFolder() { return 1; }, closeWatch() {} }")
  @TestData("{ watchFolder(folder, isRecursive, listener) { listener(2, 'name'); return {}; }, closeWatch() {} }")
  @TestData("{ watchFolder(folder, isRecursive, listener) { listener(2, [1]); return {}; }, closeWatch() {} }")
  public async refusesWhatNoWatchReports(exports: string): Promise<void> {
    await using module = await AddonModuleFixture.createAsync(exports);

    Assert.throws(() => new MacFolderWatch(MacFolderWatch.wrap(module.file), "/folder", true, new RecordingFolderWatchListenerFixture()), AddonUnexpectedValueException);
  }

  @TestMethod
  public opensNothingInAFolderThatIsMissingOrOutsideMacOs(): void {
    const missing = path.join(process.cwd(), "no-such-folder");

    const error = Assert.throws(() => MacFolderWatch.open(missing, true, new RecordingFolderWatchListenerFixture()), Error);

    if (process.platform === "darwin")
      Assert.areEqual("ENOENT", "code" in error ? error.code : null);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async givesTheSystemsCodeForAFolderItCannotResolve(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const loop = path.join(folder.path, "loop");
    const file = path.join(folder.path, "file");
    await symlink(loop, loop);
    await writeFile(file, "text");

    const codes = [loop, path.join(file, "below"), path.join(folder.path, "a".repeat(300))].map(t => {
      const error = Assert.throws(() => MacFolderWatch.open(t, true, new RecordingFolderWatchListenerFixture()), Error);
      return "code" in error ? error.code : null;
    });

    Assert.areEqual(JSON.stringify(["ELOOP", "ENOTDIR", "ENAMETOOLONG"]), JSON.stringify(codes));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async namesEveryFileBelowTheFolderFromIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await mkdir(path.join(folder.path, "deep", "er"), { recursive: true });
    const listener = new RecordingFolderWatchListenerFixture();
    using watch = MacFolderWatch.open(folder.path, true, listener);
    Assert.isTrue(await listener.waitForStartAsync());

    await writeFile(path.join(folder.path, "deep", "er", "ä file"), "text");
    await writeFile(path.join(folder.path, "near"), "text");

    Assert.isTrue(await listener.waitForNameAsync("near"));
    Assert.isTrue(await listener.waitForNameAsync(path.join("deep", "er", "ä file")));
    watch.close();
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async namesOnlyTheFolderAndItsOwnEntriesWithoutWhatIsBelow(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await mkdir(path.join(folder.path, "deep"));
    const listener = new RecordingFolderWatchListenerFixture();
    using watch = MacFolderWatch.open(folder.path, false, listener);
    Assert.isTrue(await listener.waitForStartAsync());

    await writeFile(path.join(folder.path, "deep", "below"), "text");
    await utimes(folder.path, 1, 1);
    await writeFile(path.join(folder.path, "near"), "text");

    Assert.isTrue(await listener.waitForNameAsync(path.basename(folder.path)));
    Assert.isTrue(await listener.waitForNameAsync("near"));
    Assert.isFalse(listener.names.some(t => t?.includes("below") === true));
    watch.close();
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async closesAtOnceAndStopsOneStreamAtATimeWhileTheSystemDoesNotAnswer(): Promise<void> {
    await using shim = await FolderWatchShimFixture.createAsync(FolderWatchShimFixture.HOLD_STOP);
    await using folder = await TemporaryFolderFixture.createAsync();
    const addon = MacFolderWatch.wrap(shim.file);
    const listeners = Array.from({ length: 12 }, () => new RecordingFolderWatchListenerFixture());
    const watches = listeners.map(t => new MacFolderWatch(addon, folder.path, true, t));
    for (const listener of listeners)
      Assert.isTrue(await listener.waitForStartAsync());

    for (const watch of watches)
      watch.close();
    Assert.isTrue(await shim.waitForCallsAsync("stop", 1));
    const again = new RecordingFolderWatchListenerFixture();
    using watch = new MacFolderWatch(addon, folder.path, true, again);
    Assert.isTrue(await again.waitForStartAsync());
    const calls = listeners.map(t => t.calls);
    await writeFile(path.join(folder.path, "near"), "text");
    Assert.isTrue(await again.waitForNameAsync("near"));

    Assert.areEqual(1, (await shim.readCallsAsync()).filter(t => t === "stop").length);
    Assert.areEqual(calls.join(), listeners.map(t => t.calls).join());
    await shim.releaseAsync(FolderWatchShimFixture.HOLD_STOP);
    watch.close();
    Assert.isTrue(await shim.waitForCallsAsync("release", 13));
    Assert.areEqual(Array.from({ length: 13 }, () => "stop,invalidate,release").join(), (await shim.readCallsAsync()).filter(t => t !== "start").join());
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async saysThatAStartFailedAndStopsNothingThatNeverStarted(): Promise<void> {
    await using shim = await FolderWatchShimFixture.createAsync(FolderWatchShimFixture.FAIL_START);
    await using folder = await TemporaryFolderFixture.createAsync();
    const listener = new RecordingFolderWatchListenerFixture();
    using watch = new MacFolderWatch(MacFolderWatch.wrap(shim.file), folder.path, true, listener);

    Assert.isTrue(await listener.waitForFailureAsync());
    watch.close();

    Assert.isTrue(await shim.waitForCallsAsync("release", 1));
    Assert.areEqual("start,invalidate,release", (await shim.readCallsAsync()).join());
    Assert.areEqual(0, listener.started);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async closesBeforeItsStartAnsweredAndReportsNothingAfterwards(): Promise<void> {
    await using shim = await FolderWatchShimFixture.createAsync(FolderWatchShimFixture.HOLD_START);
    await using folder = await TemporaryFolderFixture.createAsync();
    const listener = new RecordingFolderWatchListenerFixture();
    using watch = new MacFolderWatch(MacFolderWatch.wrap(shim.file), folder.path, true, listener);
    Assert.isTrue(await shim.waitForCallsAsync("start", 1));

    watch.close();
    await shim.releaseAsync(FolderWatchShimFixture.HOLD_START);

    Assert.isTrue(await shim.waitForCallsAsync("release", 1));
    Assert.areEqual("start,stop,invalidate,release", (await shim.readCallsAsync()).join());
    Assert.areEqual(0, listener.calls);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async givesNullForEventsTheSystemLost(): Promise<void> {
    await using shim = await FolderWatchShimFixture.createAsync(FolderWatchShimFixture.LOSE_EVENTS);
    await using folder = await TemporaryFolderFixture.createAsync();
    const listener = new RecordingFolderWatchListenerFixture();
    using watch = new MacFolderWatch(MacFolderWatch.wrap(shim.file), folder.path, true, listener);

    Assert.isTrue(await listener.waitForStartAsync());

    Assert.areEqual(3, listener.names.filter(t => Object.isNull(t)).length);
    watch.close();
    Assert.isTrue(await shim.waitForCallsAsync("release", 1));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async reportsNothingOnceClosedWhileEventsArrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const listener = new RecordingFolderWatchListenerFixture();
    using watch = MacFolderWatch.open(folder.path, true, listener);
    Assert.isTrue(await listener.waitForStartAsync());
    const writing = Promise.all(Array.from({ length: 500 }, (_, i) => writeFile(path.join(folder.path, `file ${String(i)}`), "text")));
    Assert.isTrue(await WaitFixture.untilAsync(() => listener.names.length > 0, 20_000, 1));

    watch.close();
    const { calls } = listener;
    await writing;
    const after = new RecordingFolderWatchListenerFixture();
    using next = MacFolderWatch.open(folder.path, true, after);
    Assert.isTrue(await after.waitForStartAsync());
    await writeFile(path.join(folder.path, "last"), "text");
    Assert.isTrue(await after.waitForNameAsync("last"));

    Assert.areEqual(calls, listener.calls);
    next.close();
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async letsItsProcessEndWhileTheSystemDoesNotAnswer(): Promise<void> {
    await using shim = await FolderWatchShimFixture.createAsync(FolderWatchShimFixture.HOLD_STOP);
    await using folder = await TemporaryFolderFixture.createAsync();

    const { stdout } = await promisify(execFile)(process.execPath, ["-e", MacFolderWatchTests.PROGRAM, shim.file, folder.path], { timeout: 20_000 });

    Assert.areEqual("closed\n", stdout);
    Assert.isFalse((await shim.readCallsAsync()).includes("release"));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async letsAThreadThatNeverClosedItEndWhileTheSystemDoesNotAnswer(): Promise<void> {
    await using shim = await FolderWatchShimFixture.createAsync(FolderWatchShimFixture.HOLD_STOP);
    await using folder = await TemporaryFolderFixture.createAsync();
    const worker = new Worker(MacFolderWatchTests.THREAD, { eval: true, workerData: { file: shim.file, folder: folder.path } });
    const messages: unknown[] = [];
    worker.on("message", t => messages.push(t));
    Assert.isTrue(await WaitFixture.untilAsync(() => messages.length > 0, 20_000));

    await worker.terminate();

    Assert.areEqual(0, messages[0]);
    Assert.isTrue(await shim.waitForCallsAsync("stop", 1));
    Assert.isFalse((await shim.readCallsAsync()).includes("release"));
    await shim.releaseAsync(FolderWatchShimFixture.HOLD_STOP);
    Assert.isTrue(await shim.waitForCallsAsync("release", 1));
  }
}
