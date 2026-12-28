/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DetachedStart, DetachedStartReply, DetachedStartRequest } from "@noldova/desktop.electron";
import { FolderCreation, type IProcessStarter, LaunchStartFailedException } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { ElectronMainFixture } from "../fixtures/electron-main.fixture.js";
import { FakeParentPort } from "../fixtures/fake-parent-port.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class DetachedStartTests {
  @PlatformFixture.windowsOnly()
  @TestMethod
  public opensTheRequestedFileInAVisibleWindowOnWindows(): Promise<void> {
    return DetachedStartTests.runInFolderAsync(async folder => {
      const entry = fileURLToPath(new URL("../fixtures/detached-window.fixture.js", import.meta.url));
      const page = path.join(folder, "My trip.html");
      const result = path.join(folder, "result.txt");
      await writeFile(page, "<title>Trip to the lake</title>");
      const port = new FakeParentPort();
      const environment: NodeJS.ProcessEnv = { ...process.env, ELECTRON_NO_ATTACH_CONSOLE: "1" };
      delete environment["ELECTRON_RUN_AS_NODE"];
      const request = new DetachedStartRequest(ElectronMainFixture.findElectron(),
        [entry, `--user-data-dir=${folder}`, page, result], path.join(folder, "start.log"), environment, false);

      await DetachedStart.runAsync(request.toJson(), port);
      const processId = DetachedStartReply.fromJson(port.messages[0]).requireProcessId();
      try {
        await Condition.waitAsync(() => !ElectronMainFixture.isRunning(processId));
      }
      finally {
        if (ElectronMainFixture.isRunning(processId))
          process.kill(processId);
      }
      Assert.areEqual("Trip to the lake", await readFile(result, "utf8"));
    });
  }

  @TestMethod
  public startsTheRequestedProgramAndRepliesWithItsProcess(): Promise<void> {
    return DetachedStartTests.runInFolderAsync(async folder => {
      const errorFile = path.join(folder, "start.log");
      const port = new FakeParentPort();
      const request = new DetachedStartRequest(process.execPath, ["-e", "console.error('started')"], errorFile, process.env);

      await DetachedStart.runAsync(request.toJson(), port);

      const processId = DetachedStartReply.fromJson(port.messages[0]).requireProcessId();
      Assert.isTrue(processId > 0);
      await Condition.waitAsync(async () => (await readFile(errorFile, "utf8")).includes("started\n"));
      Assert.areEqual(1, port.messages.length);
    });
  }

  @TestMethod
  public passesTheEnvironmentToTheStarter(): Promise<void> {
    const port = new FakeParentPort();
    const environments: NodeJS.ProcessEnv[] = [];
    const starter: IProcessStarter = { startAsync: (_executable, _arguments, environment) => Promise.resolve(environments.push(environment)) };

    return DetachedStart.runAsync(new DetachedStartRequest("node", [], "start.log", { ELECTRON_RUN_AS_NODE: "1", UNSET: undefined }).toJson(), port, starter).then(() => {
      Assert.areEqual("ELECTRON_RUN_AS_NODE", Object.keys(environments[0] ?? {}).join(","));
      Assert.areEqual("1", environments[0]?.["ELECTRON_RUN_AS_NODE"]);
      Assert.areEqual(1, DetachedStartReply.fromJson(port.messages[0]).processId);
    });
  }

  @TestMethod
  public async settlesOnlyOnceTheMainProcessAcknowledgesTheReply(): Promise<void> {
    const port = new FakeParentPort(false);
    const starter: IProcessStarter = { startAsync: () => Promise.resolve(4120) };
    let isSettled = false;

    const answering = DetachedStart.runAsync(new DetachedStartRequest("node", [], "start.log", {}).toJson(), port, starter).then(() => {
      isSettled = true;
    });
    await Condition.waitAsync(() => Promise.resolve(port.messages.length === 1));
    await new Promise(resolve => setImmediate(resolve));

    Assert.isFalse(isSettled);
    Assert.areEqual(4120, DetachedStartReply.fromJson(port.messages[0]).processId);
    port.acknowledge();
    await answering;
    Assert.isTrue(isSettled);
  }

  @TestMethod
  public async repliesWithTheFailure(): Promise<void> {
    const port = new FakeParentPort();
    const starter: IProcessStarter = { startAsync: () => Promise.reject(new LaunchStartFailedException("node")) };

    await DetachedStart.runAsync(new DetachedStartRequest("node", [], "start.log", {}).toJson(), port, starter);
    await DetachedStart.runAsync({ executable: "node" }, port, starter);

    Assert.areEqual("LaunchStartFailedException: The program node could not be started.", DetachedStartReply.fromJson(port.messages[0]).failure);
    Assert.isTrue(String(DetachedStartReply.fromJson(port.messages[1]).failure).startsWith("JsonException: "));
  }

  private static async runInFolderAsync(test: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("nol-detached-");
    try {
      await test(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
    }
  }
}
