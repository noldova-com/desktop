/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Event, Response, ShellEvents, ShellMethods } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeMicrophoneHost } from "../fixtures/fake-microphone-host.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { MicrophoneFixture } from "../fixtures/microphone.fixture.js";

@TestClass
export class MainProcessMicrophoneTests {
  @TestMethod
  public async startsAtAPressOnThePlaceItsOwnWindowTellsAndEndsAtItsWordTheLockAndSleep(): Promise<void> {
    await MainProcessMicrophoneTests.runAsync("darwin", true, async (electron, host, pressAsync) => {
      const trusted = MainProcessStartFixture.trustedEvent("darwin");
      const untrusted = { sender: { id: 1 }, senderFrame: null };

      electron.ipcMain.send("desktop:microphonePlace", untrusted, MicrophoneFixture.PLACE);
      await pressAsync();
      const unplaced = host.listeners.length;
      electron.ipcMain.send("desktop:microphonePlace", trusted, MicrophoneFixture.PLACE);
      await pressAsync();
      host.last?.onOpened();
      const states = [electron.ipcMain.invoke("desktop:readMicrophone", trusted), electron.ipcMain.invoke("desktop:readMicrophone", untrusted)];
      electron.ipcMain.send("desktop:microphoneStop", untrusted);
      const kept = host.openCount;
      const ends: number[] = [];
      for (const end of [() => electron.ipcMain.send("desktop:microphoneStop", trusted), () => electron.powerMonitor.lockScreen(), () => electron.powerMonitor.suspend()]) {
        end();
        ends.push(host.openCount);
        await pressAsync();
        ends.push(host.openCount);
      }
      electron.ipcMain.send("desktop:microphoneStop", trusted);

      Assert.areEqual(0, unplaced);
      Assert.areEqual("[\"Listening\",null]", JSON.stringify(states));
      Assert.areEqual(1, kept);
      Assert.areEqual("0,1,0,1,0,1", ends.join(","));
      Assert.isTrue(electron.protocol.schemes.some(t => t.scheme === host.scheme.scheme));
    });
  }

  @TestMethod
  public async endsWithNoSoundYetWhenTheReceiverOrTheRuntimesConnectionGoes(): Promise<void> {
    await MainProcessMicrophoneTests.runAsync("darwin", true, async (electron, host, pressAsync, launcher) => {
      electron.ipcMain.send("desktop:microphonePlace", MainProcessStartFixture.trustedEvent("darwin"), MicrophoneFixture.PLACE);
      const counts: number[] = [];

      await pressAsync();
      counts.push(host.openCount);
      launcher.listener?.onEvent(new Event(ShellEvents.microphoneReceiverLost, { attempt: 1 }));
      counts.push(host.openCount);
      await pressAsync();
      counts.push(host.openCount);
      launcher.connections[0]?.close();
      launcher.listener?.onDisconnected(null);
      counts.push(host.openCount);

      Assert.areEqual("1,0,1,0", counts.join(","));
      Assert.isFalse(MainProcessStartFixture.firstWindow(electron).webContents.sent.some(t => t[1] === ShellEvents.microphoneReceiverLost.text));
    });
  }

  @TestMethod
  public async startsNothingBeforeThePersonsYes(): Promise<void> {
    await MainProcessMicrophoneTests.runAsync("win32", false, async (electron, host, pressAsync) => {
      electron.ipcMain.send("desktop:microphonePlace", MainProcessStartFixture.trustedEvent("win32"), MicrophoneFixture.PLACE);
      await pressAsync();

      Assert.areEqual(0, host.listeners.length);
      Assert.areEqual("Off", electron.ipcMain.invoke("desktop:readMicrophone", MainProcessStartFixture.trustedEvent("win32")));
    });
  }

  @TestMethod
  public async writesToItsLogThatTheKeptYesCouldNotBeRead(): Promise<void> {
    const process = new FakeMainProcessEnvironment("darwin");
    const electron = new FakeElectron();
    electron.microphone = new FakeMicrophoneHost();
    const files = new FakeDeviceFiles();
    files.microphone.readFailure = new Error("The disk is gone.");

    await MainProcessStartFixture.startReadyAsync("darwin", undefined, electron, undefined, process, files);

    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Whether the microphone may be used could not be read, so it stays off: ").length);
  }

  @TestMethod
  public async startsNothingOnceTheAppQuits(): Promise<void> {
    await MainProcessMicrophoneTests.runAsync("darwin", true, async (electron, host, pressAsync) => {
      electron.ipcMain.send("desktop:microphonePlace", MainProcessStartFixture.trustedEvent("darwin"), MicrophoneFixture.PLACE);
      electron.app.quit();
      await pressAsync();
      const opened = host.listeners.length;
      await MainProcessStartFixture.answerSaveAsync(electron, "darwin", MainProcessStartFixture.firstWindow(electron), 1);
      await Condition.waitAsync(() => electron.app.calls.includes("quit"));

      Assert.areEqual(0, opened);
    });
  }

  @TestMethod
  public async hasNoneOnLinuxNorInAnAppThatNamesNoModuleForIt(): Promise<void> {
    await MainProcessMicrophoneTests.runAsync("linux", true, async (electron, host, pressAsync) => {
      electron.ipcMain.send("desktop:microphonePlace", MainProcessStartFixture.trustedEvent("linux"), MicrophoneFixture.PLACE);
      await pressAsync();

      Assert.areEqual(0, host.listeners.length);
      Assert.isNull(electron.ipcMain.invoke("desktop:readMicrophone", MainProcessStartFixture.trustedEvent("linux")));
    });
    const without = await MainProcessStartFixture.startReadyAsync("darwin");

    Assert.isNull(without.ipcMain.invoke("desktop:readMicrophone", MainProcessStartFixture.trustedEvent("darwin")));
    Assert.isFalse(without.protocol.schemes.some(t => t.scheme === "desktop-microphone"));
  }

  private static async runAsync(platform: string, isGiven: boolean, action: (electron: FakeElectron, host: FakeMicrophoneHost, pressAsync: () => Promise<void>, launcher: FakeRuntimeLauncher) => Promise<void>): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set(ShellMethods.microphone.text, Response.success("r", true));
    const electron = new FakeElectron();
    const host = new FakeMicrophoneHost();
    electron.microphone = host;
    const files = new FakeDeviceFiles();
    files.microphone.kept = isGiven ? { receiver: host.receiver, owner: host.owner } : null;
    const clock = performance.now.bind(performance);
    let ahead = 0;
    const now = mock.method(performance, "now", () => clock() + ahead);
    try {
      const launcher = new FakeRuntimeLauncher(connection);
      await MainProcessStartFixture.startReadyAsync(platform, launcher, electron, undefined, undefined, files);
      const window = MainProcessStartFixture.firstWindow(electron);
      await MainProcessStartFixture.showAsync(electron, platform, window);
      window.gainFocus();
      await action(electron, host, async () => {
        ahead += 1000;
        window.webContents.pressMouse("mouseDown", "left", 110, 210);
        window.webContents.pressMouse("mouseUp", "left", 110, 210);
        await setImmediate();
      }, launcher);
    }
    finally {
      now.mock.restore();
    }
  }
}
