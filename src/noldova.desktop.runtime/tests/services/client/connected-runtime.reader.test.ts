/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Socket } from "node:net";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory } from "@noldova/desktop.runtime";

import { ConnectedRuntimeReader } from "../../../src/services/client/connected-runtime.reader.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { AnsweringPeerCheckFixture } from "../../fixtures/answering-peer-check.fixture.js";
import { HungRuntimeFixture } from "../../fixtures/hung-runtime.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";

@TestClass
export class ConnectedRuntimeReaderTests {
  @TestMethod
  public async readsAConfirmedRuntimeWithItsStartItsTokenAndTheOwnershipFile(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-crr-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const reader = ConnectedRuntimeReaderTests.reader(directory, [hung.processId], true);

    const connected = await reader.readAsync(new Socket(), "token");

    Assert.isNotNull(connected);
    Assert.areEqual(hung.processId, connected.process.processId);
    Assert.areEqual("token", connected.token);
    Assert.areEqual(await reader.readOwnershipAsync(), connected.ownership);
    Assert.isNotNull(connected.generation);
    Assert.areEqual(connected.generation, await reader.readGenerationAsync(hung.processId));
    Assert.isNull(await reader.readGenerationAsync(process.pid));
    Assert.isTrue(await reader.isRunningAsync(connected));
    await hung.giveUpAsync();
    Assert.isFalse(await reader.isRunningAsync(connected));
  }

  @TestMethod
  public async readsNoneWithoutAProcessAConfirmedProgramAnOwnershipFileOrAnOpenConnection(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-crr-");
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await using hung = await HungRuntimeFixture.startAsync(directory.root);
    const closed = new Socket();
    closed.destroy();
    const missing = new DataDirectory(path.join(folder.path, "missing"));

    const read = await Promise.all([
      ConnectedRuntimeReaderTests.reader(directory, [null], true).readAsync(new Socket(), "token"),
      ConnectedRuntimeReaderTests.reader(directory, [process.pid], true).readAsync(new Socket(), "token"),
      ConnectedRuntimeReaderTests.reader(directory, [2 ** 30], true).readAsync(new Socket(), "token"),
      ConnectedRuntimeReaderTests.reader(directory, [hung.processId], false).readAsync(new Socket(), "token"),
      ConnectedRuntimeReaderTests.reader(directory, [hung.processId, hung.childId], true).readAsync(new Socket(), "token"),
      ConnectedRuntimeReaderTests.reader(directory, [hung.processId], true).readAsync(closed, "token"),
      ConnectedRuntimeReaderTests.reader(missing, [hung.processId], true).readAsync(new Socket(), "token")
    ]);

    Assert.isTrue(read.every(t => Object.isNull(t)), JSON.stringify(read));
  }

  @TestMethod
  @TestData("win32")
  @TestData("linux")
  @TestData("darwin")
  public async readsThroughTheSystemsOwnCheckAndNoneWithoutAConnection(platform: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = new DataDirectory(path.join(folder.path, "missing"));

    Assert.isNull(await ConnectedRuntimeReader.create(missing, platform, process.execPath, UpdateBarrierFixture.PRESENCE).readAsync(new Socket(), "token"));
  }

  @TestMethod
  public async passesOnWhyTheOwnershipFileCannotBeRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "da\0ta"));

    const error = await Assert.throwsAsync(() => ConnectedRuntimeReaderTests.reader(directory, [null], true).readOwnershipAsync(), TypeError);

    Assert.isTrue(error.message.includes("null bytes"), error.message);
    Assert.isNull(await ConnectedRuntimeReaderTests.reader(directory, [null], true).readGenerationAsync(process.pid));
  }

  private static reader(directory: DataDirectory, processIds: readonly (number | null)[], isRuntime: boolean): ConnectedRuntimeReader {
    let reads = 0;
    return new ConnectedRuntimeReader(directory, { readProcessId: () => processIds[Math.min(reads++, processIds.length - 1)] ?? null }, new AnsweringPeerCheckFixture(isRuntime),
      UpdateBarrierFixture.PRESENCE);
  }
}
