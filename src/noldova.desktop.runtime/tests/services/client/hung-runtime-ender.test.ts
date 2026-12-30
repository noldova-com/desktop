/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { rename, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, Category, TestClass, TestMethod } from "@noldova/context.testing";
import {
  ClientSettings, DataDirectory, DiscoveryReader, LaunchSettings, ModuleDatabase, RuntimeDiscovery, RuntimeEntry, RuntimeExitedException, type RuntimeLauncher
} from "@noldova/desktop.runtime";

import { HungRuntimeEnder } from "../../../src/services/client/hung-runtime-ender.js";
import { FolderWatch } from "../../../src/services/files/folder-watch.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { HungRuntimeFixture } from "../../fixtures/hung-runtime.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { ScriptedStarterFixture } from "../../fixtures/scripted-starter.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
@Category("Packaging")
export class HungRuntimeEnderTests {
  private static readonly LAUNCH_LIMIT: number = 6_000;
  private static readonly STOP_TIMEOUT: number = 5_000;

  @TestMethod
  public async endsTheRuntimeTheDiscoveryNamesWithTheProcessesItStartedAndSaysSo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const logs: string[] = [];

    const isEnded = await new HungRuntimeEnder(directory, process.platform, t => logs.push(t)).endAsync();

    Assert.isTrue(isEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.areEqual(
      `The runtime ${String(hung.processId)} held the data directory but did not stop or answer, so it and the processes it started were ended.`,
      logs.join("\n"));
  }

  @TestMethod
  public async endsNothingWhenTheProcessStartedAfterTheDiscoveryRunsAnotherExecutableOrIsGoneOrTheDiscoveryIsUnreadableOrMissing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const logs: string[] = [];
    const ender = new HungRuntimeEnder(directory, process.platform, t => logs.push(t));
    const published = await DiscoveryReader.readAsync(directory);
    Assert.isNotNull(published);
    const publish = (processId: number, executable: string): Promise<void> => writeFile(directory.discoveryFile, JSON.stringify(new RuntimeDiscovery(
      published.endpoint, published.token, processId, executable, published.productVersion, published.protocolVersion, published.build).toJson()));
    const exited = spawn(process.execPath, ["-e", String.empty], { stdio: "ignore" });
    await once(exited, "exit");
    const outcomes: boolean[] = [];

    const anHourAgo = new Date(Date.now() - 3_600_000);
    await utimes(directory.discoveryFile, anHourAgo, anHourAgo);
    outcomes.push(await ender.endAsync());
    await publish(hung.processId, path.join(folder.path, "other", path.basename(process.execPath)));
    outcomes.push(await ender.endAsync());
    await publish(exited.pid ?? 0, process.execPath);
    outcomes.push(await ender.endAsync());
    await writeFile(directory.discoveryFile, "{");
    outcomes.push(await ender.endAsync());
    await rename(directory.discoveryFile, path.join(folder.path, "moved.json"));
    outcomes.push(await ender.endAsync());

    Assert.areEqual("false,false,false,false,false", outcomes.join(","));
    Assert.isTrue(hung.isRunning);
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  public async endsARuntimeThatHoldsTheDirectoryButNeverAnswersWithTheProcessesItStartedAtTheLimitAndStartsAnother(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root, true);
    const starter = new ScriptedStarterFixture("console.error('It started after the end.'); process.exitCode = 1;");
    const logs: string[] = [];

    const launcher = UpdateBarrierFixture.createLauncher(HungRuntimeEnderTests.settings(directory, 5_000, HungRuntimeEnderTests.LAUNCH_LIMIT), RuntimeServerFixture.IDENTITY,
      starter, t => logs.push(t));

