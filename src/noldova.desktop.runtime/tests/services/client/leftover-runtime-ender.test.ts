/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { ProcessIdentity } from "@noldova/context.processes";
import { Assert, Category, TestClass, TestMethod } from "@noldova/context.testing";
import { UpdateProcess } from "@noldova/desktop.protocol";
import {
  ClientSettings, DataDirectory, DiscoveryReader, FolderCreation, LaunchLimitReachedException, LaunchSettings, LeftoverRuntime, ModuleDatabase, OwnershipLock, RuntimeDiscovery, RuntimeEntry,
  RuntimeExitedException, type RuntimeLauncher
} from "@noldova/desktop.runtime";

import type { OwnershipRecord } from "../../../src/models/ownership-record.js";
import { LeftoverRuntimeEnder } from "../../../src/services/client/leftover-runtime-ender.js";
import { FolderWatch } from "../../../src/services/files/folder-watch.js";
import { ProcessHold } from "../../../src/services/process/process-hold.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { FakeRuntimeFixture } from "../../fixtures/fake-runtime.fixture.js";
import { HungRuntimeFixture } from "../../fixtures/hung-runtime.fixture.js";
import { LeftoverRuntimeFixture } from "../../fixtures/leftover-runtime.fixture.js";
import { OwnershipRecordFixture } from "../../fixtures/ownership-record.fixture.js";
import { PassedWaitsFixture } from "../../fixtures/passed-waits.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { ScriptedStarterFixture } from "../../fixtures/scripted-starter.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
@Category("Packaging")
export class LeftoverRuntimeEnderTests {
  private static readonly LAUNCH_LIMIT: number = 6_000;
  private static readonly STOP_TIMEOUT: number = 5_000;
  private static readonly LEFT: string = "A runtime still holds the data directory and was left running: this app was not connected to it, and no record it can use names its process.";
  private static readonly ENDED: string =
    `The runtime ${LeftoverRuntimeFixture.PROCESS_ID} held the data directory but did not stop or answer, so it and the processes it started were ended.`;

  @TestMethod
  public async endsTheRecordedProcessAndSaysSo(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    const ender = fixture.createEnder();

    Assert.isTrue(await ender.endRecordedAsync(await ender.readGenerationAsync()));

    Assert.areEqual(String(LeftoverRuntimeFixture.PROCESS_ID), fixture.ended.join());
    Assert.areEqual(LeftoverRuntimeEnderTests.ENDED, fixture.logs.join("\n"));
  }

  @TestMethod
  public async leavesTheProcessRunningInEveryCaseTheRecordDoesNotProveIt(): Promise<void> {
    const later = new UpdateProcess(LeftoverRuntimeFixture.PROCESS_ID, 1_001, 1_011, "runtime");
    const cases: readonly (readonly [string, (fixture: LeftoverRuntimeFixture) => Promise<void> | void])[] = [
      ["no record", t => t.forgetAsync()],
      ["the folder is open", t => { t.isPrivate = () => Promise.resolve(false); }],
      ["the disk drops the mark", t => { t.keepsMark = () => Promise.resolve(false); }],
      ["another folder", t => t.recordAsync("first", "0:0")],
      ["another lock", t => t.recordAsync("first", undefined, "0:0")],
      ["another user", t => t.recordAsync("first", undefined, undefined, 99_999)],
      ["another start", t => { t.stamp = later; }],
      ["the process is gone from the table", t => { t.stamp = undefined; }],
      ["the process is gone", t => { t.identity = undefined; }],
      ["another program", t => { t.program = "/opt/other"; }],
      ["an unreadable program", t => { t.program = null; }],
      ["another account", t => { t.isOwn = false; }],
      ["the folder is opened meanwhile", t => {
        let reads = 0;
        t.isPrivate = () => Promise.resolve(++reads === 1);
      }],
      ["the record is replaced meanwhile", t => {
        t.keepsMark = async () => {
          await t.recordAsync("second");
          return true;
        };
      }]
    ];
    const outcomes: string[] = [];

    for (const [name, arrange] of cases) {
      await using fixture = await LeftoverRuntimeFixture.createAsync();
      await arrange(fixture);
      const ender = fixture.createEnder();
      const isEnded = await ender.endRecordedAsync(await ender.readGenerationAsync());
      outcomes.push([name, isEnded, fixture.ended.length, fixture.logs.join()].join("|"));
    }

    Assert.areEqual(cases.map(([name]) => [name, false, 0, LeftoverRuntimeEnderTests.LEFT].join("|")).join("\n"), outcomes.join("\n"));
  }

