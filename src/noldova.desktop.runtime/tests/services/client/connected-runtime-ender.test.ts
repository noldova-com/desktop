/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { Socket } from "node:net";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, Category, TestClass, TestMethod } from "@noldova/context.testing";
import { StopPolicy, UpdateProcess } from "@noldova/desktop.protocol";
import {
  AttachOptions, ClientSettings, DataDirectory, DiscoveryReader, LaunchSettings, ModuleDatabase, OwnershipLock, type RuntimeClient, RuntimeEntry,
  type RuntimeLauncher
} from "@noldova/desktop.runtime";

import { ConnectedRuntime } from "../../../src/models/connected-runtime.js";
import { ConnectedRuntimeReader } from "../../../src/services/client/connected-runtime.reader.js";
import { ConnectedRuntimeEnder } from "../../../src/services/client/connected-runtime-ender.js";
import { FolderWatch } from "../../../src/services/files/folder-watch.js";
import { AnsweringPeerCheckFixture } from "../../fixtures/answering-peer-check.fixture.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { HungRuntimeFixture } from "../../fixtures/hung-runtime.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
@Category("Packaging")
export class ConnectedRuntimeEnderTests {
  private static readonly STOP_TIMEOUT: number = 5_000;
  private static readonly PROBE: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const opened = new DatabaseSync(process.argv[1]);",
    "const probe = () => { try { opened.exec('BEGIN EXCLUSIVE'); opened.exec('ROLLBACK'); } catch {} };",
    "probe();",
    "setInterval(probe, 5);",
    "process.stdout.write('probing');"
  ].join("\n");

  @TestMethod
  public async endsTheRuntimeItWasConnectedToWithTheProcessesItStartedAndSaysSo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const logs: string[] = [];
    const launcher = ConnectedRuntimeEnderTests.launcher(directory, ConnectedRuntimeEnderTests.STOP_TIMEOUT, logs);
    const client = await ConnectedRuntimeEnderTests.connectAsync(launcher);

    const isEnded = await launcher.endNowAsync();

    Assert.areEqual(
      `The runtime ${String(hung.processId)} held the data directory but did not stop or answer, so it and the processes it started were ended.`,
      logs.join("\n"));
    Assert.isTrue(isEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    client.close();
  }

  @TestMethod
  public async leavesTheProcessRunningWhenTheTokenTheOwnershipOrTheProcessChangedOrTheDiscoveryIsUnreadable(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const logs: string[] = [];
    const reader = ConnectedRuntimeReader.create(directory, process.platform, process.execPath, UpdateBarrierFixture.PRESENCE);
    const ender = new ConnectedRuntimeEnder(directory, process.platform, reader, t => logs.push(t));
    const [stamp] = await UpdateBarrierFixture.PRESENCE.stampAsync([[hung.processId, "runtime"]]);
    Assert.isDefined(stamp);
    const token = (await DiscoveryReader.readAsync(directory))?.token ?? String.empty;
    const ownership = await reader.readOwnershipAsync() ?? String.empty;
    const earlier = new UpdateProcess(stamp.processId, stamp.earliest - 3_600_000, stamp.latest - 3_600_000, stamp.role);
    const outcomes: boolean[] = [];

    outcomes.push(await ender.endFoundAsync(new ConnectedRuntime(stamp, "another-token", ownership)));
    outcomes.push(await ender.endFoundAsync(new ConnectedRuntime(stamp, token, "0:0")));
    outcomes.push(await ender.endFoundAsync(new ConnectedRuntime(earlier, token, ownership)));
    await writeFile(directory.discoveryFile, "{");
    outcomes.push(await ender.endFoundAsync(new ConnectedRuntime(stamp, token, ownership)));

    Assert.areEqual("false,false,false,false", outcomes.join(","));
    Assert.isTrue(hung.isRunning);
    const replaced = ConnectedRuntimeEnderTests.left("another runtime took the data directory over");
    Assert.areEqual([replaced, replaced, ConnectedRuntimeEnderTests.left("the runtime this app was connected to is gone")].join("\n"), logs.slice(0, 3).join("\n"));
    Assert.isTrue(logs[3]?.includes(directory.discoveryFile) === true, logs[3]);
    Assert.areEqual(4, logs.length);
  }

  @TestMethod
  public async leavesARuntimeWhoseProcessTheSystemDoesNotConfirmRunning(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const logs: string[] = [];
    const reader = new ConnectedRuntimeReader(directory, { readProcessId: () => hung.processId }, new AnsweringPeerCheckFixture(false), UpdateBarrierFixture.PRESENCE);
    const ender = new ConnectedRuntimeEnder(directory, process.platform, reader, t => logs.push(t));

    ender.remember(new Socket(), RuntimeServerFixture.TOKEN);
    const isEnded = await ender.endFoundAsync(await ender.findAsync());

    Assert.isFalse(isEnded);
    Assert.isTrue(hung.isRunning);
    Assert.areEqual(ConnectedRuntimeEnderTests.left("the system did not confirm the process this app was connected to"), logs.join("\n"));
  }

  @TestMethod
  public async endsNothingOnceTheDirectoryIsFree(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    OwnershipLock.acquire(directory).release();
    const logs: string[] = [];
    const reader = ConnectedRuntimeReader.create(directory, process.platform, process.execPath, UpdateBarrierFixture.PRESENCE);
    const [stamp] = await UpdateBarrierFixture.PRESENCE.stampAsync([[process.pid, "runtime"]]);
    Assert.isDefined(stamp);

    const isEnded = await new ConnectedRuntimeEnder(directory, process.platform, reader, t => logs.push(t))
      .endFoundAsync(new ConnectedRuntime(stamp, "token", await reader.readOwnershipAsync() ?? String.empty));

    Assert.isFalse(isEnded);
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  public async saysWhyTheConnectedProcessCouldNotBeReadAndLeavesItRunning(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const logs: string[] = [];
    const reader = new ConnectedRuntimeReader(directory, { readProcessId: () => { throw new Error("Not read."); } }, new AnsweringPeerCheckFixture(true), UpdateBarrierFixture.PRESENCE);
    const ender = new ConnectedRuntimeEnder(directory, process.platform, reader, t => logs.push(t));

    ender.remember(new Socket(), RuntimeServerFixture.TOKEN);
    const isEnded = await ender.endFoundAsync(await ender.findAsync());

    Assert.isFalse(isEnded);
    Assert.isTrue(hung.isRunning);
    Assert.areEqual(ConnectedRuntimeEnderTests.left("its process could not be read: Error: Not read"), logs.join("\n"));
  }

  @TestMethod
  public async leavesAProcessThatOpensAndChecksTheOwnershipRunning(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const launcher = ConnectedRuntimeEnderTests.launcher(directory, ConnectedRuntimeEnderTests.STOP_TIMEOUT);
    const client = await ConnectedRuntimeEnderTests.connectAsync(launcher);
    const probe = spawn(process.execPath, ["-e", ConnectedRuntimeEnderTests.PROBE, directory.ownershipDatabase], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
    const exited = once(probe, "exit");
    try {
      await once(probe.stdout, "data");

      const isEnded = await launcher.endNowAsync();

      Assert.isTrue(isEnded);
      Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
      Assert.isNull(probe.exitCode);
      Assert.isNull(probe.signalCode);
    }
    finally {
      client.close();
      probe.kill("SIGKILL");
      await exited;
    }
  }

  @TestMethod
  public async endsAConnectedRuntimeThatStillHoldsTheDirectoryAtTheStopTimeoutButNotWhenNoneRuns(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const hungDirectory = new DataDirectory(path.join(folder.path, "hung"));
    await using hung = await HungRuntimeFixture.startAsync(hungDirectory.root);
    const launcher = ConnectedRuntimeEnderTests.launcher(hungDirectory, 300);
    const client = await ConnectedRuntimeEnderTests.connectAsync(launcher);

    const isHungEnded = await launcher.endUnstoppedAsync();
    const none = ConnectedRuntimeEnderTests.launcher(new DataDirectory(path.join(folder.path, "none")), 300);
    const isNoneEnded = await none.endUnstoppedAsync() || await none.endNowAsync();

    Assert.isTrue(isHungEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(isNoneEnded);
    client.close();
  }

  @TestMethod
  public async endsARuntimeWhoseCloseWaitsForAFlushTheDiskNeverFinishesAndKeepsItsSave(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const launcher = ConnectedRuntimeEnderTests.launcher(directory, 3_000);
    const client = await ConnectedRuntimeEnderTests.connectAsync(launcher);
    await hung.closeOnAHeldFlushAsync();

    const isEnded = await launcher.endUnstoppedAsync();
    const isGone = await WaitFixture.untilAsync(() => hung.isGone, 10_000);
    using reopened = await ModuleDatabase.openAsync(directory, "notes", [HungRuntimeFixture.NOTES]);

    Assert.isTrue(isEnded);
    Assert.isTrue(isGone);
    Assert.areEqual(1, reopened.readAll("SELECT id FROM notes").length);
    client.close();
  }

  @TestMethod
  public async leavesARuntimeThatTookTheDirectoryOverDuringTheStopTimeoutRunning(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using stopping = await HungRuntimeFixture.startAsync(directory.root);
    await using next = await HungRuntimeFixture.loadAsync(directory.root);
    const launcher = ConnectedRuntimeEnderTests.launcher(directory, ConnectedRuntimeEnderTests.STOP_TIMEOUT);
    await ConnectedRuntimeEnderTests.connectAsync(launcher);

    const isEnded = await ConnectedRuntimeEnderTests.passFirstWaitAsync(ConnectedRuntimeEnderTests.STOP_TIMEOUT, async () => {
      await stopping.giveUpAsync();
      await next.publishAsync();
    }, () => launcher.endUnstoppedAsync());

    Assert.isFalse(isEnded);
    Assert.areEqual(0, stopping.exitCode);
    Assert.isTrue(next.isRunning);
    Assert.areEqual(next.processId, (await DiscoveryReader.readAsync(directory))?.processId);
  }

  private static launcher(directory: DataDirectory, stopTimeout: number, logs: string[] = []): RuntimeLauncher {
    return UpdateBarrierFixture.createLauncher(ConnectedRuntimeEnderTests.settings(directory, 5_000, 5_000, stopTimeout), RuntimeServerFixture.IDENTITY, undefined, t => logs.push(t));
  }

  private static connectAsync(launcher: RuntimeLauncher): Promise<RuntimeClient> {
    return launcher.attachAsync("main", new ClientListenerFixture(), StopPolicy.IfIdle, new AttachOptions(false));
  }

  private static left(reason: string): string {
    return `A runtime still holds the data directory and was left running: ${reason}.`;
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
