/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { BrowserLinks } from "../../src/services/browser-links.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";

@TestClass
export class TerminalRelaunchTests {
  @TestMethod
  @TestData("linux", true, false)
  @TestData("linux", false, true)
  @TestData("linux", true, true)
  @TestData("win32", true, false)
  @TestData("win32", false, true)
  @TestData("win32", true, true)
  public async relaunchesWithOnlyTheFilesAndQueuesEachWebLinkOnce(platform: string, files: boolean, web: boolean): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const paths = files ? [join(profile.path, "My trip.html"), join(profile.path, "Home.xhtml")] : [];
    const sites = web ? ["https://example.test/trip"] : [];
    const options = ["/electron/electron", `--user-data-dir=${profile.path}`];
    const process = new FakeMainProcessEnvironment(platform, [...options, "--open-web-link", "--", ...paths, ...sites]);
    process.isTerminal = true;
    const electron = new FakeElectron(true, true);
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: () => undefined };

    await MainProcessStartFixture.startAsync(electron, process);
    await electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

    const starts = platform === "win32" ? process.startedApart : process.relaunched;
    const payload = files ? ["--open-web-link", "--", ...paths.map(t => pathToFileURL(t).href)] : [];
    Assert.areEqual(1, starts.length);
    Assert.areEqual(JSON.stringify([...options, ...payload]), JSON.stringify(starts[0]?.command));
    const pending = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.areEqual(sites.join(), pending.take().map(t => t.address).join());
    Assert.areEqual(0, pending.take().length);
  }

  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  public async startsItselfApartFromTheTerminalItWasStartedInAndExitsBeforeItsWindowOrRuntime(platform: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment(platform, ["/electron/electron", "--lang=en-US", "notes"], { HOME: "/home/person" });
    process.isTerminal = true;
    const launcher = new FakeRuntimeLauncher();

    await MainProcessStartFixture.startAsync(electron, process, launcher);
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));
    await electron.app.becomeReadyAsync();
    await setImmediate();

    Assert.areEqual(JSON.stringify(["releaseSingleInstanceLock", "exit 0"]), JSON.stringify(TerminalRelaunchTests.callsAfterTheSandbox(electron)));
    Assert.areEqual(
      JSON.stringify([{ command: ["/electron/electron", "--lang=en-US", "notes"], environment: { HOME: "/home/person" }, workingDirectory: process.workingDirectory }]),
      JSON.stringify(process.relaunched));
    Assert.areEqual(0, electron.windows.length);
    Assert.areEqual(0, electron.app.count("window-all-closed"));
    Assert.areEqual(0, launcher.calls.length);
  }

  @TestMethod
  public async startsItselfApartFromTheConsoleOnWindowsOnceReadyThroughTheStarterWithoutAttachingIt(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("win32", ["/electron/electron", "notes"], { PATH: "C:\\Windows" });
    process.isTerminal = true;
    const launcher = new FakeRuntimeLauncher();

    await MainProcessStartFixture.startAsync(electron, process, launcher);
    await setImmediate();
    const beforeReady = process.startedApart.length;
    await electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

    Assert.areEqual(0, beforeReady);
    Assert.areEqual(JSON.stringify(["releaseSingleInstanceLock", "exit 0"]), JSON.stringify(TerminalRelaunchTests.callsAfterTheSandbox(electron)));
    Assert.areEqual(
      JSON.stringify([{ command: ["/electron/electron", "notes"], environment: { PATH: "C:\\Windows", ELECTRON_NO_ATTACH_CONSOLE: "1" } }]),
      JSON.stringify(process.startedApart));
    Assert.areEqual(0, process.relaunched.length);
    Assert.areEqual(0, electron.windows.length);
    Assert.areEqual(0, launcher.calls.length);
  }

  @TestMethod
  @TestData("win32", String.empty)
  @TestData("linux", "1")
  public async forgetsTheConsoleVariableItsStartGaveItOnlyOnWindows(platform: string, kept: string): Promise<void> {
    const process = new FakeMainProcessEnvironment(platform, ["/electron/electron"], { ELECTRON_NO_ATTACH_CONSOLE: "1" });

    const settings = await MainProcessStartFixture.startAsync(new FakeElectron(true, true), process);

    Assert.areEqual(kept, process.env["ELECTRON_NO_ATTACH_CONSOLE"] ?? String.empty);
    Assert.areEqual(kept, settings[0]?.environment["ELECTRON_NO_ATTACH_CONSOLE"] ?? String.empty);
  }

  @TestMethod
  @TestData("/home/person/work")
  @TestData(null)
  public async startsItsAppImageAgainFromTheImageInTheFolderItWasStartedIn(startFolder: string | null): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("linux", ["/electron/electron", "--no-sandbox", "./notes"], {
      APPIMAGE: "/home/person/Applications/Noldova Desktop Sample.AppImage",
      APPDIR: "/electron",
      ...Object.isNull(startFolder) ? {} : { OWD: startFolder }
    });
    process.isTerminal = true;

    await MainProcessStartFixture.startAsync(electron, process);
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

    Assert.areEqual(
      JSON.stringify([{ command: ["/home/person/Applications/Noldova Desktop Sample.AppImage", "--no-sandbox", "./notes"], environment: {}, workingDirectory: startFolder ?? process.workingDirectory }]),
      JSON.stringify(process.relaunched));
  }

  @TestMethod
  @TestData("linux", false, true, "--lang=en-US", String.empty)
  @TestData("linux", true, false, "--lang=en-US", String.empty)
  @TestData("win32", false, true, "--lang=en-US", String.empty)
  @TestData("win32", true, true, "--enable-logging", String.empty)
  @TestData("darwin", true, true, "--enable-logging", String.empty)
  @TestData("darwin", true, true, "--enable-logging=stderr", String.empty)
  @TestData("darwin", true, true, "--remote-debugging-port=9222", String.empty)
  @TestData("darwin", true, true, "--remote-debugging-pipe", String.empty)
  @TestData("darwin", true, true, "--lang=en-US", "1")
  public async staysWhereItStartedUnlessItIsAPackagedBuildInATerminalThatNothingWritesTo(platform: string, isPackaged: boolean, isTerminal: boolean, argument: string, logging: string): Promise<void> {
    const electron = new FakeElectron(true, isPackaged);
    const process = new FakeMainProcessEnvironment(platform, ["/electron/electron", argument], { ELECTRON_ENABLE_LOGGING: logging });
    process.isTerminal = isTerminal;

    await MainProcessStartFixture.startAsync(electron, process);
    await setImmediate();

    Assert.areEqual(0, process.relaunched.length);
    Assert.areEqual(JSON.stringify([]), JSON.stringify(TerminalRelaunchTests.callsAfterTheSandbox(electron)));
    Assert.areEqual(1, electron.app.count("window-all-closed"));
  }

  @TestMethod
  public async handsOverToTheRunningMainProcessFromATerminalWithoutStartingItselfAgain(): Promise<void> {
    const electron = new FakeElectron(false, true);
    const process = new FakeMainProcessEnvironment("linux", ["/electron/electron"]);
    process.isTerminal = true;

    await MainProcessStartFixture.startAsync(electron, process);
    await setImmediate();

    Assert.areEqual(0, process.relaunched.length);
    Assert.areEqual("requestSingleInstanceLock,exit 0", electron.app.calls.filter(t => !t.startsWith("setPath")).slice(-2).join(","));
  }

  @TestMethod
  @TestData(true, "releaseSingleInstanceLock,requestSingleInstanceLock", 1)
  @TestData(false, "releaseSingleInstanceLock,requestSingleInstanceLock,exit 0", 0)
  public async runsInTheTerminalWhenItCannotStartItselfApartFromIt(regainsLock: boolean, calls: string, listeners: number): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("darwin", ["/electron/electron"]);
    process.isTerminal = true;
    process.relaunchFailure = new Error("spawn EACCES");
    const app = electron.app;
    const release = app.releaseSingleInstanceLock.bind(app);
    app.releaseSingleInstanceLock = (): void => {
      release();
      app.hasLock = regainsLock;
    };

    await MainProcessStartFixture.startAsync(electron, process);
    await Condition.waitAsync(() => process.errors.includes("could not start itself"));
    await setImmediate();

    Assert.isTrue(process.errors.includes("Noldova Desktop Sample could not start itself apart from the terminal, so it runs in the terminal and quits when the terminal closes: Error: spawn EACCES"));
    Assert.areEqual(calls, TerminalRelaunchTests.callsAfterTheSandbox(electron).join(","));
    Assert.areEqual(listeners, electron.app.count("window-all-closed"));
  }

  @TestMethod
  public async tellsTheRunningMainProcessItsAppImagesStartFolderWhenItRunsInTheTerminalAfterAFailedStart(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("linux", ["/electron/electron", "--no-sandbox"], {
      APPIMAGE: "/home/person/Applications/Noldova Desktop Sample.AppImage",
      APPDIR: "/electron",
      OWD: "/home/person/work"
    });
    process.isTerminal = true;
    process.relaunchFailure = new Error("spawn EACCES");
    const app = electron.app;
    const release = app.releaseSingleInstanceLock.bind(app);
    app.releaseSingleInstanceLock = (): void => {
      release();
      app.hasLock = false;
    };

    await MainProcessStartFixture.startAsync(electron, process);
    await Condition.waitAsync(() => app.calls.includes("exit 0"));

    Assert.areEqual("releaseSingleInstanceLock,requestSingleInstanceLock,exit 0", TerminalRelaunchTests.callsAfterTheSandbox(electron).join(","));
    Assert.areEqual(JSON.stringify([{ startFolder: "/home/person/work" }, { startFolder: "/home/person/work" }]), JSON.stringify(app.lockData));
  }

  @TestMethod
  public async runsInTheConsoleOnWindowsWhenTheStarterCannotStartItsCopy(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("win32", ["/electron/electron"]);
    process.isTerminal = true;
    process.relaunchFailure = new Error("LaunchException: The runtime starter ended before it started the runtime.");

    await MainProcessStartFixture.startAsync(electron, process);
    await electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => process.errors.includes("could not start itself"));

    Assert.isTrue(process.errors.includes("runs in the terminal and quits when the terminal closes: Error: LaunchException: The runtime starter ended"));
    Assert.areEqual("releaseSingleInstanceLock,requestSingleInstanceLock", TerminalRelaunchTests.callsAfterTheSandbox(electron).slice(0, 2).join(","));
    Assert.areEqual(1, process.startedApart.length);
  }

  private static callsAfterTheSandbox(electron: FakeElectron): string[] {
    return electron.app.calls.slice(electron.app.calls.indexOf("enableSandbox") + 1)
      .filter(t => !t.startsWith("setAppUserModelId ") && !t.startsWith("setDesktopName ") && !t.startsWith("setPath "));
  }
}