  @TestMethod
  public async endsNothingWhenAnyReadingIsMissingUnreadableOrOfAnotherRecordThanTheOneThatWaited(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    const ender = fixture.createEnder();
    const waited = await ender.readGenerationAsync();
    const first = await fixture.records.readAsync();
    await fixture.recordAsync("second");
    const second = await fixture.records.readAsync();
    const lock = waited.split("\n", 1).join();
    const unreadable = new Error("EACCES: not readable");
    fixture.readText = () => Promise.reject(unreadable);
    const unread = await ender.readGenerationAsync();
    fixture.readText = null;
    const cases: readonly (readonly [string, string, readonly (OwnershipRecord | Error | null)[]])[] = [
      ["the first look found no record", `${lock}\n`, [first, first]],
      ["the first look could not read the record", unread, [first, first]],
      ["the first look found no ownership file", waited.slice(lock.length), [first, first]],
      ["the first look found nothing", "\n", [first, first]],
      ["another record all along", waited, [second, second]],
      ["another record at the end", waited, [first, second]],
      ["another record at first", waited, [second, first]],
      ["no record at the end", waited, [first, null]],
      ["an unreadable record at the end", waited, [first, unreadable]],
      ["an unreadable record at first", waited, [unreadable, first]]
    ];
    const outcomes: string[] = [];

    for (const [name, generation, readings] of cases) {
      let reads = 0;
      fixture.read = () => {
        const reading = readings[reads++] ?? null;
        return reading instanceof Error ? Promise.reject(reading) : Promise.resolve(reading);
      };
      outcomes.push([name, await ender.endRecordedAsync(generation)].join());
    }
    Assert.areEqual(cases.map(([name]) => [name, false].join()).join("\n"), outcomes.join("\n"));
    Assert.areEqual(0, fixture.ended.length);
    fixture.read = () => Promise.resolve(first);

    Assert.isTrue(await ender.endRecordedAsync(waited));
    Assert.areEqual(1, fixture.ended.length);
  }

  @TestMethod
  public async leavesARuntimeItDidNotWaitForItsWholeTimeOneThatLetGoAndEveryOneOnceCancelled(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    const ender = fixture.createEnder();
    const cancelled = new AbortController();
    cancelled.abort();

    Assert.isFalse(await ender.endRecordedAsync("another generation"));
    Assert.isFalse(await ender.endRecordedAsync(await ender.readGenerationAsync(), cancelled.signal));
    Assert.areEqual(LeftoverRuntimeEnderTests.LEFT, fixture.logs.join("\n"));
    fixture.lock.release();
    Assert.isFalse(await ender.endRecordedAsync(await ender.readGenerationAsync()));

    Assert.areEqual(0, fixture.ended.length);
    Assert.areEqual(1, fixture.logs.length);
  }

  @TestMethod
  public async saysWhyACheckFailedAndEndsNothing(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    fixture.keepsMark = () => Promise.reject(new Error("ENOSPC: no space"));
    const ender = fixture.createEnder();

    Assert.isFalse(await ender.endRecordedAsync(await ender.readGenerationAsync()));

    Assert.areEqual("A runtime still holds the data directory and was left running: Error: ENOSPC: no space", fixture.logs.join("\n"));
    Assert.areEqual(0, fixture.ended.length);
  }

  @TestMethod
  public async neverEndsARuntimeByItselfOnWindowsButFindsTheOneThatPublished(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    const ender = fixture.createEnder("win32");
    const reading = mock.method(DiscoveryReader, "readAsync");
    const generations = [await ender.readGenerationAsync()];
    await LeftoverRuntimeEnderTests.publishAsync(fixture.directory);
    generations.push(await ender.readGenerationAsync(), await ender.readGenerationAsync());
    const reads = reading.mock.callCount();
    reading.mock.restore();

    Assert.areEqual(2, new Set(generations).size);
    Assert.areEqual(generations[1], generations[2]);
    Assert.areEqual(0, reads, "the wait compares the discovery file without reading it");
    Assert.isFalse(await ender.endRecordedAsync(await ender.readGenerationAsync()));
    Assert.areEqual(LeftoverRuntimeEnderTests.LEFT, fixture.logs.join("\n"));
    Assert.areEqual(LeftoverRuntimeFixture.PROCESS_ID, (await ender.findAsync())?.process.processId);
    Assert.areEqual(0, fixture.ended.length);
  }

