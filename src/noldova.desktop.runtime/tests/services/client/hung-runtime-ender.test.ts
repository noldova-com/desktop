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

import "@noldova/context.core";
import { Assert, Category, TestClass, TestMethod } from "@noldova/context.testing";
import {
  ClientSettings, DataDirectory, DiscoveryReader, LaunchSettings, RuntimeDiscovery, RuntimeEntry, RuntimeExitedException, type RuntimeLauncher
} from "@noldova/desktop.runtime";

import { HungRuntimeEnder } from "../../../src/services/client/hung-runtime-ender.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { HungRuntimeFixture } from "../../fixtures/hung-runtime.fixture.js";
import { OwnerProcessFixture } from "../../fixtures/owner-process.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { ScriptedStarterFixture } from "../../fixtures/scripted-starter.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
@Category("Packaging")
export class HungRuntimeEnderTests {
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
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const starter = new ScriptedStarterFixture("console.error('It started after the end.'); process.exitCode = 1;");
    const logs: string[] = [];

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(HungRuntimeEnderTests.settings(directory, 300, 600), RuntimeServerFixture.IDENTITY, starter, t => logs.push(t))
        .attachAsync("main", new ClientListenerFixture()),
      RuntimeExitedException);

    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.areEqual("The runtime exited while starting: It started after the end.", exception.message);
    Assert.areEqual(1, starter.processIds.length);
    Assert.isTrue(logs.includes(`The runtime ${String(hung.processId)} held the data directory but did not stop or answer, so it and the processes it started were ended.`), logs.join("\n"));
  }

  @TestMethod
  public async endsARuntimeThatStillHoldsTheDirectoryAtTheStopTimeoutButNotOneThatGivesItUpOrNone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const hungDirectory = new DataDirectory(path.join(folder.path, "hung"));
    const ownedDirectory = new DataDirectory(path.join(folder.path, "owned"));
    await using hung = await HungRuntimeFixture.startAsync(hungDirectory.root);
    await using owner = await OwnerProcessFixture.startAsync(ownedDirectory.root);
    const create = (directory: DataDirectory): RuntimeLauncher =>
      UpdateBarrierFixture.createLauncher(HungRuntimeEnderTests.settings(directory, 5_000, 5_000, 300), RuntimeServerFixture.IDENTITY);

    const isHungEnded = await create(hungDirectory).endUnstoppedAsync();
    const givingUp = create(ownedDirectory).endUnstoppedAsync();
    await owner.stopAsync();
    const isGivenUpEnded = await givingUp;
    const isNoneEnded = await create(new DataDirectory(path.join(folder.path, "none"))).endUnstoppedAsync();

    Assert.isTrue(isHungEnded);
    Assert.isTrue(await WaitFixture.untilAsync(() => hung.isGone, 10_000));
    Assert.isFalse(isGivenUpEnded);
    Assert.isFalse(isNoneEnded);
  }

  private static settings(directory: DataDirectory, launchTimeout: number, launchLimit: number, stopTimeout: number = launchTimeout): LaunchSettings {
    return new LaunchSettings(directory, process.execPath, RuntimeEntry.entryPath, {}, process.platform, 30_000, launchTimeout, new ClientSettings(1_000, 2_000, 500), launchLimit, stopTimeout);
  }
}
