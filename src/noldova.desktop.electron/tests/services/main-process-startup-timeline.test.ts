/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { PreloadArgumentFixture } from "../fixtures/preload-argument.fixture.js";

@TestClass
export class MainProcessStartupTimelineTests {
  @TestMethod
  public async writesItsStartupPhasesAtDebugLevelPassesTheLevelOnlyToItsRuntimeAndTellsItsWindowToTimeItsOwn(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux", [], { HOME: "/home/person", NOLDOVA_DESKTOP_LOG_LEVEL: "debug" });

    const settings = await MainProcessStartFixture.startAsync(electron, process);
    await MainProcessStartFixture.openAsync(electron);
    await Condition.waitAsync(() => MainProcessStartupTimelineTests.phases(process).includes("windows opened"));

    const phases = MainProcessStartupTimelineTests.phases(process);
    Assert.areEqual(JSON.stringify(["log opened", "single-instance lock held", "install folder checked", "services created"]), JSON.stringify(phases.slice(0, 4)));
    for (const phase of ["update barrier passed", "runtime start begun", "Electron ready", "windows opened"])
      Assert.isTrue(phases.includes(phase), phase);
    Assert.isTrue(phases.some(t => t.startsWith("runtime startup ")), phases.join("|"));
    Assert.isFalse(Object.hasOwn(process.env, "NOLDOVA_DESKTOP_LOG_LEVEL"));
    Assert.areEqual("debug", settings[0]?.environment["NOLDOVA_DESKTOP_LOG_LEVEL"]);
    Assert.areEqual("true", JSON.stringify(PreloadArgumentFixture.read(MainProcessStartFixture.firstWindow(electron).options.webPreferences?.additionalArguments).readValue("isTimingStartup")));
  }

  @TestMethod
  public async writesTheStartupPhasesFromBeforeItsLogOpenedToItsLogFile(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-startup-timeline-");
    try {
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`], { NOLDOVA_DESKTOP_LOG_LEVEL: "debug" });
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);
      const file = join(data, "logs", "main.log");
      await Condition.waitAsync(() => existsSync(file) && readFileSync(file, "utf8").includes(" reached windows opened "));

      const logged = readFileSync(file, "utf8");
      for (const phase of ["log opened", "single-instance lock held", "install folder checked", "services created"])
        Assert.isTrue(logged.includes(`Debug: startup reached ${phase} at `), phase);
      electron.dialog.answers.splice(0, electron.dialog.answers.length, 2);
      for (const listener of process.exceptionListeners)
        listener(new Error("The test is over."));
      await Condition.waitAsync(() => electron.app.calls.some(t => t.startsWith("exit ")));
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async writesTheWindowsStartupPhasesFromItsOwnWindowsUpToALimit(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux", [], { NOLDOVA_DESKTOP_LOG_LEVEL: "debug" });
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), undefined, process);
    const event = MainProcessStartFixture.trustedEvent("linux");

    electron.ipcMain.send("desktop:startupPhase", event, "parts\nactivated", 412.5);
    electron.ipcMain.send("desktop:startupPhase", { ...event, senderFrame: null }, "untrusted", 1);
    electron.ipcMain.send("desktop:startupPhase", event, 7, 1);
    electron.ipcMain.send("desktop:startupPhase", event, "not a time", "1");
    electron.ipcMain.send("desktop:startupPhase", event, "not finite", Number.POSITIVE_INFINITY);
    electron.ipcMain.send("desktop:startupPhase", event, `${"part ".repeat(20)}left out`, 2);
    for (let index = 0; index < 200; index++)
      electron.ipcMain.send("desktop:startupPhase", event, "repeated", 3);
    await setImmediate();

    const lines = MainProcessStartupTimelineTests.windowLines(process);
    Assert.areEqual(200, lines.length);
    Assert.areEqual("Debug: the window reached parts activated at 412.5 ms of its own.", lines[0]);
    Assert.areEqual(`Debug: the window reached ${"part ".repeat(20).trimEnd()} at 2.0 ms of its own.`, lines[1]);
    Assert.areEqual(198, lines.filter(t => t.includes(" repeated ")).length);
  }

  @TestMethod
  public async writesNoPhasesPassesNoLevelAndTellsItsWindowNotToTimeWithoutTheDebugLevel(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux", [], { NOLDOVA_DESKTOP_LOG_LEVEL: "info" });

    const settings = await MainProcessStartFixture.startAsync(electron, process);
    await MainProcessStartFixture.openAsync(electron);
    electron.ipcMain.send("desktop:startupPhase", MainProcessStartFixture.trustedEvent("linux"), "parts activated", 412.5);
    await setImmediate();

    Assert.isFalse(process.errors.includes("Debug:"));
    Assert.isFalse(Object.hasOwn(process.env, "NOLDOVA_DESKTOP_LOG_LEVEL"));
    Assert.isFalse(Object.hasOwn(settings[0]?.environment ?? {}, "NOLDOVA_DESKTOP_LOG_LEVEL"));
    Assert.areEqual("false", JSON.stringify(PreloadArgumentFixture.read(MainProcessStartFixture.firstWindow(electron).options.webPreferences?.additionalArguments).readValue("isTimingStartup")));
  }

  @TestMethod
  public async keepsTheDebugLevelWhenItStartsItselfApartFromTheTerminal(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("linux", ["/electron/electron", "notes"], { HOME: "/home/person", NOLDOVA_DESKTOP_LOG_LEVEL: "debug" });
    process.isTerminal = true;

    await MainProcessStartFixture.startAsync(electron, process);
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

    Assert.areEqual(JSON.stringify([{ HOME: "/home/person", NOLDOVA_DESKTOP_LOG_LEVEL: "debug" }]), JSON.stringify(process.relaunched.map(t => t.environment)));
    Assert.isFalse(Object.hasOwn(process.env, "NOLDOVA_DESKTOP_LOG_LEVEL"));
  }

  private static phases(process: FakeMainProcessEnvironment): string[] {
    return process.errors.split("\n").flatMap(t => /Debug: startup reached (?<phase>[^,]+?) at /u.exec(t)?.groups?.["phase"] ?? []);
  }

  private static windowLines(process: FakeMainProcessEnvironment): string[] {
    return process.errors.split("\n").flatMap(t => /Debug: the window .*$/u.exec(t)?.[0] ?? []);
  }
}