    const exception = await HungRuntimeEnderTests.passFirstWaitAsync(HungRuntimeEnderTests.LAUNCH_LIMIT, () => Promise.resolve(),
      () => Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), RuntimeExitedException));

    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.areEqual("The runtime exited while starting: It started after the end.", exception.message);
    Assert.areEqual(1, starter.processIds.length);
    Assert.isTrue(logs.includes(`The runtime ${String(hung.processId)} held the data directory but did not stop or answer, so it and the processes it started were ended.`), logs.join("\n"));
  }

  @TestMethod
  public async endsARuntimeThatStillHoldsTheDirectoryAtTheStopTimeoutButNotWhenNoneRuns(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const hungDirectory = new DataDirectory(path.join(folder.path, "hung"));
    await using hung = await HungRuntimeFixture.startAsync(hungDirectory.root);

    const isHungEnded = await HungRuntimeEnderTests.launcher(hungDirectory, 300).endUnstoppedAsync();
    const isNoneEnded = await HungRuntimeEnderTests.launcher(new DataDirectory(path.join(folder.path, "none")), 300).endUnstoppedAsync();

    Assert.isTrue(isHungEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(isNoneEnded);
  }

  @TestMethod
  public async endsARuntimeThatHoldsTheDirectoryAtOnceButNothingWhenNoneRuns(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "hung"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);

    const isHungEnded = await HungRuntimeEnderTests.launcher(directory, HungRuntimeEnderTests.STOP_TIMEOUT).endNowAsync();
    const isNoneEnded = await HungRuntimeEnderTests.launcher(new DataDirectory(path.join(folder.path, "none")), HungRuntimeEnderTests.STOP_TIMEOUT).endNowAsync();

    Assert.isTrue(isHungEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(isNoneEnded);
  }

  @TestMethod
  public async endsARuntimeWhoseCloseWaitsForAFlushTheDiskNeverFinishesAndKeepsItsSave(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    await hung.closeOnAHeldFlushAsync();

    const isEnded = await HungRuntimeEnderTests.launcher(directory, 3_000).endUnstoppedAsync();
    const isGone = await WaitFixture.untilAsync(() => hung.isGone, 10_000);
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [HungRuntimeFixture.NOTES]);

    Assert.isTrue(isEnded);
    Assert.isTrue(isGone);
    Assert.areEqual(1, reopened.readAll("SELECT id FROM notes").length);
  }

  @TestMethod
  public async waitsForARuntimeThatGivesUpTheDirectoryWithinTheStopTimeoutAndEndsNothing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using stopping = await HungRuntimeFixture.startAsync(directory.root);

    const isEnded = await HungRuntimeEnderTests.passFirstWaitAsync(0, () => stopping.giveUpAsync(),
      () => HungRuntimeEnderTests.launcher(directory, HungRuntimeEnderTests.STOP_TIMEOUT).endUnstoppedAsync());

    Assert.isFalse(isEnded);
    Assert.areEqual(0, stopping.exitCode);
  }

  @TestMethod
  public async leavesARuntimeRunningWhenTheWaitForItsEndIsCancelled(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using running = await HungRuntimeFixture.startAsync(directory.root);
    const cancelled = new AbortController();

    const isEnded = await HungRuntimeEnderTests.passFirstWaitAsync(HungRuntimeEnderTests.STOP_TIMEOUT, () => {
      cancelled.abort();
      return Promise.resolve();
    }, () => HungRuntimeEnderTests.launcher(directory, HungRuntimeEnderTests.STOP_TIMEOUT).endUnstoppedAsync(cancelled.signal));

    Assert.isFalse(isEnded);
    Assert.isTrue(running.isRunning);
  }

  @TestMethod
  public async leavesARuntimeThatTookTheDirectoryOverDuringTheStopTimeoutRunning(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using stopping = await HungRuntimeFixture.startAsync(directory.root);
    await using next = await HungRuntimeFixture.loadAsync(directory.root);

    const isEnded = await HungRuntimeEnderTests.passFirstWaitAsync(HungRuntimeEnderTests.STOP_TIMEOUT, async () => {
      await stopping.giveUpAsync();
      await next.publishAsync();
    }, () => HungRuntimeEnderTests.launcher(directory, HungRuntimeEnderTests.STOP_TIMEOUT).endUnstoppedAsync());

    Assert.isFalse(isEnded);
    Assert.areEqual(0, stopping.exitCode);
    Assert.isTrue(next.isRunning);
    Assert.areEqual(next.processId, (await DiscoveryReader.readAsync(directory))?.processId);
  }

  private static launcher(directory: DataDirectory, stopTimeout: number): RuntimeLauncher {
    return UpdateBarrierFixture.createLauncher(HungRuntimeEnderTests.settings(directory, 5_000, 5_000, stopTimeout), RuntimeServerFixture.IDENTITY);
  }

  private static async passFirstWaitAsync<T>(time: number, act: () => Promise<void>, run: () => Promise<T>): Promise<T> {
    const wait = FolderWatch.prototype.waitAsync;
    const now = Date.now;
    let passed = 0;
    let acting: Promise<void> | null = null;
    const clock = mock.method(Date, "now", () => now() + passed);
    FolderWatch.prototype.waitAsync = async function (this: FolderWatch, timeout: number, isDone: () => boolean): Promise<boolean> {
      if (!Object.isNull(acting))
        return await wait.call(this, timeout, isDone);
      acting = act();
      await acting;
      passed = time;
      return await wait.call(this, timeout - time, isDone);
    };
    try {
      return await run();
    }
    finally {
      FolderWatch.prototype.waitAsync = wait;
      clock.mock.restore();
    }
  }

  private static settings(directory: DataDirectory, launchTimeout: number, launchLimit: number, stopTimeout: number = launchTimeout): LaunchSettings {
    return new LaunchSettings(directory, process.execPath, RuntimeEntry.entryPath, {}, process.platform, 30_000, launchTimeout, new ClientSettings(1_000, 2_000, 500), launchLimit, stopTimeout);
  }
}