  @TestMethod
  public async findsTheRuntimeItsDiscoveryNamesWhenThereIsNoRecordAndNoneWhenThatProcessCameLater(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    await fixture.forgetAsync();
    const ender = fixture.createEnder();
    const found: (LeftoverRuntime | null)[] = [await ender.findAsync()];

    await LeftoverRuntimeEnderTests.publishAsync(fixture.directory);
    found.push(await ender.findAsync());
    fixture.identity = new ProcessIdentity(LeftoverRuntimeFixture.PROCESS_ID, Date.now() + 3_600_000);
    found.push(await ender.findAsync());
    fixture.identity = undefined;
    found.push(await ender.findAsync());
    await LeftoverRuntimeEnderTests.publishAsync(fixture.directory, process.pid);
    fixture.identity = new ProcessIdentity(process.pid, 1_000);
    found.push(await ender.findAsync());
    Assert.areEqual(0, fixture.logs.length);
    await writeFile(fixture.directory.discoveryFile, "{");
    found.push(await ender.findAsync());

    Assert.areEqual("none,/opt/app,none,none,none,none", found.map(t => t?.program ?? "none").join());
    Assert.isTrue(fixture.logs.length === 1 && fixture.logs[0]?.includes(fixture.directory.discoveryFile) === true, fixture.logs.join("\n"));
  }

  @TestMethod
  public async findsTheRuntimeItsDiscoveryNamesWhenTheRecordCannotBeRead(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    fixture.isPrivate = () => Promise.reject(new Error("EACCES: not readable"));
    const ender = fixture.createEnder();

    Assert.isNull(await ender.findAsync());
    await LeftoverRuntimeEnderTests.publishAsync(fixture.directory);

    Assert.areEqual(LeftoverRuntimeFixture.PROCESS_ID, (await ender.findAsync())?.process.processId);
    Assert.areEqual(0, fixture.logs.length);
  }

  @TestMethod
  public async namesAndEndsNothingWhenAnotherRuntimeTookTheDirectoryAndTheEarlierOneStillRuns(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    await fixture.forgetAsync();
    fixture.lock.release();
    using next = OwnershipLock.acquire(fixture.directory);
    const ender = fixture.createEnder();

    Assert.isNull(await ender.findAsync());
    Assert.isFalse(await ender.endRecordedAsync(await ender.readGenerationAsync()));

    Assert.isTrue(next.isHeld);
    Assert.areEqual(0, fixture.ended.length);
  }

  @TestMethod
  public async endsTheProcessThePersonWasShownOnlyWhileItIsTheSame(): Promise<void> {
    await using fixture = await LeftoverRuntimeFixture.createAsync();
    const ender = fixture.createEnder();
    const shown = await ender.findAsync();
    Assert.isNotNull(shown);
    const outcomes: boolean[] = [];

    outcomes.push(await ender.endAsync(new LeftoverRuntime(shown.process, "/opt/other")));
    fixture.stamp = new UpdateProcess(LeftoverRuntimeFixture.PROCESS_ID, 1_001, 1_011, "runtime");
    outcomes.push(await ender.endAsync(shown));
    fixture.stamp = shown.process;
    fixture.identity = undefined;
    outcomes.push(await ender.endAsync(shown));
    fixture.identity = new ProcessIdentity(LeftoverRuntimeFixture.PROCESS_ID, 1_000);
    const holding = mock.method(ProcessHold, "open", () => null);
    try {
      outcomes.push(await ender.endAsync(shown));
    }
    finally {
      holding.mock.restore();
    }
    Assert.areEqual(0, fixture.ended.length);
    fixture.endsAny = false;
    outcomes.push(await ender.endAsync(shown));
    fixture.endsAny = true;
    outcomes.push(await ender.endAsync(shown));

    Assert.areEqual("false,false,false,false,false,true", outcomes.join());
    Assert.areEqual(LeftoverRuntimeEnderTests.ENDED, fixture.logs.join("\n"));
  }

  @TestMethod
  public async startsTheWaitAgainWhenAnotherRuntimeTakesTheDirectoryOver(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    using waits = new PassedWaitsFixture();
    const reading = mock.method(LeftoverRuntimeEnder.prototype, "readGenerationAsync", () => Promise.resolve(waits.passed < 3_000 ? "first" : "second"));
    const ending = mock.method(LeftoverRuntimeEnder.prototype, "endRecordedAsync", () => Promise.resolve(false));
    try {
      await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 5_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
        LaunchLimitReachedException);
    }
    finally {
      reading.mock.restore();
      ending.mock.restore();
      starter.processIds.forEach(t => process.kill(t));
    }

    Assert.areEqual("second", ending.mock.calls.map(t => String(t.arguments)).join());
    Assert.areEqual(3_200 + 5_000, waits.passed);
  }

  @TestMethod
  public async waitsForARuntimeThatTookTheDirectoryOverJustAsTheTimeWasUp(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    using waits = new PassedWaitsFixture();
    let generation = "first";
    const reading = mock.method(LeftoverRuntimeEnder.prototype, "readGenerationAsync", () => Promise.resolve(generation));
    const ending = mock.method(LeftoverRuntimeEnder.prototype, "endRecordedAsync", () => {
      generation = "second";
      return Promise.resolve(false);
    });
    try {
      await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 5_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
        LaunchLimitReachedException);
    }
    finally {
      reading.mock.restore();
      ending.mock.restore();
      starter.processIds.forEach(t => process.kill(t));
    }

    Assert.areEqual("first,second", ending.mock.calls.map(t => String(t.arguments)).join());
    Assert.areEqual(10_000, waits.passed);
  }

  @TestMethod
  public async namesARuntimeWithoutARecordAtTheLimitAndEndsItWhenAsked(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root, HungRuntimeFixture.SILENT);
    await OwnershipRecordFixture.emptyAsync(directory.root);
    const launcher = UpdateBarrierFixture.createLauncher(LeftoverRuntimeEnderTests.settings(directory, 5_000, LeftoverRuntimeEnderTests.LAUNCH_LIMIT), RuntimeServerFixture.IDENTITY,
      new ScriptedStarterFixture("process.exitCode = 1;"));

    const exception = await LeftoverRuntimeEnderTests.passFirstWaitAsync(LeftoverRuntimeEnderTests.LAUNCH_LIMIT, () => Promise.resolve(),
      () => Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), LaunchLimitReachedException));

    Assert.isTrue(hung.isRunning);
    const leftover = exception.leftover;
    Assert.isNotNull(leftover);
    Assert.areEqual(hung.processId, leftover.process.processId);
    Assert.isTrue(await launcher.endLeftoverAsync(leftover));
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(await launcher.endLeftoverAsync(leftover));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async endsARuntimeThatHoldsTheDirectoryButNeverAnswersWithTheProcessesItStartedAtTheLimitAndStartsAnother(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root, HungRuntimeFixture.SILENT);
    const starter = new ScriptedStarterFixture("console.error('It started after the end.'); process.exitCode = 1;");
    const logs: string[] = [];

    const launcher = UpdateBarrierFixture.createLauncher(LeftoverRuntimeEnderTests.settings(directory, 5_000, LeftoverRuntimeEnderTests.LAUNCH_LIMIT), RuntimeServerFixture.IDENTITY,
      starter, t => logs.push(t));

    const exception = await LeftoverRuntimeEnderTests.passFirstWaitAsync(LeftoverRuntimeEnderTests.LAUNCH_LIMIT, () => Promise.resolve(),
      () => Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), RuntimeExitedException));

    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.areEqual("The runtime exited while starting: It started after the end.", exception.message);
    Assert.areEqual(1, starter.processIds.length);
    Assert.isTrue(logs.includes(`The runtime ${String(hung.processId)} held the data directory but did not stop or answer, so it and the processes it started were ended.`), logs.join("\n"));
  }

  @TestMethod
  public async neitherEndsNorReplacesARuntimeThatClosesTheConnectionDuringTheHandshake(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using refusing = await HungRuntimeFixture.startAsync(directory.root, HungRuntimeFixture.REFUSING);
    const starter = new ScriptedStarterFixture("process.exitCode = 1;");
    const logs: string[] = [];
    const launcher = UpdateBarrierFixture.createLauncher(LeftoverRuntimeEnderTests.settings(directory, 5_000, LeftoverRuntimeEnderTests.LAUNCH_LIMIT), RuntimeServerFixture.IDENTITY,
      starter, t => logs.push(t));

    await LeftoverRuntimeEnderTests.passFirstWaitAsync(LeftoverRuntimeEnderTests.LAUNCH_LIMIT, () => Promise.resolve(),
      () => Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), LaunchLimitReachedException));

    Assert.isTrue(refusing.isRunning);
    Assert.areEqual(0, starter.processIds.length);
    Assert.areEqual(String.empty, logs.join("\n"));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async endsARuntimeThatStillHoldsTheDirectoryAtTheStopTimeoutButNotWhenNoneRuns(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const hungDirectory = new DataDirectory(path.join(folder.path, "hung"));
    await using hung = await HungRuntimeFixture.startAsync(hungDirectory.root);

    const isHungEnded = await LeftoverRuntimeEnderTests.launcher(hungDirectory, 300).endUnstoppedAsync();
    const isNoneEnded = await LeftoverRuntimeEnderTests.launcher(new DataDirectory(path.join(folder.path, "none")), 300).endUnstoppedAsync();

    Assert.isTrue(isHungEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(isNoneEnded);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async endsARuntimeThatHoldsTheDirectoryAtOnceButNothingWhenNoneRuns(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "hung"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);

    const isHungEnded = await LeftoverRuntimeEnderTests.launcher(directory, LeftoverRuntimeEnderTests.STOP_TIMEOUT).endNowAsync();
    const isNoneEnded = await LeftoverRuntimeEnderTests.launcher(new DataDirectory(path.join(folder.path, "none")), LeftoverRuntimeEnderTests.STOP_TIMEOUT).endNowAsync();

    Assert.isTrue(isHungEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(isNoneEnded);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async endsARuntimeWhoseCloseWaitsForAFlushTheDiskNeverFinishesAndKeepsItsSave(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    await hung.closeOnAHeldFlushAsync();
    await rename(directory.discoveryFile, path.join(folder.path, "withdrawn.json"));

    const isEnded = await LeftoverRuntimeEnderTests.launcher(directory, 3_000).endUnstoppedAsync();
    const isGone = await WaitFixture.untilAsync(() => hung.isGone, 10_000);
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [HungRuntimeFixture.NOTES]);

    Assert.isTrue(isEnded);
    Assert.isTrue(isGone);
    Assert.areEqual(1, reopened.readAll("SELECT id FROM notes").length);
  }

  @TestMethod
  public async waitsForARuntimeThatGivesUpTheDirectoryWithinTheStopTimeoutAndEndsNothing(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using stopping = await HungRuntimeFixture.startAsync(directory.root);

    const isEnded = await LeftoverRuntimeEnderTests.passFirstWaitAsync(0, () => stopping.giveUpAsync(),
      () => LeftoverRuntimeEnderTests.launcher(directory, LeftoverRuntimeEnderTests.STOP_TIMEOUT).endUnstoppedAsync());

    Assert.isFalse(isEnded);
    Assert.areEqual(0, stopping.exitCode);
  }

  @TestMethod
  public async leavesARuntimeRunningWhenTheWaitForItsEndIsCancelled(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using running = await HungRuntimeFixture.startAsync(directory.root);
    const cancelled = new AbortController();

    const isEnded = await LeftoverRuntimeEnderTests.passFirstWaitAsync(LeftoverRuntimeEnderTests.STOP_TIMEOUT, () => {
      cancelled.abort();
      return Promise.resolve();
    }, () => LeftoverRuntimeEnderTests.launcher(directory, LeftoverRuntimeEnderTests.STOP_TIMEOUT).endUnstoppedAsync(cancelled.signal));

    Assert.isFalse(isEnded);
    Assert.isTrue(running.isRunning);
  }

  @TestMethod
  public async leavesARuntimeThatTookTheDirectoryOverDuringTheStopTimeoutRunning(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-left-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using stopping = await HungRuntimeFixture.startAsync(directory.root);
    await using next = await HungRuntimeFixture.loadAsync(directory.root);

    const isEnded = await LeftoverRuntimeEnderTests.passFirstWaitAsync(LeftoverRuntimeEnderTests.STOP_TIMEOUT, async () => {
      await stopping.giveUpAsync();
      await next.publishAsync();
    }, () => LeftoverRuntimeEnderTests.launcher(directory, LeftoverRuntimeEnderTests.STOP_TIMEOUT).endUnstoppedAsync());

    Assert.isFalse(isEnded);
    Assert.areEqual(0, stopping.exitCode);
    Assert.isTrue(next.isRunning);
    Assert.areEqual(next.processId, (await DiscoveryReader.readAsync(directory))?.processId);
  }

  private static launcher(directory: DataDirectory, stopTimeout: number): RuntimeLauncher {
    return UpdateBarrierFixture.createLauncher(LeftoverRuntimeEnderTests.settings(directory, 5_000, 5_000, stopTimeout), RuntimeServerFixture.IDENTITY);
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

  private static async publishAsync(directory: DataDirectory, processId: number = LeftoverRuntimeFixture.PROCESS_ID): Promise<void> {
    await FolderCreation.createAsync(directory.discoveryFolder);
    await writeFile(directory.discoveryFile, JSON.stringify(new RuntimeDiscovery("tcp:127.0.0.1:4200", RuntimeServerFixture.TOKEN, processId, LeftoverRuntimeFixture.PROGRAM, "0.0.1", 1, "build").toJson()));
  }
}
