/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { BuildIdentity, Event, Failure, FailureCode, PreShellData, Response, RuntimeHandover, ShellEvents, UpdateProcess, UpdateSaved } from "@noldova/desktop.protocol";
import { CallUnansweredException, ConnectionClosedException, DataDirectory, DataDirectoryLocator, DeviceFolder, FolderCreation, Installation, KeyFolderNotPrivateException, PreShellDataFoundException, ProcessPresence, ProductInfo, RuntimeBuild, RuntimeEntry, RuntimeHandoverException, UpdateBarrier, UpdateBarrierState, UpdateBarrierStatus, UpdateInProgressException } from "@noldova/desktop.runtime";
import { type IIpcEvent, UnusableFolderException } from "@noldova/desktop.electron";

import { CodedError } from "../fixtures/coded-error.fixture.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { ExistingFiles } from "../fixtures/existing-files.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FailingLoadElectron } from "../fixtures/failing-load-electron.fixture.js";
import { FailingLoadWindow } from "../fixtures/failing-load-window.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeDeviceChooserContents } from "../fixtures/fake-device-chooser-contents.fixture.js";
import { HeldCloseFixture } from "../fixtures/held-close.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeDockHost } from "../fixtures/fake-dock-host.fixture.js";
import { HiddenDockFixture } from "../fixtures/hidden-dock.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakePathCommand } from "../fixtures/fake-path-command.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FolderWatchFixture } from "../fixtures/folder-watch.fixture.js";
import { TrayFixture } from "../fixtures/tray.fixture.js";

@TestClass
export class MainProcessTests {
  private static readonly GRAPHICS_LOST: string = "Chromium's GPU process can't start any more";
  private static readonly IF_IDLE: object = { policy: "IfIdle", keepsWhileShared: true, quitsAll: true };
  private static readonly WINDOWS: string = "desktop.appWindowsChanged";
  private static readonly QUIT_ANSWER: number = 2;
  private static readonly CACHE_SWITCHES: readonly string[] = ["appendSwitch enable-features SplitCacheByNetworkIsolationKey", "appendSwitch disk-cache-size 100000000"];
  private static readonly CALL_NAME_RULES: string = "MAP ????????-????-4???-????-????????????.local ~NOTFOUND,MAP ????????-????-4???-????-????????????.local. ~NOTFOUND";
  private static readonly LOOK: string = "org.freedesktop.portal.Settings.Read";
  private static readonly PORTAL: string = "org.freedesktop.portal.Desktop";
  private static readonly SHORTCUTS: string = "desktop.appShortcutsChanged";
  private static readonly MAC_KEYS: readonly JsonObject[] = ["Mod+Q", "Mod+H", "Mod+Alt+H", "Mod+M", "Mod+Shift+W"].map(t => ({ key: t, command: null, isGlobal: false }));

  @TestMethod
  public async namesItselfAndKeepsOneInstanceInTheSandbox(): Promise<void> {
    const electron = new FakeElectron();

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("win32"));

    Assert.areEqual(
      JSON.stringify(["setName Noldova Desktop Sample", ...MainProcessTests.CACHE_SWITCHES, "appendSwitch top-chrome-touch-ui disabled", "appendSwitch disable-features NetworkErrorLogging,WebRtcHideLocalIpsWithMdns,HttpCacheNoVarySearch,FedCm", `appendSwitch host-resolver-rules ${MainProcessTests.CALL_NAME_RULES}`, "appendSwitch disable-blink-features WebBluetooth,SharedWorker,FileSystemAccessLocal", "requestSingleInstanceLock", "enableSandbox", `setAppUserModelId ${MainProcessStartFixture.DEVELOPMENT_APP_ID}`]),
      JSON.stringify(electron.app.calls.filter(t => !t.startsWith("setPath"))));
    Assert.areEqual(0, electron.windows.length);
  }

  @TestMethod
  public async givesItsRuntimeLauncherTheMainProcessLog(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const launcher = new FakeRuntimeLauncher();

    await MainProcessStartFixture.startAsync(new FakeElectron(), process, launcher);
    launcher.logs[0]?.("The runtime's launch was retried.");

    Assert.areEqual(1, launcher.logs.length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime's launch was retried.").length);
  }

  @TestMethod
  @TestData("never answered", 0)
  @TestData("refused", 1)
  public async opensItsWindowWithoutWaitingForTheEnginesParts(way: string, failures: number): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux");
    let asked = 0;
    electron.engineVersion = "44.9.1";
    electron.components = {
      whenReady: () => {
        asked += 1;
        return way === "refused" ? Promise.reject(new Error("Update check error")) : Promise.withResolvers<void>().promise;
      }
    };

    await MainProcessStartFixture.startAsync(electron, process);
    await electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => electron.windows.length === 1);

    Assert.areEqual(1, asked);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The app runs on Electron 44.9.1.").length);
    Assert.areEqual(failures, MainProcessStartFixture.readErrors(process, "The engine could not get the parts it loads at the start").length);
  }

  @TestMethod
  @TestData("before its log opens")
  @TestData("after its log opened")
  public async writesTheEnginesVersionAndWhyItsPartsAreMissingIntoItsLogOnce(when: string): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const file = join(data, "logs", "main.log");
      const connecting = Promise.withResolvers<FakeRuntimeConnection>();
      const late = Promise.withResolvers<void>();
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      const electron = new FakeElectron();
      const isEarly = when === "before its log opens";
      electron.engineVersion = "44.9.1";
      electron.components = { whenReady: () => isEarly ? Promise.reject(new Error("Update check error")) : late.promise };

      await MainProcessStartFixture.startAsync(electron, process, new FakeRuntimeLauncher(connecting.promise));
      await electron.app.becomeReadyAsync();
      await Condition.waitAsync(() => electron.windows.length === 1);
      if (isEarly)
        await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The engine could not get").length === 1);
      const wasOpen = existsSync(file);
      connecting.resolve(new FakeRuntimeConnection());
      await Condition.waitAsync(() => existsSync(file));
      if (!isEarly)
        late.reject(new Error("Update check error"));
      await Condition.waitAsync(() => readFileSync(file, "utf8").includes("Update check error"));
      await MainProcessTests.exitAsync(electron, process);

      Assert.isFalse(wasOpen);
      const text = readFileSync(file, "utf8");
      Assert.areEqual("2,2", ["The engine could not get the parts it loads at the start", "The app runs on Electron 44.9.1."].map(t => text.split(t).length).join());
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async makesEveryCallElectronAllowsOnlyBeforeReadyBeforeItsFirstAwait(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("linux");
    process.partitioned = true;

    const started = MainProcessStartFixture.startAsync(electron, process);
    electron.app.isReady = true;
    await started;

    const beforeReady = ["setPath userData", "appendSwitch enable-features", "appendSwitch disable-features", "appendSwitch host-resolver-rules", "appendSwitch disable-blink-features", "requestSingleInstanceLock", "enableSandbox"];
    Assert.areEqual(JSON.stringify(beforeReady),
      JSON.stringify(electron.app.calls.map(t => t.split(" ").slice(0, 2).join(" ")).filter(t => beforeReady.includes(t))));
    Assert.areEqual(2, electron.protocol.schemes.length);
  }

  @TestMethod
  public async quitsWhenAnotherInstanceRuns(): Promise<void> {
    const electron = new FakeElectron(false);
    const process = new FakeMainProcessEnvironment("win32");

    await MainProcessStartFixture.startAsync(electron, process);
    await electron.app.becomeReadyAsync();

    Assert.areEqual(
      JSON.stringify(["setName Noldova Desktop Sample", ...MainProcessTests.CACHE_SWITCHES, "appendSwitch top-chrome-touch-ui disabled", "appendSwitch disable-features NetworkErrorLogging,WebRtcHideLocalIpsWithMdns,HttpCacheNoVarySearch,FedCm", `appendSwitch host-resolver-rules ${MainProcessTests.CALL_NAME_RULES}`, "appendSwitch disable-blink-features WebBluetooth,SharedWorker,FileSystemAccessLocal", "requestSingleInstanceLock", "exit 0"]), JSON.stringify(electron.app.calls.filter(t => !t.startsWith("setPath"))));
    Assert.areEqual(0, electron.app.count("window-all-closed"));
    Assert.areEqual(0, electron.windows.length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Another main process owns this data directory, so this one (1000) quits and asks that one to show its window.").length);
  }

  @TestMethod
  public async writesWhyItLoadedABlankWindowAgainBeforeItsLogStartedIntoTheLog(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const file = join(data, "logs", "main.log");
      const connecting = Promise.withResolvers<FakeRuntimeConnection>();
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      const electron = new FakeElectron();
      let wasStarted = true;
      mock.timers.enable({ apis: ["setTimeout"] });
      try {
        await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connecting.promise), electron, new FakeDeviceIdentity(), process);
        const { webContents } = MainProcessStartFixture.firstWindow(electron);
        webContents.script = () => Promise.resolve(true);
        await electron.windowSession.protocol.serveAsync("desktop-window://app/missing.js");
        mock.timers.tick(10_000);
        await Condition.waitAsync(() => webContents.calls.includes("reload"));
        wasStarted = existsSync(file);
      }
      finally {
        mock.timers.reset();
      }

      connecting.resolve(new FakeRuntimeConnection());
      const expected = ["A window page file was not served, ", "The window was shown before it was painted, 10 s ", "so the window loads it again, "];
      await Condition.waitAsync(() => existsSync(file) && expected.every(t => readFileSync(file, "utf8").includes(t)));

      Assert.isFalse(wasStarted);
      await MainProcessTests.exitAsync(electron, process);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async writesTheLinesStillWaitingForItsLogBeforeItQuits(): Promise<void> {
    await MainProcessTests.withDataAsync(async (data, launcher, electron) => {
      const file = join(data, "logs", "main.log");
      let atQuit = String.empty;
      electron.app.on("will-quit", () => {
        atQuit = readFileSync(file, "utf8");
      });

      launcher.logs[0]?.("The first line before quitting.");
      launcher.logs[0]?.("The last line before quitting.");
      electron.app.emit("will-quit");

      const first = atQuit.indexOf(" The first line before quitting.");
      Assert.isTrue(first >= 0 && atQuit.indexOf(" The last line before quitting.") > first, atQuit);
    });
  }

  @TestMethod
  public async writesTheLinesStillWaitingForItsLogBeforeItQuitsAfterAFailure(): Promise<void> {
    await MainProcessTests.withDataAsync(async (data, launcher, electron, process) => {
      const file = join(data, "logs", "main.log");
      let atExit = String.empty;
      electron.app.exiting = () => {
        atExit = readFileSync(file, "utf8");
      };
      electron.dialog.answers.push(2);

      launcher.logs[0]?.("The line before the failure.");
      for (const listener of process.exceptionListeners)
        listener(new Error("The main process broke."));
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      const before = atExit.indexOf(" The line before the failure.");
      Assert.isTrue(before >= 0 && atExit.indexOf(" chose Quit.") > before, atExit);
    });
  }

  @TestMethod
  public async recordsItsQuitAtTheEndOfTheLogOfTheMainProcessThatOwnsTheDataDirectory(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const owned = join(data, "owned");
      const unused = join(data, "unused");
      await mkdir(join(owned, "logs"), { recursive: true });
      await mkdir(unused);
      await writeFile(join(owned, "logs", "main.log"), "2026-10-21T08:00:00.000Z The owner's line.\n");

      await MainProcessStartFixture.startAsync(new FakeElectron(false), new FakeMainProcessEnvironment("linux", [`--data-dir=${owned}`]));
      await MainProcessStartFixture.startAsync(new FakeElectron(false), new FakeMainProcessEnvironment("linux", [`--data-dir=${unused}`]));

      const lines = (await readFile(join(owned, "logs", "main.log"), "utf8")).trimEnd().split("\n");
      Assert.areEqual(2, lines.length);
      Assert.areEqual("2026-10-21T08:00:00.000Z The owner's line.", lines[0]);
      Assert.isTrue(/^\d{4}-\d\d-\d\dT[\d:.]+Z Another main process owns this data directory, so this one \(1000\) quits and asks that one to show its window\.$/.test(lines[1] ?? String.empty), lines[1]);
      Assert.areEqual(JSON.stringify(["main.log"]), JSON.stringify(await readdir(join(owned, "logs"))));
      Assert.isFalse(existsSync(join(unused, "logs")));
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async opensItsWindowNoLargerThanNineTenthsOfASmallPrimaryDisplay(): Promise<void> {
    const electron = new FakeElectron();
    electron.screen.primaryWorkArea = { x: 0, y: 25, width: 1024, height: 743 };

    await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(), electron);
    const window = MainProcessStartFixture.firstWindow(electron);

    Assert.areEqual("921,668", [window.options.width, window.options.height].join(","));
  }

  @TestMethod
  public async deniesEveryPermission(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");

    Assert.isTrue(electron.defaultSession.request("media") === false);
    Assert.isTrue(electron.defaultSession.check() === false);
  }

  @TestMethod
  public async closesOnlyAfterThePageSaysItSaved(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);

    window.close();
    window.close();
    await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 1);
    await setImmediate();
    const [request] = MainProcessStartFixture.closeRequests(window);
    const kinds = window.webContents.sent.filter(t => t[0] === "desktop:closeRequest").map(t => t[2]);

    Assert.areEqual(1, MainProcessStartFixture.closeRequests(window).length);
    Assert.areEqual("Ask,Save", kinds.join(","));
    Assert.isFalse(window.isGone);
    Assert.isFalse(electron.ipcMain.invoke("desktop:setUnsavedText", { ...MainProcessStartFixture.trustedEvent("linux"), senderFrame: null }, true) === true);
    Assert.isTrue(electron.ipcMain.invoke("desktop:setUnsavedText", MainProcessStartFixture.trustedEvent("linux"), true) === true);
    Assert.isFalse(electron.ipcMain.invoke("desktop:closeHold", { ...MainProcessStartFixture.trustedEvent("linux"), senderFrame: null }, request) === true);
    Assert.isTrue(electron.ipcMain.invoke("desktop:closeHold", MainProcessStartFixture.trustedEvent("linux"), request) === true);
    Assert.isTrue(electron.ipcMain.invoke("desktop:setUnsavedText", MainProcessStartFixture.trustedEvent("linux"), false) === true);
    Assert.isTrue(electron.ipcMain.invoke("desktop:closeAnswer", MainProcessStartFixture.trustedEvent("linux"), request, true) === true);
    await Condition.waitAsync(() => window.isGone);
  }

  @TestMethod
  public async quitsWithoutWaitingForAPageThatIsStillLoadingRightAfterTheStart(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.app.quit();
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));

    Assert.isFalse(window.webContents.sent.some(t => t[0] === "desktop:closeRequest"));
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(connection)));
  }

  @TestMethod
  public async staysOpenWhenThePageKeepsUnsavedWork(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);

    window.close();
    await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 1);
    electron.ipcMain.invoke("desktop:closeAnswer", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.closeRequests(window)[0], false);
    await setImmediate();
    window.close();
    await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 2);

    Assert.isFalse(window.isGone);
    Assert.areEqual(2, MainProcessStartFixture.closeRequests(window).length);
    window.destroy();
  }

  @TestMethod
  public async savesItsWindowThenAsksBeforeQuittingWithWorkInProgressAndQuitsOnceItHasFinished(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    MainProcessTests.answerStops(connection, [MainProcessTests.busy()]);
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    MainProcessTests.paint(electron, "linux", window);

    window.close();
    const stopsBeforeSaving = MainProcessTests.stops(connection).length;
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => MainProcessTests.quitQuestions(window).length === 1);
    const untrusted = electron.ipcMain.invoke("desktop:quitAnswer", { ...event, senderFrame: null }, "Wait");
    const waiting = electron.ipcMain.invoke("desktop:quitAnswer", event, "Wait");
    launcher.listener?.onEvent(new Event(ShellEvents.work, { descriptions: ["Indexing the project", "Saving the notes"], sequence: 2 }));
    launcher.listener?.onEvent(new Event(ShellEvents.work, { descriptions: "Saving" }));
    const requestsWhileWorking = MainProcessStartFixture.closeRequests(window).length;
    launcher.listener?.onEvent(new Event(ShellEvents.work, { descriptions: [], sequence: 3 }));
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 2);
    await Condition.waitAsync(() => window.isGone);

    Assert.areEqual("0,false,true,1", [stopsBeforeSaving, untrusted, waiting, requestsWhileWorking].join(","));
    Assert.areEqual(JSON.stringify([
      { descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false },
      { descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false },
      { descriptions: ["Indexing the project", "Saving the notes"], isWaiting: true, isUpdate: false },
      null
    ]), JSON.stringify(MainProcessTests.quitQuestions(window)));
    Assert.areEqual(2000, connection.timeouts[connection.calls.lastIndexOf("desktop.work")]);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE, MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(connection)));
    Assert.isTrue(electron.app.calls.includes("quit"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async quitsByItsOwnMessageBoxWhenThePageNeverShowsTheQuestionAboutWork(isShown: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    MainProcessTests.answerStops(connection, [MainProcessTests.busy()]);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    MainProcessTests.paint(electron, "linux", window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      window.close();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => MainProcessTests.quitQuestions(window).length === 1);
      electron.ipcMain.send("desktop:quitShown", isShown ? event : { ...event, senderFrame: null });
      mock.timers.tick(5_000);
      const boxes = electron.dialog.boxes.length;
      if (isShown)
        electron.ipcMain.invoke("desktop:quitAnswer", event, "Stop");
      else
        electron.dialog.pendingBoxes[0]?.({ response: 1, checkboxChecked: false });
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 2);
      await Condition.waitAsync(() => window.isGone);

      Assert.areEqual(isShown ? 0 : 1, boxes);
      Assert.areEqual(2, MainProcessTests.stops(connection).length);
      Assert.isTrue(electron.app.calls.includes("quit"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async quitsAsItsQuitDoesWhenTheRuntimeAsksAndForwardsNothingToItsWindows(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);

    launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));
    launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
    await setImmediate();

    Assert.areEqual(1, MainProcessStartFixture.closeRequests(window).length);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(connection)));
    Assert.isFalse(connection.calls.includes("desktop.quitAnswered"));
    Assert.isFalse(window.webContents.sent.some(t => t[1] === "desktop.quitting"));
  }

  @TestMethod
  public async tellsTheRuntimeWhetherADocumentOrUnsavedTextOrThePersonKeptItOpen(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    MainProcessTests.paint(electron, "linux", window);
    const requestsOf = (kind: string): unknown[] => window.webContents.sent.filter(t => t[0] === "desktop:closeRequest" && t[2] === kind).map(t => t[1]);
    const answersOf = (): unknown[] => connection.payloads.filter((_t, u) => connection.calls[u] === "desktop.quitAnswered");
    electron.ipcMain.invoke("desktop:setUnsavedText", event, true);
    electron.answersCloseAsks = false;

    launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
    await Condition.waitAsync(() => requestsOf("Ask").length === 1);
    electron.ipcMain.invoke("desktop:closeAnswer", event, requestsOf("Ask")[0], false);
    await Condition.waitAsync(() => answersOf().length === 1);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
      await Condition.waitAsync(() => requestsOf("Ask").length === 2);
      mock.timers.tick(5_000);
      await Condition.waitAsync(() => electron.dialog.boxes.length === 1);
      electron.dialog.pendingBoxes[0]?.({ response: 0, checkboxChecked: false });
      await Condition.waitAsync(() => answersOf().length === 2);
      electron.answersCloseAsks = true;
      launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
      await Condition.waitAsync(() => requestsOf("Save").length === 1);
      mock.timers.tick(2_000);
      electron.ipcMain.send("desktop:quitShown", event);
      mock.timers.tick(3_000);
      await setImmediate();
      electron.ipcMain.invoke("desktop:quitAnswer", event, "Cancel");
      await Condition.waitAsync(() => answersOf().length === 3);
    }
    finally {
      mock.timers.reset();
    }

    Assert.areEqual("[{\"answer\":\"KeptOpen\"},{\"answer\":\"KeptUnsavedText\"},{\"answer\":\"Stayed\"}]", JSON.stringify(answersOf()));
    Assert.areEqual(1, electron.dialog.boxes.length);
    Assert.areEqual("Noldova Desktop Sample can't quit yet true", MainProcessTests.noticesOf(window).join(","));
    Assert.isFalse(window.isGone);
    window.destroy();
  }

  @TestMethod
  @TestData("ended")
  @TestData("failed")
  @TestData("unanswered")
  public async quitsNowWithoutTheRuntimeThatDoesNotAnswerItsStopWhenThePersonChoosesTo(end: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
    const launcher = new FakeRuntimeLauncher(connection);
    launcher.onEndNow = () => end === "failed" ? Promise.reject(new Error("It is still running.")) : end === "ended" ? Promise.resolve(true) : new Promise<boolean>(() => undefined);
    const process = new FakeMainProcessEnvironment("linux", [], {}, "/home/writer");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    MainProcessTests.paint(electron, "linux", window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      mock.timers.tick(1_999);
      const early = MainProcessTests.noticesOf(window).length;
      mock.timers.tick(1);
      const isTaken = electron.ipcMain.invoke("desktop:quitAnswer", event, "QuitNow");
      await Condition.waitAsync(() => launcher.calls.includes("endNow"));
      await setImmediate();
      const isWaiting = !MainProcessTests.hasExited(electron);
      mock.timers.tick(3_000);
      await Condition.waitAsync(() => MainProcessTests.hasExited(electron));
      mock.timers.tick(2_000);

      Assert.areEqual(0, early);
      Assert.areEqual("Noldova Desktop Sample can't quit yet false", MainProcessTests.noticesOf(window).join(","));
      Assert.isTrue(isTaken === true);
      Assert.areEqual(end === "unanswered", isWaiting);
      Assert.isTrue(connection.signals[connection.calls.lastIndexOf("desktop.stop")]?.aborted === true);
      Assert.isFalse(launcher.calls.includes("endUnstopped"));
      Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The person chose to quit now, so the runtime is ended without waiting for its work.").length);
      Assert.areEqual(end === "failed" ? 1 : 0, MainProcessStartFixture.readErrors(process,
        "The runtime held the data directory after Noldova Desktop Sample asked it to stop, but could not be ended: Error: It is still running.").length);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async leavesTheRuntimeRunningWhenItAnswersItsStopOnlyAfterThePersonCancelled(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const stopping = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.stop", () => stopping.promise);
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, "linux", window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      mock.timers.tick(2_000);
      const isTaken = electron.ipcMain.invoke("desktop:quitAnswer", MainProcessStartFixture.trustedEvent("linux"), "Cancel");
      stopping.resolve(Response.failure("r", new Failure(FailureCode.Internal, "It could not stop.")));
      await setImmediate();

      Assert.isTrue(isTaken === true);
      Assert.isFalse(launcher.calls.includes("endUnstopped") || launcher.calls.includes("endNow"));
      Assert.isFalse(MainProcessTests.hasExited(electron) || window.isGone);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("before the dialog")
  @TestData("while the dialog is open")
  public async asksTheRuntimeToStopAgainOnceNoTextIsLostAnyMoreWhenItLostSome(when: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const stopping = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.stop", () => stopping.promise);
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, "linux", window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      const event = MainProcessStartFixture.trustedEvent("linux");
      if (when === "before the dialog")
        electron.ipcMain.invoke("desktop:setUnsavedText", event, true);
      mock.timers.tick(2_000);
      electron.ipcMain.invoke("desktop:setUnsavedText", event, true);
      const isTakenBack = connection.signals[connection.calls.lastIndexOf("desktop.stop")]?.aborted === true;
      const next = Promise.withResolvers<Response>();
      connection.deferred.set("desktop.stop", () => next.promise);
      stopping.resolve(Response.failure("r", new Failure(FailureCode.Cancelled, "It was taken back.")));
      await setImmediate();
      const whileLosing = MainProcessTests.stops(connection).length;
      electron.ipcMain.invoke("desktop:setUnsavedText", event, false);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 2);
      const isWaiting = !window.isGone;
      next.resolve(Response.failure("r", new Failure(FailureCode.Disconnected, "It has stopped.")));
      await Condition.waitAsync(() => window.isGone);

      Assert.isTrue(isTakenBack && isWaiting);
      Assert.areEqual(1, whileLosing);
      Assert.areEqual(2, MainProcessTests.stops(connection).length);
      Assert.isFalse(launcher.calls.includes("endUnstopped") || launcher.calls.includes("endNow"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("Cancel")
  @TestData("QuitNow")
  public async keepsTheAppAndItsRuntimeWhenThePersonCancelsWhileItWaitsForTheRuntimeToEnd(choice: string): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const ending = Promise.withResolvers<boolean>();
    const signals: (AbortSignal | undefined)[] = [];
    launcher.onEndUnstopped = signal => {
      signals.push(signal);
      return ending.promise;
    };
    const endingNow = Promise.withResolvers<boolean>();
    launcher.onEndNow = () => endingNow.promise;
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, "linux", window);
    const countAttaches = (): number => launcher.calls.filter(t => t.startsWith("attach")).length;
    const isQuitNow = choice === "QuitNow";
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => launcher.calls.includes("endUnstopped"));
      mock.timers.tick(2_000);
      const isWaiting = signals[0]?.aborted === false;
      electron.ipcMain.invoke("desktop:quitAnswer", MainProcessStartFixture.trustedEvent("linux"), choice);
      const isTold = signals[0]?.aborted === true;
      await setImmediate();
      ending.resolve(false);
      await setImmediate();
      launcher.listener?.onDisconnected(null);
      await setImmediate();
      const hasExitedEarly = MainProcessTests.hasExited(electron);
      endingNow.resolve(true);
      await Condition.waitAsync(() => isQuitNow ? MainProcessTests.hasExited(electron) : countAttaches() === 2);

      Assert.isTrue(isWaiting, "The quit waits for the runtime until the person answers.");
      Assert.isTrue(isTold, "The answer ends the wait for the runtime.");
      Assert.isFalse(hasExitedEarly, "The app doesn't exit before the runtime's end is settled.");
      Assert.areEqual(isQuitNow, MainProcessTests.hasExited(electron), "The app exits only for QuitNow.");
      Assert.areEqual(isQuitNow, launcher.connections[0]?.isClosed, "The app closes its connection only for QuitNow.");
      Assert.areEqual(isQuitNow ? 1 : 2, countAttaches(), "The app connects again only after Cancel.");
      Assert.areEqual(isQuitNow, launcher.calls.includes("endNow"), "The runtime is ended only for QuitNow.");
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async saysNothingMoreAboutAQuitOnceTheAppEndsWithoutItsGraphics(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      MainProcessTests.failGraphicsStarts(electron);
      await Condition.waitAsync(() => MainProcessTests.hasExited(electron));
      mock.timers.tick(2_000);
      mock.timers.tick(2_000);

      Assert.areEqual(0, electron.dialog.boxes.length);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("darwin", 1)
  @TestData("win32", 0)
  @TestData("linux", 0)
  public async quitsNowByItselfWhenMacOSShutsDownAndListensForThatOnNoOtherSystem(platform: string, listeners: number): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync(platform, launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, platform, window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.powerMonitor.shutDown();
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, platform, window, 1);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      mock.timers.tick(2_000);
      mock.timers.tick(5_000);
      await setImmediate();
      const endsByItself = launcher.calls.includes("endNow");
      electron.ipcMain.invoke("desktop:quitAnswer", MainProcessStartFixture.trustedEvent(platform), "QuitNow");
      await Condition.waitAsync(() => launcher.calls.includes("endNow"));
      mock.timers.tick(3_000);
      await Condition.waitAsync(() => MainProcessTests.hasExited(electron));

      Assert.areEqual(listeners, electron.powerMonitor.count);
      Assert.areEqual(platform === "darwin", endsByItself);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async exitsOnceMoreAtALimitAfterThePersonChoseToQuitNowInItsBox(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, "linux", window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      mock.timers.tick(2_000);
      mock.timers.tick(1_000);
      electron.dialog.pendingBoxes[0]?.({ response: 0, checkboxChecked: false });
      await Condition.waitAsync(() => MainProcessTests.hasExited(electron));
      mock.timers.tick(2_000);

      Assert.areEqual("Noldova Desktop Sample can't quit yet", electron.dialog.boxes.map(t => t.options.message).join(","));
      Assert.areEqual(2, electron.app.calls.filter(t => t.startsWith("exit ")).length);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  public async saysWhyAWindowThatIsNotTheLastToQuitDoesNotCloseAndClosesItWhenThePersonChooses(platform: string): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(), new FakeElectron(), undefined, undefined, undefined, undefined, null, true);
    if (platform === "linux") {
      electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent(platform), "NewWindow");
      await Condition.waitAsync(() => electron.windows.length === 2);
    }
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent(platform);
    MainProcessTests.paint(electron, platform, window);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      window.close();
      await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 1);
      electron.ipcMain.invoke("desktop:closeAnswer", event, MainProcessStartFixture.closeRequests(window)[0], false, [{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]);
      await Condition.waitAsync(() => MainProcessTests.noticesOf(window).length === 1);
      electron.ipcMain.invoke("desktop:quitAnswer", event, "Cancel");
      await setImmediate();
      const isOpen = !window.isGone;
      window.close();
      await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 2);
      mock.timers.tick(2_000);
      electron.ipcMain.invoke("desktop:quitAnswer", event, "QuitNow");
      await Condition.waitAsync(() => window.isGone);

      Assert.isTrue(isOpen);
      Assert.areEqual("Notes couldn't save true,This window can't close yet false", MainProcessTests.noticesOf(window).join(","));
      Assert.isFalse(electron.app.calls.includes("quit"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async saysThatAnUnsavedTextIsKeptOnceItIsOnTheDeviceAndGivesItBack(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    const text = { key: "plan", name: "Your note “Plan”", text: "Ship it.", hasFiles: false };
    MainProcessTests.paint(electron, "linux", window);
    electron.ipcMain.invoke("desktop:setUnsavedText", event, true);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      mock.timers.tick(2_000);
      const isKept = await electron.ipcMain.invoke("desktop:keepTexts", event, [{ module: "notes", text }], true);
      const read = await electron.ipcMain.invoke("desktop:readKeptTexts", event, "notes");
      const isForgotten = await electron.ipcMain.invoke("desktop:forgetKeptText", event, "notes", "plan");
      electron.ipcMain.invoke("desktop:quitAnswer", event, "Cancel");

      Assert.areEqual("Noldova Desktop Sample can't quit yet true,Noldova Desktop Sample can't quit yet false", MainProcessTests.noticesOf(window).join(","));
      Assert.areEqual(`true ${JSON.stringify([text])} true`, `${String(isKept)} ${JSON.stringify(read)} ${String(isForgotten)}`);
      Assert.areEqual("[]", JSON.stringify(await electron.ipcMain.invoke("desktop:readKeptTexts", event, "notes")));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async warnsAboutTextThatIsNotKeptBesideAFailedSaveWhoseTextIs(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher());
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    const text = { key: "plan", name: "Your note “Plan”", text: "Ship it.", hasFiles: false };
    MainProcessTests.paint(electron, "linux", window);
    electron.ipcMain.invoke("desktop:setUnsavedText", event, true);

    electron.app.quit();
    await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 1);
    await electron.ipcMain.invoke("desktop:keepTexts", event, [{ module: "notes", text }], false);
    electron.ipcMain.invoke("desktop:closeAnswer", event, MainProcessStartFixture.closeRequests(window)[0], false, [{ title: "Notes couldn't save", text: "The disk is full.", isKept: true }]);
    await Condition.waitAsync(() => MainProcessTests.noticesOf(window).length === 1);
    electron.ipcMain.invoke("desktop:quitAnswer", event, "Cancel");

    Assert.areEqual("Notes couldn't save true", MainProcessTests.noticesOf(window).join(","));
  }

  @TestMethod
  public async givesAWindowTheTextOfOneThatIsNotOpenAnyMore(): Promise<void> {
    const files = new FakeDeviceFiles();
    const text = { key: "plan", name: "Your note “Plan”", text: "Ship it.", hasFiles: false };
    files.keptTexts.kept = { texts: [{ module: "notes", window: "gone", text }] };
    const electron = await MainProcessStartFixture.startReadyAsync("linux", undefined, undefined, undefined, undefined, files);

    const read = await electron.ipcMain.invoke("desktop:readKeptTexts", MainProcessStartFixture.trustedEvent("linux"), "notes");

    Assert.areEqual(JSON.stringify([text]), JSON.stringify(read));
  }

  @TestMethod
  public async logsWhyTheKeptTextsCouldNotBeReadAndGivesNone(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const files = new FakeDeviceFiles();
    files.keptTexts.readFailure = new Error("The disk is gone.");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", undefined, undefined, undefined, process, files);

    const read = await electron.ipcMain.invoke("desktop:readKeptTexts", MainProcessStartFixture.trustedEvent("linux"), "notes");

    Assert.areEqual("[]", JSON.stringify(read));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The unsaved texts kept on the device could not be read: Error: The disk is gone.").length);
  }

  @TestMethod
  public async saysWhyItDoesNotQuitInABoxOfItsOwnWithoutAPaintedWindow(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
      mock.timers.tick(2_000);
      electron.dialog.pendingBoxes[0]?.({ response: 1, checkboxChecked: false });
      await setImmediate();

      Assert.areEqual("null Noldova Desktop Sample can't quit yet", electron.dialog.boxes.map(t => `${t.windowId} ${t.options.message}`).join(","));
      Assert.isFalse(electron.app.calls.includes("quit") || MainProcessTests.hasExited(electron));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async quitsWhenThePageSavesItsTextWhileTheQuestionIsOpen(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new FakeRuntimeConnection()));
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    MainProcessTests.paint(electron, "linux", window);
    electron.ipcMain.invoke("desktop:setUnsavedText", event, true);
    electron.answersCloseAsks = false;
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      electron.app.quit();
      await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:closeRequest"));
      mock.timers.tick(5_000);
      await Condition.waitAsync(() => electron.dialog.boxes.length === 1);
      electron.ipcMain.invoke("desktop:setUnsavedText", event, false);
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
      await Condition.waitAsync(() => electron.app.calls.includes("quit"));
    }
    finally {
      mock.timers.reset();
    }

    Assert.areEqual(1, electron.dialog.boxes.length);
    Assert.isTrue(electron.dialog.boxes[0]?.options.signal?.aborted === true);
  }

  @TestMethod
  public async tellsTheRuntimeOnceItStayedWhenAWindowCannotSaveOrThePersonKeepsIt(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    MainProcessTests.answerStops(connection, [MainProcessTests.busy()]);
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, "linux", window);

    launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
    await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 1);
    electron.ipcMain.invoke("desktop:closeAnswer", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.closeRequests(window)[0], false);
    await Condition.waitAsync(() => connection.calls.includes("desktop.quitAnswered"));
    launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 2);
    await Condition.waitAsync(() => MainProcessTests.quitQuestions(window).length === 1);
    launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
    electron.ipcMain.invoke("desktop:quitAnswer", MainProcessStartFixture.trustedEvent("linux"), "Cancel");
    await Condition.waitAsync(() => connection.calls.filter(t => t === "desktop.quitAnswered").length === 2);
    await setImmediate();

    Assert.areEqual("[{\"answer\":\"SaveFailed\"},{\"answer\":\"Stayed\"}]", JSON.stringify(connection.payloads.filter((_t, u) => connection.calls[u] === "desktop.quitAnswered")));
    Assert.isFalse(window.isGone);
    Assert.isFalse(electron.app.calls.includes("quit"));
    window.destroy();
  }

  @TestMethod
  public async savesAgainBeforeStoppingTheWorkWhenThePersonChoosesToAndStaysWhenTheyCancel(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    MainProcessTests.answerStops(connection, [
      MainProcessTests.busy(), MainProcessTests.busy(), Response.failure("r", new Failure(FailureCode.Internal, "The runtime is already stopping."))
    ]);
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    MainProcessTests.paint(electron, "linux", window);

    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => MainProcessTests.quitQuestions(window).length === 1);
    electron.ipcMain.invoke("desktop:quitAnswer", event, "Cancel");
    await setImmediate();
    const isOpenAfterCancelling = !window.isGone && MainProcessStartFixture.closeRequests(window).length === 1;
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 2);
    await Condition.waitAsync(() => MainProcessTests.quitQuestions(window).length === 3);
    electron.ipcMain.invoke("desktop:quitAnswer", event, "Stop");
    await Condition.waitAsync(() => MainProcessStartFixture.closeRequests(window).length === 3);
    const stopsBeforeSaving = MainProcessTests.stops(connection).length;
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 3);
    await Condition.waitAsync(() => window.isGone);

    Assert.isTrue(isOpenAfterCancelling);
    Assert.areEqual(2, stopsBeforeSaving);
    Assert.areEqual(JSON.stringify({ policy: "StopWork", keepsWhileShared: true, quitsAll: true }), JSON.stringify(MainProcessTests.stops(connection).at(-1)));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime could not be stopped as Noldova Desktop Sample quits: The runtime is already stopping.").length);
    Assert.isTrue(electron.app.calls.includes("quit"));
  }

  @TestMethod
  public async quitsWithoutAskingWhenTheRuntimeIsKeptForAnotherClientOrStopsWhileIdle(): Promise<void> {
    const kept = new FakeRuntimeConnection();
    kept.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    kept.answers.set("desktop.stop", Response.success("r", { keptFor: 1 }));
    const shared = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(kept));
    const idle = new FakeRuntimeConnection();
    const alone = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(idle));
    const first = MainProcessStartFixture.firstWindow(shared);
    await MainProcessStartFixture.showAsync(shared, "linux", first);
    const second = MainProcessStartFixture.firstWindow(alone);
    await MainProcessStartFixture.showAsync(alone, "linux", second);

    first.close();
    second.close();
    await MainProcessStartFixture.answerSaveAsync(shared, "linux", first, 1);
    await MainProcessStartFixture.answerSaveAsync(alone, "linux", second, 1);
    await Condition.waitAsync(() => first.isGone && second.isGone);

    Assert.areEqual(0, MainProcessTests.quitQuestions(first).length + MainProcessTests.quitQuestions(second).length);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(kept)));
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(idle)));
    Assert.isTrue(shared.app.calls.includes("quit") && alone.app.calls.includes("quit"));
  }

  @TestMethod
  public async keepsItsConnectionUntilTheLastChangeOfASettingIsAnsweredWhenTheRuntimeIsKeptForAnotherClient(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const saved = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.setSetting", () => saved.promise);
    connection.answers.set("desktop.stop", Response.success("r", { keptFor: 1 }));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);

    const change = MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("linux"), "desktop.setSetting", { name: "desktop.mode", value: "Dark" });
    await Condition.waitAsync(() => connection.calls.includes("desktop.setSetting"));
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => MainProcessTests.stops(connection).length === 1);
    await setImmediate();
    const isClosedBefore = connection.isClosed;
    saved.resolve(Response.success("r", null));
    const answer = await change;
    await Condition.waitAsync(() => window.isGone);

    Assert.isFalse(isClosedBefore);
    Assert.isFalse(answer.hasFailed);
    Assert.isTrue(connection.isClosed);
  }

  @TestMethod
  public async endsARuntimeThatDoesNotStopAsItQuitsUnlessItIsKeptOrGoneAndLogsOneThatCannotBeEnded(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const start = async (stop: Response, onEnd: () => Promise<boolean>): Promise<readonly [FakeElectron, FakeRuntimeLauncher]> => {
      const connection = new FakeRuntimeConnection();
      connection.answers.set("desktop.stop", stop);
      const launcher = new FakeRuntimeLauncher(connection);
      launcher.onEndUnstopped = onEnd;
      return [await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process), launcher];
    };
    const apps = [
      await start(Response.failure("r", new Failure(FailureCode.DeadlineExceeded, "The runtime did not answer.")), () => Promise.resolve(true)),
      await start(Response.success("r", null), () => Promise.reject(new Error("It is still running."))),
      await start(Response.success("r", { keptFor: 1 }), () => Promise.resolve(true)),
      await start(Response.failure("r", new Failure(FailureCode.Disconnected, "The runtime is gone.")), () => Promise.resolve(true))
    ];

    const windows = apps.map(([t]) => [t, MainProcessStartFixture.firstWindow(t)] as const);

    for (const [electron, window] of windows) {
      await MainProcessStartFixture.showAsync(electron, "linux", window);
      window.close();
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    }
    await Condition.waitAsync(() => windows.every(([, t]) => t.isGone));

    Assert.areEqual("1,1,0,0", apps.map(([, t]) => t.calls.filter(u => u === "endUnstopped").length).join(","));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime could not be stopped as Noldova Desktop Sample quits: The runtime did not answer.").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process,
      "The runtime held the data directory after Noldova Desktop Sample asked it to stop, but could not be ended: Error: It is still running.").length);
    Assert.isTrue(apps.every(([t]) => t.app.calls.includes("quit")));
  }

  @TestMethod
  public async quitsWithoutAskingWhenTheWorkCannotBeReadInTimeOrTheRuntimeLeavesWhileItAsks(): Promise<void> {
    const slow = new FakeRuntimeConnection();
    slow.deferred.set("desktop.work", () => Promise.reject(new CallUnansweredException("desktop.work")));
    slow.answers.set("desktop.stop", MainProcessTests.busy());
    const process = new FakeMainProcessEnvironment("linux");
    const unanswered = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(slow), new FakeElectron(), new FakeDeviceIdentity(), process);
    const busy = new FakeRuntimeConnection();
    busy.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    busy.answers.set("desktop.stop", MainProcessTests.busy());
    const launcher = new FakeRuntimeLauncher(busy, new Promise<FakeRuntimeConnection>(() => undefined));
    const leaving = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const first = MainProcessStartFixture.firstWindow(unanswered);
    const second = MainProcessStartFixture.firstWindow(leaving);
    MainProcessTests.paint(unanswered, "linux", first);
    MainProcessTests.paint(leaving, "linux", second);

    first.close();
    await MainProcessStartFixture.answerSaveAsync(unanswered, "linux", first, 1);
    await MainProcessStartFixture.answerSaveAsync(unanswered, "linux", first, 2);
    await Condition.waitAsync(() => first.isGone);
    second.close();
    await MainProcessStartFixture.answerSaveAsync(leaving, "linux", second, 1);
    await Condition.waitAsync(() => MainProcessTests.quitQuestions(second).length === 1);
    launcher.listener?.onDisconnected(null);
    await MainProcessStartFixture.answerSaveAsync(leaving, "linux", second, 2);
    await Condition.waitAsync(() => second.isGone);

    Assert.areEqual(0, MainProcessTests.quitQuestions(first).length);
    Assert.areEqual(2000, slow.timeouts[slow.calls.lastIndexOf("desktop.work")]);
    Assert.areEqual(
      1,
      MainProcessStartFixture.readErrors(process, "The runtime's work could not be read before quitting, so Noldova Desktop Sample quits without asking: CallUnansweredException: The runtime did not answer desktop.work in time.").length);
    Assert.areEqual("null", JSON.stringify(MainProcessTests.quitQuestions(second).at(-1)));
    Assert.areEqual(1, MainProcessTests.stops(busy).length);
  }

  @TestMethod
  public async quitsWithoutAskingWhileNoRuntimeIsConnectedOrWhenItCannotBeStoppedOrItsWorkCannotBeRead(): Promise<void> {
    const connecting = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new Promise<FakeRuntimeConnection>(() => undefined)));
    const failing = new FakeRuntimeConnection();
    failing.answers.set("desktop.stop", Response.failure("r", new Failure(FailureCode.Internal, "The runtime is stopping.")));
    const process = new FakeMainProcessEnvironment("linux");
    const refused = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(failing), new FakeElectron(), new FakeDeviceIdentity(), process);
    const unread = new FakeRuntimeConnection();
    unread.answers.set("desktop.stop", MainProcessTests.busy());
    const unreadable = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(unread));
    const going = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(going, new Promise<FakeRuntimeConnection>(() => undefined));
    going.deferred.set("desktop.stop", () => {
      launcher.listener?.onDisconnected(null);
      return Promise.resolve(MainProcessTests.busy());
    });
    const gone = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const apps = [connecting, refused, unreadable, gone];
    const windows = apps.map(t => MainProcessStartFixture.firstWindow(t));
    unread.answers.set("desktop.work", Response.failure("r", new Failure(FailureCode.Internal, "The runtime is stopping.")));

    for (const app of apps) {
      const window = MainProcessStartFixture.firstWindow(app);
      MainProcessTests.paint(app, "linux", window);
      window.close();
      await MainProcessStartFixture.answerSaveAsync(app, "linux", window, 1);
    }
    await MainProcessStartFixture.answerSaveAsync(unreadable, "linux", MainProcessStartFixture.firstWindow(unreadable), 2);
    await MainProcessStartFixture.answerSaveAsync(gone, "linux", MainProcessStartFixture.firstWindow(gone), 2);
    await Condition.waitAsync(() => windows.every(t => t.isGone));

    Assert.areEqual(0, windows.map(t => MainProcessTests.quitQuestions(t).length).reduce((t, u) => t + u, 0));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime could not be stopped as Noldova Desktop Sample quits: The runtime is stopping.").length);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE, MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(unread)));
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(going)));
    Assert.isTrue(apps.every(t => t.app.calls.includes("quit")));
  }

  @TestMethod
  public async opensAWindowWhenStartedAgainWhileInTheTray(): Promise<void> {
    const fixture = new TrayFixture("linux");
    await fixture.startAsync();
    await fixture.process.programs.answerAsync("(<true>,)\n");
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "linux", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "linux", window, 1);
    await Condition.waitAsync(() => window.isGone);

    fixture.electron.app.emit("second-instance", {}, [], String.empty);
    fixture.electron.app.emit("second-instance", {}, [], String.empty);

    Assert.areEqual(2, fixture.electron.windows.length);
    Assert.areEqual(false, fixture.electron.windows[1]?.isGone);
  }

  @TestMethod
  public async showsItsWindowAgainOnWaylandForTheTrayAndAnotherStartButNotForANotificationOfTheSystem(): Promise<void> {
    const fixture = new TrayFixture("linux");
    const { electron } = fixture;
    electron.app.switches.set("ozone-platform", "wayland");
    await fixture.startAsync();
    await fixture.process.programs.answerAsync("(<true>,)\n");
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    await MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("linux"), "desktop.notifications", {});
    fixture.send("notifications", { notifications: [TrayFixture.opening(1, "Alarm")], quietDevices: [], mutedModules: [], sequence: 1 });
    window.isMinimizedNow = true;
    const calls: string[] = [];
    const clicks = [() => electron.notifications.created[0]?.click(), () => fixture.click("Alarm"), () => fixture.click("Open Noldova Desktop Sample"), () => electron.app.emit("second-instance", {}, [], String.empty)];

    for (const click of clicks) {
      window.calls.splice(0);
      click();
      calls.push(window.calls.join(","));
    }

    Assert.areEqual("restore,focus|restore,show,focus|restore,show,focus|restore,show,focus", calls.join("|"));
    const command = { name: "clock.open", arguments: { alarm: "Alarm" } };
    const taken = [await MainProcessTests.takeCommandAsync(electron), await MainProcessTests.takeCommandAsync(electron), await MainProcessTests.takeCommandAsync(electron)];
    Assert.areEqual(JSON.stringify([command, command, null]), JSON.stringify(taken));
  }

  @TestMethod
  @TestData("open", "focus|focus", "|")
  @TestData("minimized", "restore,focus|restore,focus", "|")
  @TestData("closed", "|", "focus|focus")
  @TestData("posted by the runtime", "|", "focus|focus")
  @TestData("posted again by the runtime", "|", "focus|focus")
  public async opensAClickedNotificationInTheWindowThatPostedItAlsoBeforeItsPostIsAnsweredAndInTheOneUsedLastWithoutIt(state: string, inPoster: string, inLast: string): Promise<void> {
    const fixture = new TrayFixture("win32");
    const { electron } = fixture;
    await fixture.startAsync(undefined, null, true);
    const poster = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "win32", poster);
    electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent("win32", poster.id), "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 2);
    const last = electron.windows[1];
    Assert.isDefined(last);
    await MainProcessStartFixture.showAsync(electron, "win32", last);
    await MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("win32", last.id), "desktop.notifications", {});
    const answered = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.postNotification", () => answered.promise);
    const posting = MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("win32", poster.id), "desktop.postNotification", {});
    const windowKey = fixture.connection.windowKeys[fixture.connection.calls.lastIndexOf("desktop.postNotification")];
    Assert.isDefined(windowKey);
    const send = (sequence: number, origin: JsonObject): void =>
      fixture.send("notifications", { notifications: [{ ...TrayFixture.opening(1, "Alarm"), sequence, ...origin }], quietDevices: [], mutedModules: [], sequence });
    send(1, state === "posted by the runtime" ? {} : { windowKey });
    if (state === "posted again by the runtime")
      send(2, {});
    if (state === "closed")
      poster.destroy();
    const calls: string[][] = [[], []];
    const taken: unknown[] = [];
    const take = async (window: FakeMainProcessWindow): Promise<unknown> => await electron.ipcMain.invoke("desktop:takeCommand", MainProcessStartFixture.trustedEvent("win32", window.id));

    for (const click of [() => electron.notifications.created.at(-1)?.click(), () => fixture.click("Alarm")]) {
      poster.isMinimizedNow = state === "minimized";
      poster.calls.splice(0);
      last.calls.splice(0);
      click();
      [poster, last].forEach((t, index) => calls[index]?.push(t.calls.filter(u => u === "restore" || u === "focus").join(",")));
      const [opened, other] = inPoster === "|" ? [last, poster] : [poster, last];
      taken.push([await take(opened), await take(opened), state === "closed" ? null : await take(other)]);
    }
    answered.resolve(Response.success("r", { id: "1" }));
    await posting;

    Assert.areEqual([inPoster, inLast].join(" "), calls.map(t => t.join("|")).join(" "));
    const command = { name: "clock.open", arguments: { alarm: "Alarm" } };
    Assert.areEqual(JSON.stringify([[command, null, null], [command, null, null]]), JSON.stringify(taken));
  }

  @TestMethod
  public async runsTheCommandATrayRowHasNowWhenOnlyThatChanged(): Promise<void> {
    const fixture = new TrayFixture("win32");
    const { electron } = fixture;
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "win32", window);
    const posts = [{ name: "clock.open", arguments: { alarm: "Old" } }, { name: "clock.open", arguments: { alarm: "New" } }, undefined, { name: "clock.edit", arguments: {} }];
    const taken: unknown[] = [];

    for (const open of posts) {
      const post = { kind: "clock.alarm", title: "Alarm", severity: "Info", actions: [], ...Object.isUndefined(open) ? {} : { open } };
      fixture.send("notifications", { notifications: [{ ...TrayFixture.notification(1, "Alarm"), post }], quietDevices: [], mutedModules: [], sequence: 1 });
      fixture.click("Alarm");
      taken.push(await electron.ipcMain.invoke("desktop:takeCommand", MainProcessStartFixture.trustedEvent("win32")));
    }

    Assert.areEqual(JSON.stringify([posts[0], posts[1], null, posts[3]]), JSON.stringify(taken));
  }

  @TestMethod
  public async opensNoWindowWhenStartedAgainBeforeItsLaunchBarrierIsChecked(): Promise<void> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("linux"));
    await electron.app.becomeReadyAsync();

    electron.app.emit("second-instance", {}, [], String.empty);
    const whileChecking = electron.windows.length;
    await Condition.waitAsync(() => electron.windows.length > 0);
    electron.app.emit("second-instance", {}, [], String.empty);

    Assert.areEqual(0, whileChecking);
    Assert.areEqual(1, electron.windows.length);
  }

  @TestMethod
  public async opensNoWindowFromTheHintTheIconOrAnotherStartWhileAQuitRunsOrOnceItExits(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone && fixture.electron.notifications.created.length === 1);
    const stopping = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.stop", () => stopping.promise);

    fixture.click("Quit Noldova Desktop Sample");
    await Condition.waitAsync(() => fixture.connection.calls.includes("desktop.stop"));
    fixture.electron.notifications.created[0]?.click();
    fixture.electron.app.emit("second-instance", {}, [], String.empty);
    fixture.click("Open Noldova Desktop Sample");
    fixture.send("settingsChanged", { name: "desktop.trayIcon", device: FakeDeviceIdentity.ID, value: false, isSet: true });
    const windowsWhileQuitting = fixture.electron.windows.length;
    stopping.resolve(Response.success("r", null));
    await Condition.waitAsync(() => fixture.electron.app.calls.includes("quit"));
    fixture.electron.notifications.created[0]?.click();
    fixture.electron.app.emit("second-instance", {}, [], String.empty);

    Assert.areEqual(1, windowsWhileQuitting);
    Assert.areEqual(1, fixture.electron.windows.length);
  }

  @TestMethod
  public async stopsTheRuntimeAndExitsWithoutAskingItsPagesOnceChromiumCannotStartItsGraphicsProcessOnLinux(): Promise<void> {
    const outcomes: string[] = [];
    for (const platform of ["linux", "win32"]) {
      const connection = new FakeRuntimeConnection();
      const mainProcess = new FakeMainProcessEnvironment(platform);
      const electron = await MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(connection), undefined, undefined, mainProcess);

      MainProcessTests.failGraphicsStarts(electron);
      if (platform === "linux")
        await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      outcomes.push([platform, connection.calls.includes("desktop.stop"), electron.app.calls.includes("exit 0"),
        MainProcessStartFixture.readErrors(mainProcess, MainProcessTests.GRAPHICS_LOST).length].join(" "));
    }

    Assert.areEqual("linux true true 1,win32 false false 0", outcomes.join());
  }

  @TestMethod
  public async exitsWithoutGraphicsAlsoWhenTheRuntimeCannotBeAskedToStop(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.stop", () => Promise.reject(new Error("The answer can't be read.")));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));

    MainProcessTests.failGraphicsStarts(electron);
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

    Assert.isTrue(connection.calls.includes("desktop.stop"));
  }

  @TestMethod
  public async leavesAQuitThatAlreadyExitsAloneWhenChromiumCannotStartItsGraphicsProcess(): Promise<void> {
    const mainProcess = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", undefined, undefined, undefined, mainProcess);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    electron.app.quit();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));

    MainProcessTests.failGraphicsStarts(electron);

    Assert.areEqual(0, MainProcessStartFixture.readErrors(mainProcess, MainProcessTests.GRAPHICS_LOST).length);
  }

  @TestMethod
  public async opensNoWindowFromTheDockWhileAQuitRunsOnMacOS(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const stopping = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.stop", () => stopping.promise);
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "darwin", window, 1);
    await Condition.waitAsync(() => window.isGone);

    electron.app.quit();
    await Condition.waitAsync(() => connection.calls.includes("desktop.stop"));
    electron.app.emit("activate");
    const windowsWhileQuitting = electron.windows.length;
    stopping.resolve(Response.success("r", null));
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));
    electron.app.emit("activate");

    Assert.areEqual(1, windowsWhileQuitting);
    Assert.areEqual(1, electron.windows.length);
  }

  @TestMethod
  public async opensAWindowWhenTheTrayIconGoesAwayWhileNoWindowIsOpen(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);

    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);
    const windowsInTray = fixture.electron.windows.length;
    fixture.send("settingsChanged", { name: "desktop.trayIcon", device: FakeDeviceIdentity.ID, value: false, isSet: true });

    Assert.areEqual(1, windowsInTray);
    Assert.areEqual(2, fixture.electron.windows.length);
    Assert.isUndefined(fixture.electron.tray.shown);
  }

  @TestMethod
  public async hidesTheDockOnceTheLastWindowClosesOnMacOSAndShowsItWhenAWindowOpens(): Promise<void> {
    const { tray: fixture, dock, window } = await HiddenDockFixture.closeLastMacWindowAsync(true);

    const closed = dock.visibility.join();
    fixture.electron.app.emit("activate");

    Assert.areEqual("hide", closed);
    Assert.areEqual(2, fixture.electron.windows.length);
    Assert.areEqual("hide,show", dock.visibility.join());
    Assert.isTrue(window.isGone);
  }

  @TestMethod
  public async keepsTheDockWhenTheLastWindowClosesOnMacOSWhileTheSettingOrTheTrayIconIsOff(): Promise<void> {
    const off = await HiddenDockFixture.closeLastMacWindowAsync(false);
    const noTray = await HiddenDockFixture.closeLastMacWindowAsync(true, "desktop.trayIcon");
    const windows = new TrayFixture("win32");
    const winDock = new FakeDockHost();
    windows.electron.app.dock = winDock;
    await windows.startAsync();
    const window = MainProcessStartFixture.firstWindow(windows.electron);
    await MainProcessStartFixture.showAsync(windows.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(windows.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);

    Assert.areEqual(String.empty, off.dock.visibility.join());
    Assert.areEqual(String.empty, noTray.dock.visibility.join());
    Assert.areEqual(1, noTray.tray.electron.windows.length);
    Assert.areEqual(String.empty, winDock.visibility.join());
  }

  @TestMethod
  public async opensAWindowAndShowsTheDockWhenTheMenuBarIconGoesAwayWhileTheDockIsHidden(): Promise<void> {
    const { tray: fixture, dock } = await HiddenDockFixture.closeLastMacWindowAsync(true);

    fixture.send("settingsChanged", { name: "desktop.trayIcon", device: FakeDeviceIdentity.ID, value: false, isSet: true });

    Assert.areEqual(2, fixture.electron.windows.length);
    Assert.areEqual("hide,show", dock.visibility.join());
    Assert.isUndefined(fixture.electron.tray.shown);
  }

  @TestMethod
  public async showsTheDockWithNoWindowWhenTheSettingTurnsOffWhileTheDockIsHidden(): Promise<void> {
    const { tray: fixture, dock } = await HiddenDockFixture.closeLastMacWindowAsync(true);

    fixture.send("settingsChanged", { name: "desktop.hideDockWithoutWindows", device: FakeDeviceIdentity.ID, value: false, isSet: true });

    Assert.areEqual(1, fixture.electron.windows.length);
    Assert.areEqual("hide,show", dock.visibility.join());
  }

  @TestMethod
  public async keepsTheDockHiddenWhenItQuitsWithoutAWindow(): Promise<void> {
    const { tray: fixture, dock } = await HiddenDockFixture.closeLastMacWindowAsync(true);

    fixture.electron.app.emit("will-quit");

    Assert.areEqual("hide", dock.visibility.join());
    Assert.areEqual(1, fixture.electron.windows.length);
  }

  @TestMethod
  public async opensNoWindowWhenItQuitsAfterAMainProcessFailureWithOnlyTheTrayIconOpen(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);
    fixture.electron.dialog.answers.push(MainProcessTests.QUIT_ANSWER);

    for (const listener of fixture.process.exceptionListeners)
      listener(new Error("The pipe broke."));
    await Condition.waitAsync(() => fixture.electron.app.calls.includes("exit 0"));

    Assert.areEqual(1, fixture.electron.windows.length);
    Assert.isUndefined(fixture.electron.tray.shown);
  }

  @TestMethod
  public async opensNoWindowWhenStartedAgainOnceAMainProcessFailureReleasesIt(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);
    fixture.electron.dialog.answers.push(MainProcessTests.QUIT_ANSWER);

    for (const listener of fixture.process.exceptionListeners)
      listener(new Error("The pipe broke."));
    await Condition.waitAsync(() => fixture.electron.app.calls.includes("exit 0"));
    fixture.electron.app.emit("second-instance", {}, [], String.empty);

    Assert.areEqual(1, fixture.electron.windows.length);
  }

  @TestMethod
  public async opensNoWindowFromTheDockOnceAMainProcessFailureReleasesItOnMacOS(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("darwin");
    await MainProcessStartFixture.startAsync(electron, process);
    await MainProcessStartFixture.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "darwin", window, 1);
    await Condition.waitAsync(() => window.isGone);
    electron.dialog.answers.push(MainProcessTests.QUIT_ANSWER);

    for (const listener of process.exceptionListeners)
      listener(new Error("The pipe broke."));
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));
    electron.app.emit("activate");

    Assert.areEqual(1, electron.windows.length);
  }

  @TestMethod
  public async opensNoWindowWhenItsLaunchBarrierPassesOnceAMainProcessFailureReleasesIt(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux");
    const launcher = new FakeRuntimeLauncher();
    const recording = Promise.withResolvers<boolean>();
    await MainProcessStartFixture.startAsync(electron, process, launcher, undefined, undefined, undefined, undefined, () => recording.promise);
    await electron.app.becomeReadyAsync();
    electron.dialog.answers.push(MainProcessTests.QUIT_ANSWER);

    for (const listener of process.exceptionListeners)
      listener(new Error("The pipe broke."));
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));
    recording.resolve(true);
    await Condition.waitAsync(() => launcher.calls.length > 0);

    Assert.areEqual(0, electron.windows.length);
  }

  @TestMethod
  public async quitsWithoutAskingInANewWindowWhenAMainProcessFailureReleasesItDuringATrayQuit(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    const stopping = Promise.withResolvers<Response>();
    const answers = [stopping.promise];
    fixture.connection.deferred.set("desktop.stop", () => answers.shift() ?? Promise.resolve(Response.success("r", null)));
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);
    fixture.electron.dialog.answers.push(MainProcessTests.QUIT_ANSWER);

    fixture.click("Quit Noldova Desktop Sample");
    await Condition.waitAsync(() => MainProcessTests.stops(fixture.connection).length === 1);
    for (const listener of fixture.process.exceptionListeners)
      listener(new Error("The pipe broke."));
    await Condition.waitAsync(() => fixture.electron.app.calls.includes("exit 0"));
    stopping.resolve(MainProcessTests.busy());
    await Condition.waitAsync(() => fixture.electron.windows.length === 2 || MainProcessTests.stops(fixture.connection).length === 2);

    Assert.areEqual(1, fixture.electron.windows.length);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE, MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(fixture.connection)));
  }

  @TestMethod
  public async asksInANewWindowOnceItHasPaintedWhenQuitFromTheTrayWithWorkAndNoWindowOpen(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    MainProcessTests.answerStops(fixture.connection, [MainProcessTests.busy()]);
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);

    fixture.click("Quit Noldova Desktop Sample");
    await Condition.waitAsync(() => fixture.electron.windows.length === 2);
    const asking = fixture.electron.windows[1];
    Assert.isDefined(asking);
    await setImmediate();
    const questionsBeforePaint = MainProcessTests.quitQuestions(asking).length;
    fixture.electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("win32", asking.id), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => MainProcessTests.quitQuestions(asking).length === 1);
    fixture.electron.ipcMain.invoke("desktop:quitAnswer", MainProcessStartFixture.trustedEvent("win32", asking.id), "Stop");
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", asking, 1);
    await Condition.waitAsync(() => asking.isGone);

    Assert.areEqual(0, questionsBeforePaint);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE, { policy: "StopWork", keepsWhileShared: true, quitsAll: true }]), JSON.stringify(MainProcessTests.stops(fixture.connection)));
    Assert.isTrue(fixture.electron.app.calls.includes("quit"));
  }

  @TestMethod
  public async quitsWithoutAskingWhenTheWindowOpenedToAskClosesBeforeItPaints(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    MainProcessTests.answerStops(fixture.connection, [MainProcessTests.busy()]);
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    await MainProcessStartFixture.showAsync(fixture.electron, "win32", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(fixture.electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);

    fixture.click("Quit Noldova Desktop Sample");
    await Condition.waitAsync(() => fixture.electron.windows.length === 2);
    const asking = fixture.electron.windows[1];
    Assert.isDefined(asking);
    asking.destroy();
    await Condition.waitAsync(() => fixture.electron.app.calls.includes("quit"));

    Assert.areEqual(0, MainProcessTests.quitQuestions(asking).length);
    Assert.areEqual(JSON.stringify([MainProcessTests.IF_IDLE, MainProcessTests.IF_IDLE]), JSON.stringify(MainProcessTests.stops(fixture.connection)));
  }

  @TestMethod
  public async keepsRunningOnMacOSWhenTheLastWindowClosesWithoutAHintAndQuitsWhenAsked(): Promise<void> {
    const files = new FakeDeviceFiles();
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", undefined, undefined, undefined, undefined, files);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);

    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "darwin", window, 1);
    await Condition.waitAsync(() => window.isGone);
    electron.app.emit("window-all-closed");
    const callsInBackground = electron.app.calls.filter(t => t.startsWith("quit")).length;
    electron.app.quit();
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));

    Assert.areEqual(0, callsInBackground);
    Assert.areEqual(0, electron.notifications.created.length);
    Assert.areEqual(0, files.state.writes.length);
  }

  @TestMethod
  public async logsAnUnexpectedStartFailureInFullAndShowsIt(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new TypeError("A defect.")), new FakeElectron(), new FakeDeviceIdentity(), process);
    const event = MainProcessStartFixture.trustedEvent("linux");

    await Condition.waitAsync(() => process.errors.includes("so the window offers to try again"));

    Assert.isTrue(process.errors.includes("The runtime could not be started or reached, so the window offers to try again: TypeError: A defect."));
    Assert.isTrue(process.errors.includes("main-process.test"), "the log keeps the error's stack");
    Assert.areEqual(JSON.stringify({ kind: "Failed", details: ["TypeError: A defect."] }), JSON.stringify(electron.ipcMain.invoke("desktop:readStartup", event)));
  }

  @TestMethod
  public async keepsItsOwnNameInItsLogWhenTheAccountIsNamedAfterOneOfItsWords(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux", [], {}, "/home/noldova");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);

    electron.ipcMain.send("desktop:windowError", MainProcessStartFixture.trustedEvent("linux"), "clock",
      `Error: Its window part failed to save ${process.homeFolder}/notes.json for noldova while Noldova Desktop Sample was closing.`);

    Assert.areEqual(JSON.stringify(["Window error in clock: Error: Its window part failed to save ~/notes.json for [redacted] while Noldova Desktop Sample was closing."]),
      JSON.stringify(process.errors.split("\n").filter(t => t.includes("Window error")).map(t => t.slice(t.indexOf("Window error")))));
  }

  @TestMethod
  public async stopsWaitingForAWindowThatIsGone(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const window = MainProcessStartFixture.firstWindow(electron);

    window.close();
    window.destroy();
    await setImmediate();

    Assert.areEqual(JSON.stringify(["close"]), JSON.stringify(window.calls));
  }

  @TestMethod
  public async sendsNoCloseRequestToAWindowThatIsGone(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    window.calls.length = 0;

    window.isGone = true;
    window.close();
    await setImmediate();

    Assert.areEqual(0, MainProcessStartFixture.closeRequests(window).length);
    Assert.areEqual(JSON.stringify(["close"]), JSON.stringify(window.calls));
  }

  @TestMethod
  public async quitsWhenTheLastWindowClosesWithoutATrayIcon(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");

    MainProcessStartFixture.firstWindow(electron).destroy();
    electron.app.emit("window-all-closed");
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));
    electron.app.emit("window-all-closed");

    Assert.areEqual("quit prevented,quit", electron.app.calls.slice(-2).join(","));
  }

  @TestMethod
  public async bringsItsWindowForwardWhenStartedAgainAndLeavesAWindowNotShownYetToShowWhenReady(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.app.emit("second-instance", {}, [], String.empty);
    const beforeShown = [...window.calls];
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    electron.app.emit("second-instance", {}, [], String.empty);
    window.isMinimizedNow = true;
    electron.app.emit("second-instance", {}, [], String.empty);

    Assert.areEqual(0, beforeShown.length);
    Assert.areEqual(JSON.stringify(["show", "focus", "restore", "focus"]), JSON.stringify(window.calls.filter(t => ["show", "focus", "restore"].includes(t))));
  }

  @TestMethod
  public async givesItsLauncherTheInstallationInTheDeviceFolderItIsGiven(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const installations: Installation[] = [];
      await MainProcessStartFixture.startAsync(
        new FakeElectron(), new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment), undefined, undefined, undefined, undefined, installations);
      const [installation] = installations;
      Assert.isDefined(installation);
      const [holder] = await ProcessPresence.create(process.platform).stampAsync([[process.pid, "main"]]);
      Assert.isDefined(holder);
      await mkdir(installation.folder, { recursive: true });
      await writeFile(installation.barrierFile, JSON.stringify(new UpdateBarrier(holder, "0.3.0", UpdateBarrierState.Preparing, null).toJson()));

      const status = await installation.checkAsync(RuntimeBuild.identity.productVersion);

      Assert.areEqual(join(folder, "installations"), dirname(installation.folder));
      Assert.areEqual(UpdateBarrierStatus.Held, status);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async opensNoWindowAndExitsWhileAnotherMainProcessInstallsAnUpdate(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      electron.dialog.answers.push(0);
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const mainProcess = new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment);
      const installations: Installation[] = [];
      const launcher = new FakeRuntimeLauncher();
      const [holder] = await ProcessPresence.create(process.platform).stampAsync([[process.pid, "main"]]);
      Assert.isDefined(holder);
      const installation = await MainProcessStartFixture.writeBarrierAsync(mainProcess, folder, JSON.stringify(new UpdateBarrier(holder, "0.3.0", UpdateBarrierState.Preparing, null).toJson()));
      await MainProcessStartFixture.startAsync(electron, mainProcess, launcher, undefined, undefined, undefined, installations);

      await electron.app.becomeReadyAsync();
      electron.app.emit("activate");
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));
      electron.app.emit("activate");

      Assert.areEqual(installation.folder, installations[0]?.folder);
      Assert.areEqual(0, electron.windows.length);
      Assert.areEqual(0, launcher.calls.length);
      Assert.areEqual(JSON.stringify(["Noldova Desktop Sample is installing an update."]), JSON.stringify(electron.dialog.boxes.map(t => t.options.message)));
      Assert.isTrue(existsSync(installation.barrierFile));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async removesABarrierAnUpdateLeftBeforeItsHandoffLogsItAndOpensItsWindow(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const mainProcess = new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment);
      const installation = await MainProcessStartFixture.writeBarrierAsync(mainProcess, folder,
        JSON.stringify(new UpdateBarrier(new UpdateProcess(process.pid, 1, 2, "main"), "0.3.0", UpdateBarrierState.Closing, null).toJson()));
      await MainProcessStartFixture.startAsync(electron, mainProcess, new FakeRuntimeLauncher());

      await MainProcessStartFixture.openAsync(electron);

      Assert.areEqual(0, electron.dialog.boxes.length);
      Assert.isFalse(existsSync(installation.barrierFile));
      Assert.areEqual(1, MainProcessStartFixture.readErrors(mainProcess, "An update stopped before its handoff, so its launch barrier was removed.").length);
      MainProcessStartFixture.firstWindow(electron).destroy();
      electron.app.emit("will-quit");
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async logsWhenItsLaunchBarriersFolderStopsBeingWatched(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const mainProcess = new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment);
      const installations: Installation[] = [];
      await MainProcessStartFixture.startAsync(electron, mainProcess, new FakeRuntimeLauncher(new Promise(() => undefined)), undefined, undefined, undefined, installations);
      const [installation] = installations;
      Assert.isDefined(installation);
      await mkdir(installation.folder, { recursive: true });
      const watches = new FolderWatchFixture(installation.folder);
      try {
        await MainProcessStartFixture.openAsync(electron);
        watches.change();
        await setImmediate();

        watches.fail("EPERM: operation not permitted, watch");

        Assert.areEqual(1, watches.count);
        Assert.isFalse(electron.app.calls.includes("exit 0"));
        Assert.areEqual(
          JSON.stringify(["The launch barrier's folder could not be watched, so another main process's update can't close this one: Error: EPERM: operation not permitted, watch"]),
          JSON.stringify(MainProcessStartFixture.readErrors(mainProcess, "The launch barrier's folder could not be watched")));
      }
      finally {
        watches[Symbol.dispose]();
        MainProcessStartFixture.firstWindow(electron).destroy();
        electron.app.emit("will-quit");
      }
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async quitsAndLogsWhenItCannotTellThePersonThatAnUpdateIsInstalling(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      electron.dialog.failure = new Error("No display");
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const mainProcess = new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment);
      const launcher = new FakeRuntimeLauncher();
      await MainProcessStartFixture.writeBarrierAsync(mainProcess, folder, "{\"holder\":");
      await MainProcessStartFixture.startAsync(electron, mainProcess, launcher);

      await electron.app.becomeReadyAsync();
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      Assert.areEqual(0, electron.windows.length);
      Assert.areEqual(0, launcher.calls.length);
      Assert.areEqual(1, MainProcessStartFixture.readErrors(mainProcess, "The launch barrier could not be settled: Error: No display").length);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async quitsAndLogsWhenItCannotTellThePersonThatTheRuntimeStartFoundAnUpdate(): Promise<void> {
    const electron = new FakeElectron();
    electron.dialog.failure = new Error("No display");
    const process = new FakeMainProcessEnvironment("linux");

    const launcher = new FakeRuntimeLauncher(new UpdateInProgressException(UpdateBarrierStatus.Held));

    await MainProcessStartFixture.startAsync(electron, process, launcher);
    await Condition.waitAsync(() => launcher.calls.length === 1);
    await electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));
    for (const window of electron.windows)
      window.destroy();

    Assert.areEqual(1, electron.dialog.boxes.length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The launch barrier could not be settled: Error: No display").length);
  }

  @TestMethod
  @TestData(null)
  @TestData("readAsync")
  @TestData("hasEndedAsync")
  public async quitsWhenItLosesTheRuntimeAfterAnotherMainProcessClosedTheInstallation(failing: "readAsync" | "hasEndedAsync" | null): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      const launcher = new FakeRuntimeLauncher(new FakeRuntimeConnection(), new Promise<FakeRuntimeConnection>(() => undefined));
      const installations: Installation[] = [];
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const mainProcess = new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment);
      await MainProcessStartFixture.startAsync(electron, mainProcess, launcher, undefined, undefined, undefined, installations);
      await electron.app.becomeReadyAsync();
      await Condition.waitAsync(() => launcher.connections.length === 1);
      const [installation] = installations;
      Assert.isDefined(installation);
      const [other] = await ProcessPresence.create(process.platform).stampAsync([[process.ppid, "main"]]);
      Assert.isDefined(other);
      await mkdir(installation.folder, { recursive: true });
      await writeFile(installation.barrierFile, JSON.stringify(new UpdateBarrier(other, "0.3.0", UpdateBarrierState.Closing, null).toJson()));
      const failure = new CodedError("EPERM", "EPERM: the check failed once for the test");
      if (!Object.isNull(failing))
        mock.method(installation, failing, () => Promise.reject(failure), { times: 1 });

      launcher.listener?.onDisconnected(null);
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      Assert.isTrue(existsSync(installation.barrierFile), "The other main process's barrier stays.");
      Assert.areEqual(Object.isNull(failing) ? 0 : 1, MainProcessStartFixture.readErrors(mainProcess, "The launch barrier could not be checked after the runtime was lost, so it is checked again").filter(t => t.includes(failure.message)).length, "The check that failed for the test is planned again.");
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async savesEveryWindowForAnUpdateAndQuitsWhenAnotherMainProcessClosesTheInstallation(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      const launcher = new FakeRuntimeLauncher();
      const installations: Installation[] = [];
      const environment = { SystemRoot: process.env["SystemRoot"] };
      const mainProcess = new FakeMainProcessEnvironment(process.platform, [`--device-dir=${folder}`], environment);
      await MainProcessStartFixture.startAsync(electron, mainProcess, launcher, undefined, undefined, undefined, installations);
      await electron.app.becomeReadyAsync();
      await Condition.waitAsync(() => launcher.connections.length === 1);
      const [installation] = installations;
      Assert.isDefined(installation);
      const [coordinator] = await ProcessPresence.create(process.platform).stampAsync([[process.pid, "main"]]);
      Assert.isDefined(coordinator);
      await mkdir(installation.folder, { recursive: true });
      await writeFile(installation.barrierFile, JSON.stringify(new UpdateBarrier(coordinator, "0.3.0", UpdateBarrierState.Preparing, null).toJson()));
      const window = MainProcessStartFixture.firstWindow(electron);
      const event = MainProcessStartFixture.trustedEvent(process.platform);
      const connection = launcher.connections[0];
      await Condition.waitAsync(() => connection?.calls.includes("desktop.readWindowBounds") === true);
      connection?.answers.set("desktop.writeWindowBounds", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));

      window.bounds = { x: 40, y: 60, width: 900, height: 640 };
      window.change("move");
      await Condition.waitAsync(() => connection?.calls.includes("desktop.writeWindowBounds") === true);
      launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
      await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:updateSaveRequest"));
      const request = window.webContents.sent.find(t => t[0] === "desktop:updateSaveRequest");
      const untrusted = electron.ipcMain.invoke("desktop:updateSaveAnswer", { ...event, senderFrame: null }, request?.[1], []);
      const answered = electron.ipcMain.invoke("desktop:updateSaveAnswer", event, request?.[1], ["Notes couldn't save"]);
      await Condition.waitAsync(() => connection?.calls.includes("desktop.updateSaved") === true);
      await writeFile(installation.barrierFile, JSON.stringify(new UpdateBarrier(coordinator, "0.3.0", UpdateBarrierState.Closing, null).toJson()));
      launcher.listener?.onDisconnected(null);
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      Assert.isTrue(window.webContents.sent.some(t => t[0] === "desktop:startupState" && JSON.stringify(t[1]) === JSON.stringify({ kind: "Updating", details: ["0.3.0"] })));
      Assert.isFalse(untrusted === true);
      Assert.isTrue(answered === true);
      Assert.areEqual(JSON.stringify(new UpdateSaved(1000, ["Notes couldn't save"]).toJson()), JSON.stringify(connection?.payloads.at(-1)));
      Assert.areEqual(
        JSON.stringify(["desktop.writeWindowBounds", "desktop.writeWindowBounds", "desktop.updateSaved"]),
        JSON.stringify(connection?.calls.filter(t => t === "desktop.writeWindowBounds" || t === "desktop.updateSaved")));
      Assert.areEqual(
        JSON.stringify(Array<string>(2).fill("The window's bounds could not be saved: WindowStateRefusedException: The runtime refused desktop.writeWindowBounds: The database is busy.")),
        JSON.stringify(MainProcessStartFixture.readErrors(mainProcess, "The window's bounds could not be saved")));
      Assert.areEqual(mainProcess.programs.starts.length, mainProcess.programs.stops);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async savesAWindowsBoundsAgainWhenTheUpdateEndsBeforeTheWindowAnswersItsSaveRequest(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const mainProcess = new FakeMainProcessEnvironment("darwin");
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", launcher, new FakeElectron(), new FakeDeviceIdentity(), mainProcess);
    const window = MainProcessStartFixture.firstWindow(electron);
    await Condition.waitAsync(() => connection.calls.includes("desktop.readWindowBounds"));
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:updateSaveRequest"));
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    const request = window.webContents.sent.find(t => t[0] === "desktop:updateSaveRequest");

    await electron.ipcMain.invoke("desktop:updateSaveAnswer", MainProcessStartFixture.trustedEvent("darwin"), request?.[1], []);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(mainProcess, "An update ended before").length === 1);
    const before = MainProcessTests.countWrites(connection);
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("move");
    await Condition.waitAsync(() => MainProcessTests.countWrites(connection) > before);

    Assert.areEqual(JSON.stringify({ x: 40, y: 60, width: 900, height: 640, maximized: false }),
      JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async logsBoundsItCannotSaveOnceTheUpdateEndedBeforeTheWindowAnsweredItsSaveRequest(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const mainProcess = new FakeMainProcessEnvironment("darwin");
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", launcher, new FakeElectron(), new FakeDeviceIdentity(), mainProcess);
    const window = MainProcessStartFixture.firstWindow(electron);
    await Condition.waitAsync(() => connection.calls.includes("desktop.readWindowBounds"));
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:updateSaveRequest"));
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    connection.answers.set("desktop.writeWindowBounds", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    const before = MainProcessTests.countWrites(connection);
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("move");
    const request = window.webContents.sent.find(t => t[0] === "desktop:updateSaveRequest");

    await electron.ipcMain.invoke("desktop:updateSaveAnswer", MainProcessStartFixture.trustedEvent("darwin"), request?.[1], []);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(mainProcess, "An update ended before").length === 1);

    const refused = "The window's bounds could not be saved: WindowStateRefusedException: The runtime refused desktop.writeWindowBounds: The database is busy.";
    Assert.areEqual(before + 2, MainProcessTests.countWrites(connection));
    Assert.areEqual(JSON.stringify([refused, refused]), JSON.stringify(MainProcessStartFixture.readErrors(mainProcess, "The window's bounds could not be saved")));
  }

  @TestMethod
  @TestData(true, "")
  @TestData(false, "The open tabs of a window couldn't be saved.")
  public async saysBeforeAnUpdateWhetherTheWindowsLayoutIsOnTheDisk(isSaved: boolean, problems: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("darwin");
    const full = Response.failure("r", new Failure(FailureCode.Internal, "The disk is full."));
    connection.answers.set("desktop.writeWindowLayout", full);
    if (!isSaved)
      connection.answers.set("desktop.writeWindowLayouts", full);
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:updateSaveRequest"));
    const request = window.webContents.sent.find(t => t[0] === "desktop:updateSaveRequest");

    await electron.ipcMain.invoke("desktop:writeLayout", event, { version: 1 });
    await electron.ipcMain.invoke("desktop:updateSaveAnswer", event, request?.[1], []);
    await Condition.waitAsync(() => connection.calls.includes("desktop.updateSaved"));

    const saved = UpdateSaved.fromJson(connection.payloads[connection.calls.indexOf("desktop.updateSaved")]);
    Assert.areEqual(problems, saved.problems.join());
    Assert.areEqual(isSaved, connection.states.has(`writeWindowLayout:${FakeDeviceIdentity.ID}:main`));
  }

  @TestMethod
  public async savesAWindowsBoundsAgainWhenTheUpdateEndsWhileTheWindowsHoldSavesThem(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const mainProcess = new FakeMainProcessEnvironment("darwin");
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", launcher, new FakeElectron(), new FakeDeviceIdentity(), mainProcess);
    const window = MainProcessStartFixture.firstWindow(electron);
    await Condition.waitAsync(() => connection.calls.includes("desktop.readWindowBounds"));
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:updateSaveRequest"));
    const writes = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.writeWindowBounds", () => writes.promise);
    const before = MainProcessTests.countWrites(connection);
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("move");
    const request = window.webContents.sent.find(t => t[0] === "desktop:updateSaveRequest");

    const answered = electron.ipcMain.invoke("desktop:updateSaveAnswer", MainProcessStartFixture.trustedEvent("darwin"), request?.[1], []);
    await Condition.waitAsync(() => MainProcessTests.countWrites(connection) === before + 1);
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    await Condition.waitAsync(() => MainProcessTests.countWrites(connection) === before + 2);
    connection.deferred.delete("desktop.writeWindowBounds");
    writes.resolve(Response.success("r", null));
    await answered;
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(mainProcess, "An update ended before").length === 1);
    window.bounds = { x: 80, y: 90, width: 900, height: 640 };
    window.change("move");
    await Condition.waitAsync(() => MainProcessTests.countWrites(connection) === before + 3);

    Assert.areEqual(JSON.stringify({ x: 80, y: 90, width: 900, height: 640, maximized: false }),
      JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async recordsItselfInItsInstallationAndLogsWhenItCannotButStartsAnyway(): Promise<void> {
    const recorded = await MainProcessTests.startRecordingAsync(true);
    const notFound = await MainProcessTests.startRecordingAsync(false);
    const failed = await MainProcessTests.startRecordingAsync(new Error("EACCES: permission denied, mkdir"));

    Assert.areEqual(0, MainProcessStartFixture.readErrors(recorded, "This main process could not be recorded").length);
    Assert.areEqual(JSON.stringify(["This main process could not be recorded in its installation, so an update may not wait for it: Noldova Desktop Sample could not find its own process in the process table."]),
      JSON.stringify(MainProcessStartFixture.readErrors(notFound, "This main process could not be recorded")));
    Assert.areEqual(JSON.stringify(["This main process could not be recorded in its installation, so an update may not wait for it: Error: EACCES: permission denied, mkdir"]),
      JSON.stringify(MainProcessStartFixture.readErrors(failed, "This main process could not be recorded")));
  }

  @TestMethod
  public async opensOneWindowWhenActivatedBeforeItsLaunchBarrierIsChecked(): Promise<void> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("darwin"));
    await electron.app.becomeReadyAsync();

    electron.app.emit("activate");
    const whileChecking = electron.windows.length;
    await Condition.waitAsync(() => electron.windows.length > 0);
    electron.app.emit("activate");

    Assert.areEqual(0, whileChecking);
    Assert.areEqual(1, electron.windows.length);
  }

  @TestMethod
  public async opensAWindowWhenActivatedWithoutOne(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("darwin");

    electron.app.emit("activate");
    Assert.areEqual(1, electron.windows.length);
    MainProcessStartFixture.firstWindow(electron).destroy();
    electron.app.emit("second-instance", {}, [], String.empty);
    electron.app.emit("activate");

    Assert.areEqual(2, electron.windows.length);
  }

  @TestMethod
  public async keepsItsProfileInTheCheckoutsDataDirectoryAndRunsTheRuntimeUnderElectronsNode(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux", ["electron", "main.js"], { KEPT: "yes" });
    const checkout = join(dirname(fileURLToPath(MainProcessStartFixture.MODULE_URL)), "..", "..", "..");
    const dataDirectory = DataDirectoryLocator.locate(false, {}, process.homeFolder, checkout);

    const [settings] = await MainProcessStartFixture.startAsync(electron, process);

    Assert.areEqual(JSON.stringify([`setPath userData ${join(dataDirectory.root, "main")}`]), JSON.stringify(electron.app.calls.filter(t => t.startsWith("setPath"))));
    Assert.areEqual(dataDirectory.root, settings?.dataDirectory.root);
    Assert.areEqual(JSON.stringify(["/electron/electron", RuntimeEntry.entryPath, "linux"]), JSON.stringify([settings?.executablePath, settings?.entryPath, settings?.platform]));
    Assert.areEqual(JSON.stringify({ KEPT: "yes", ELECTRON_RUN_AS_NODE: "1" }), JSON.stringify(settings?.environment));
  }

  @TestMethod
  public async keepsTheLanguageItNamesForPagesFromTheRuntimeAlsoWhenTheAppStartedItAgain(): Promise<void> {
    const environment: NodeJS.ProcessEnv = { KEPT: "yes" };
    const first = new FakeElectron();
    first.app.systemLanguages = ["c"];
    await MainProcessStartFixture.startAsync(first, new FakeMainProcessEnvironment("linux", ["electron", "main.js"], environment));
    await first.app.becomeReadyAsync();
    const named = environment["LANGUAGE"];

    const [settings] = await MainProcessStartFixture.startAsync(new FakeElectron(), new FakeMainProcessEnvironment("linux", ["electron", "main.js"], { ...environment }));

    Assert.areEqual("en_US", named);
    Assert.areEqual(JSON.stringify({ KEPT: "yes", ELECTRON_RUN_AS_NODE: "1" }), JSON.stringify(settings?.environment));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async closesTheDataFolderBeforeItSetsTheProfileAndTakesTheInstanceLock(isFirst: boolean): Promise<void> {
    const electron = new FakeElectron(isFirst);
    const process = new FakeMainProcessEnvironment("linux", ["/opt/noldova-desktop/noldova-desktop", "--data-dir=data"]);
    process.closeFolder = (folder, platform) => {
      electron.app.calls.push(`close ${folder} ${platform}`);
      return true;
    };

    await MainProcessStartFixture.startAsync(electron, process);

    const root = join(process.workingDirectory, "data");
    const calls = electron.app.calls.filter(t => /^(?:close|setPath userData|requestSingleInstanceLock)/u.test(t));
    Assert.areEqual(JSON.stringify([`close ${root} linux`, `setPath userData ${new DataDirectory(root).profileFolder}`, "requestSingleInstanceLock"]), JSON.stringify(calls.slice(0, 3)));
  }

  @TestMethod
  public async usesTheDataDirectoryAndProfileItIsGiven(): Promise<void> {
    const electron = new FakeElectron();
    const files = new FakeDeviceFiles();
    const data = join(dirname(fileURLToPath(MainProcessStartFixture.MODULE_URL)), "test-data");
    const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`, "--user-data-dir=/profile"]);

    const [settings] = await MainProcessStartFixture.startAsync(electron, process, undefined, undefined, files);

    Assert.areEqual(data, settings?.dataDirectory.root);
    Assert.isTrue(electron.app.calls.every(t => !t.startsWith("setPath")));
    Assert.areEqual("/profile", files.created.find(t => t.fileName === "window-storage.json")?.folder);
  }

  @TestMethod
  public async resolvesRelativeFoldersAgainstTheFolderItWasStartedInBeforeUsingThem(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const files = new FakeDeviceFiles();
    const process = new FakeMainProcessEnvironment("linux", ["/opt/noldova-desktop/noldova-desktop", "--data-dir=data", "--device-dir=./device"]);

    const [settings] = await MainProcessStartFixture.startAsync(electron, process, undefined, undefined, files);

    const data = join(process.workingDirectory, "data");
    Assert.areEqual(data, settings?.dataDirectory.root);
    Assert.areEqual(`setPath userData ${new DataDirectory(data).profileFolder}`, electron.app.calls.find(t => t.startsWith("setPath")));
    Assert.isTrue(files.created.length > 0 && files.created.every(t => t.fileName === "window-storage.json" || t.folder.startsWith(join(process.workingDirectory, "device"))), JSON.stringify(files.created));
    Assert.areEqual(new DataDirectory(data).profileFolder, files.created.find(t => t.fileName === "window-storage.json")?.folder);
  }

  @TestMethod
  @TestData("/home/person/work", "/home/person/work")
  @TestData(null, null)
  public async resolvesRelativeFoldersOfAnAppImageAgainstTheFolderItsLauncherWasStartedIn(startFolder: string | null, expected: string | null): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux", ["/electron/electron", "--data-dir=data", "--device-dir=device"], {
      APPIMAGE: "/home/person/Applications/Noldova Desktop Sample.AppImage",
      APPDIR: "/electron",
      ...Object.isNull(startFolder) ? {} : { OWD: startFolder }
    });
    const files = new FakeDeviceFiles();

    const [settings] = await MainProcessStartFixture.startAsync(new FakeElectron(true, true), process, undefined, undefined, files);

    const folder = expected ?? process.workingDirectory;
    Assert.areEqual(resolve(folder, "data"), settings?.dataDirectory.root);
    Assert.isTrue(files.created.length > 0 && files.created.every(t => t.fileName === "window-storage.json" || t.folder.startsWith(resolve(folder, "device"))), JSON.stringify(files.created));
    Assert.areEqual(new DataDirectory(resolve(folder, "data")).profileFolder, files.created.find(t => t.fileName === "window-storage.json")?.folder);
  }

  @TestMethod
  @TestData("--lang=en-US")
  @TestData("--data-dir=")
  @TestData("--data-dir= ")
  public async keepsAPackagedBuildsDataInThePersonsDataDirectory(argument: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("linux", [argument]);

    const [settings] = await MainProcessStartFixture.startAsync(electron, process);

    Assert.areEqual(DataDirectoryLocator.locate(true, {}, process.homeFolder, "/unused").root, settings?.dataDirectory.root);
  }

  @TestMethod
  public async treatsAStartThroughElectronsDefaultAppAsDevelopmentWhateverItsProgramIsCalled(): Promise<void> {
    const handover = new RuntimeHandoverException(new RuntimeHandover(new BuildIdentity("2.0.0", 1, "newer"), "/opt/noldova-desktop/noldova-desktop"));
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("win32");
    process.isDefaultApp = true;

    const [settings] = await MainProcessStartFixture.startAsync(electron, process, new FakeRuntimeLauncher(handover));
    await MainProcessStartFixture.openAsync(electron);
    await Condition.waitAsync(() => JsonReader.fromValue(electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("win32"))).readString("kind") === "NewerBuild");

    Assert.areEqual(DataDirectoryLocator.locate(false, {}, process.homeFolder, MainProcessStartFixture.checkoutRoot()).root, settings?.dataDirectory.root);
    Assert.areEqual(MainProcessStartFixture.DEVELOPMENT_APP_ID, MainProcessStartFixture.firstWindow(electron).appDetails?.appId);
    Assert.areEqual(0, process.started.length);
    Assert.areEqual(JSON.stringify({ kind: "NewerBuild", details: ["2.0.0"] }), JSON.stringify(electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("win32"))));
  }

  @TestMethod
  @TestData("linux", true)
  @TestData("linux", false)
  @TestData("win32", true)
  @TestData("darwin", false)
  public async namesItsMainProcessFileOnLinuxAndAsksOnlyForACacheSplitBySite(platform: string, isPackaged: boolean): Promise<void> {
    const electron = new FakeElectron(true, isPackaged);
    const appId = isPackaged ? "com.noldova.desktop" : MainProcessStartFixture.DEVELOPMENT_APP_ID;

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment(platform));

    Assert.areEqual(platform === "linux" ? `setDesktopName ${appId}.desktop` : String.empty, electron.app.calls.filter(t => t.startsWith("setDesktopName")).join(","));
    Assert.areEqual("appendSwitch enable-features SplitCacheByNetworkIsolationKey", electron.app.calls.filter(t => t.startsWith("appendSwitch enable-features")).join(","));
  }

  @TestMethod
  public async keepsTheFeaturesThePersonEnabledBesideACacheSplitBySite(): Promise<void> {
    const electron = new FakeElectron(true, true);
    electron.app.switches.set("enable-features", "WaylandWindowDecorations,UseOzonePlatform");

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("linux"));

    Assert.areEqual("appendSwitch enable-features WaylandWindowDecorations,UseOzonePlatform,SplitCacheByNetworkIsolationKey",
      electron.app.calls.filter(t => t.startsWith("appendSwitch enable-features")).join(","));
  }

  @TestMethod
  @TestData("linux", "", "appendSwitch disable-features NetworkErrorLogging,WebRtcHideLocalIpsWithMdns,HttpCacheNoVarySearch,FedCm,DbusSecretPortal")
  @TestData("linux", "Own", "appendSwitch disable-features Own,NetworkErrorLogging,WebRtcHideLocalIpsWithMdns,HttpCacheNoVarySearch,FedCm,DbusSecretPortal")
  @TestData("darwin", "", "appendSwitch disable-features NetworkErrorLogging,WebRtcHideLocalIpsWithMdns,HttpCacheNoVarySearch,FedCm")
  @TestData("win32", "Own", "appendSwitch disable-features Own,NetworkErrorLogging,WebRtcHideLocalIpsWithMdns,HttpCacheNoVarySearch,FedCm")
  public async letsNoServerAskForReportsLooksForNoLocalDevicesAndAsksForTheKeyringOnlyOnceOnLinux(platform: string, disabled: string, call: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    electron.app.switches.set("disable-features", disabled);

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment(platform));

    Assert.areEqual(call, electron.app.calls.filter(t => t.startsWith("appendSwitch disable-features")).join(","));
  }

  @TestMethod
  @TestData("win32", null, "appendSwitch top-chrome-touch-ui disabled")
  @TestData("win32", "enabled", "")
  @TestData("linux", null, "")
  @TestData("darwin", null, "")
  public async keepsTheRestoreButtonOnWhereTheEngineSeesATabletUnlessThePersonChose(platform: string, chosen: string | null, call: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    if (!Object.isNull(chosen))
      electron.app.switches.set("top-chrome-touch-ui", chosen);

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment(platform));

    Assert.areEqual(call, electron.app.calls.filter(t => t.startsWith("appendSwitch top-chrome-touch-ui")).join(","));
  }

  @TestMethod
  @TestData(null, "appendSwitch disk-cache-size 250000000")
  @TestData("1000", "")
  public async givesTheWebViewsCacheTheProductsSizeUnlessThePersonChoseOne(chosen: string | null, call: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    electron.webViews.cacheSize = 250;
    if (!Object.isNull(chosen))
      electron.app.switches.set("disk-cache-size", chosen);

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("linux"));

    Assert.areEqual(call, electron.app.calls.filter(t => t.startsWith("appendSwitch disk-cache-size")).join(","));
  }

  @TestMethod
  public async partitionsTheEnginesConnectionsBeforeReadyOnlyWhenAModuleAsksAndLogsDeclarationsItCantRead(): Promise<void> {
    const features = async (partitioned: boolean | Error, platform: string, enabled: string = String.empty): Promise<string> => {
      const electron = new FakeElectron(true, true);
      electron.app.switches.set("enable-features", enabled);
      const process = new FakeMainProcessEnvironment(platform);
      process.partitioned = partitioned;
      await MainProcessStartFixture.startAsync(electron, process);
      return `${electron.app.calls.filter(t => t.startsWith("appendSwitch enable-features")).join(",")}|${process.errors.includes("so it runs without partitioned connections: Error: unreadable")}`;
    };

    Assert.areEqual("appendSwitch enable-features SplitCacheByNetworkIsolationKey,PartitionConnectionsByNetworkIsolationKey|false", await features(true, "win32"));
    Assert.areEqual("appendSwitch enable-features Own,SplitCacheByNetworkIsolationKey,PartitionConnectionsByNetworkIsolationKey|false",
      await features(true, "linux", "Own"));
    Assert.areEqual("appendSwitch enable-features SplitCacheByNetworkIsolationKey|true", await features(new Error("unreadable"), "darwin"));
  }

  @TestMethod
  @TestData("", "")
  @TestData("MAP own.example 127.0.0.1", ",MAP own.example 127.0.0.1")
  public async looksUpNoNameAnotherPersonsBrowserMadeUpForACallAndKeepsThePersonsOwnRules(rules: string, kept: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    electron.app.switches.set("host-resolver-rules", rules);

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("darwin"));

    Assert.areEqual(`appendSwitch host-resolver-rules ${MainProcessTests.CALL_NAME_RULES}${kept}`,
      electron.app.calls.filter(t => t.startsWith("appendSwitch host-resolver-rules")).join(","));
  }

  @TestMethod
  @TestData("linux")
  @TestData("win32")
  @TestData("darwin")
  public async turnsOffWebBluetoothSharedWorkersAndTheFilePickersForEveryPageBeforeReadyKeepingTheFeaturesThePersonTurnedOff(platform: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    const kept = new FakeElectron(true, true);
    kept.app.switches.set("disable-blink-features", "Notifications");

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment(platform));
    await MainProcessStartFixture.startAsync(kept, new FakeMainProcessEnvironment(platform));

    Assert.areEqual("appendSwitch disable-blink-features WebBluetooth,SharedWorker,FileSystemAccessLocal", electron.app.calls.filter(t => t.startsWith("appendSwitch disable-blink-features")).join(","));
    Assert.areEqual("appendSwitch disable-blink-features Notifications,WebBluetooth,SharedWorker,FileSystemAccessLocal", kept.app.calls.filter(t => t.startsWith("appendSwitch disable-blink-features")).join(","));
  }

  @TestMethod
  @TestData("linux")
  @TestData("win32")
  @TestData("darwin")
  public async cancelsEveryBluetoothDeviceChoiceInEveryWebContentsItCreates(platform: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    const started = MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment(platform));
    const before = new FakeDeviceChooserContents();
    electron.app.emit("web-contents-created", {}, before);
    await started;
    const after = new FakeDeviceChooserContents();
    electron.app.emit("web-contents-created", {}, after);

    const found = before.chooseBluetoothDevice([{ deviceId: "AA:BB", deviceName: "Headphones" }]);
    const none = after.chooseBluetoothDevice([]);

    Assert.areEqual(1, electron.app.count("web-contents-created"));
    Assert.areEqual(JSON.stringify([{ isPrevented: true, chosen: [""] }, { isPrevented: true, chosen: [""] }]), JSON.stringify([found, none]));
  }

  @TestMethod
  public async tellsItsWindowHowStartingTheRuntimeGoesWhenTheRuntimeIsReadyAfterTheWindowOpens(): Promise<void> {
    const connection = Promise.withResolvers<FakeRuntimeConnection>();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection.promise));
    const window = MainProcessStartFixture.firstWindow(electron);
    const before = electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("linux"));

    connection.resolve(new FakeRuntimeConnection());
    await Condition.waitAsync(() => MainProcessTests.isReady(electron));

    Assert.areEqual(JSON.stringify({ kind: "Connecting", details: [] }), JSON.stringify(before));
    Assert.areEqual(JSON.stringify([
      ["desktop:startupState", { kind: "Ready", details: [] }]
    ]), JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:startupState")));
    Assert.isNull(electron.ipcMain.invoke("desktop:readStartup", { sender: { id: 1 }, senderFrame: null }));
  }

  @TestMethod
  public async startsTheRuntimeBeforeElectronIsReadyAndGivesItsWindowTheStateAndTheEventsItHeld(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const electron = new FakeElectron();
    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("linux"), launcher);
    await Condition.waitAsync(() => launcher.connections.length === 1);
    await setImmediate();
    launcher.listener?.onEvent(new Event(ShellEvents.modulesChanged, { sequence: 1 }));
    launcher.listener?.onEvent(new Event(ShellEvents.modulesChanged, { sequence: 2 }));
    const isReadyAtStart = electron.app.isReady;
    const windowsAtStart = electron.windows.length;

    await MainProcessStartFixture.openAsync(electron);
    await setImmediate();
    const window = MainProcessStartFixture.firstWindow(electron);

    Assert.isFalse(isReadyAtStart);
    Assert.areEqual(0, windowsAtStart);
    Assert.areEqual(1, launcher.calls.length);
    Assert.areEqual(JSON.stringify({ kind: "Ready", details: [] }), JSON.stringify(electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("linux"))));
    Assert.areEqual(JSON.stringify([
      ["desktop:runtimeEvent", ShellEvents.modulesChanged.text, { sequence: 1 }],
      ["desktop:runtimeEvent", ShellEvents.modulesChanged.text, { sequence: 2 }]
    ]), JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:startupState" || t[0] === "desktop:runtimeEvent")));
    Assert.isTrue(MainProcessTests.isReady(electron));
  }

  @TestMethod
  public async handsAPackagedBuildOverToANewerBuildWithItsDataArgumentsAndQuits(): Promise<void> {
    const handover = new RuntimeHandoverException(new RuntimeHandover(new BuildIdentity("2.0.0", 1, "newer"), "/opt/noldova-desktop/noldova-desktop"));
    const process = new FakeMainProcessEnvironment("linux", [
      "/opt/noldova-desktop/noldova-desktop-1", "--data-dir=/work/data", "--inspect=9229", "--user-data-dir=/work/profile", "--device-dir=/work/device", "--data-dir-extra", "--open-sites-without-sandbox"
    ]);
    const electron = new FakeElectron(true, true);
    await MainProcessStartFixture.startAsync(electron, process, new FakeRuntimeLauncher(handover));
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));
    await electron.app.becomeReadyAsync();
    await setImmediate();

    Assert.areEqual(0, electron.windows.length);
    Assert.areEqual(
      JSON.stringify([["/opt/noldova-desktop/noldova-desktop", "--data-dir=/work/data", "--user-data-dir=/work/profile", "--device-dir=/work/device"]]),
      JSON.stringify(process.started));
    Assert.areEqual("quit", electron.app.calls.at(-1));
  }

  @TestMethod
  public async logsAHandOverWhoseNewerBuildCannotStartAndQuits(): Promise<void> {
    const handover = new RuntimeHandoverException(new RuntimeHandover(new BuildIdentity("2.0.0", 1, "newer"), "/opt/noldova-desktop/noldova-desktop"));
    const process = new FakeMainProcessEnvironment("linux", ["/opt/noldova-desktop/noldova-desktop-1", "--data-dir=/work/data"]);
    process.startFailure = new Error("spawn /opt/noldova-desktop/noldova-desktop ENOENT");
    const electron = new FakeElectron(true, true);
    await MainProcessStartFixture.startAsync(electron, process, new FakeRuntimeLauncher(handover));
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));
    await electron.app.becomeReadyAsync();
    await setImmediate();

    Assert.areEqual(0, electron.windows.length);
    Assert.areEqual(JSON.stringify(["The newer Noldova Desktop Sample could not be started for the hand-over, so this one quits without it: Error: spawn /opt/noldova-desktop/noldova-desktop ENOENT"]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The newer Noldova Desktop Sample")));
  }

  @TestMethod
  public saysANewerBuildRunsWhenADevelopmentBuildCannotHandOver(): Promise<void> {
    const handover = new RuntimeHandoverException(new RuntimeHandover(new BuildIdentity("2.0.0", 1, "newer"), "/electron/electron"));
    return MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(handover)).then(electron => {
      Assert.areEqual(JSON.stringify({ kind: "NewerBuild", details: ["2.0.0"] }), JSON.stringify(electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("linux"))));
    });
  }

  @TestMethod
  public closesItsRuntimeConnectionWhenQuitting(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    return MainProcessStartFixture.startReadyAsync("linux", launcher).then(electron => {
      electron.app.emit("will-quit");

      Assert.isTrue(launcher.connections[0]?.isClosed === true);
    });
  }

  @TestMethod
  public async waitsBeforeReconnectingAfterAConnectionEndsSoonAgainAndStopsWaitingWhenQuitting(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);

    launcher.listener?.onDisconnected(null);
    await Condition.waitAsync(() => MainProcessTests.isReady(electron));
    launcher.listener?.onDisconnected(null);
    await setImmediate();
    const waiting = electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("linux"));
    electron.app.emit("will-quit");
    await setImmediate();

    Assert.areEqual(JSON.stringify({ kind: "Connecting", details: [] }), JSON.stringify(waiting));
    Assert.areEqual(2, launcher.calls.length);
  }

  @TestMethod
  public async logsAWindowWhosePageDoesNotLoad(): Promise<void> {
    const process = new FakeMainProcessEnvironment("win32");
    await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(), new FailingLoadElectron(), new FakeDeviceIdentity(), process);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The window's page ").length > 0);

    const errors = MainProcessStartFixture.readErrors(process, "The window's page ");
    Assert.areEqual(1, errors.length);
    Assert.isTrue(errors[0]?.endsWith(` didn't load: Error: ${FailingLoadWindow.message}`) === true, errors.join("\n"));
  }

  @TestMethod
  public async restoresTheSavedBoundsBeforeShowingTheWindow(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    Assert.areEqual(JSON.stringify(["setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}", "show"]), JSON.stringify(window.calls));
  }

  @TestMethod
  public async keepsTheSavedPositionUnderWaylandWhenTheCompositorMovesTheWindowAndTheWindowsUnderX11(): Promise<void> {
    for (const [platform, expected] of [["wayland", { x: 200, y: 100 }], ["x11", { x: 16, y: 10 }]] as const) {
      const connection = new FakeRuntimeConnection();
      connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
      const electron = new FakeElectron();
      electron.app.switches.set("ozone-platform", platform);
      await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), electron);
      const window = MainProcessStartFixture.firstWindow(electron);
      electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
      await Condition.waitAsync(() => window.isShown);

      window.bounds = { x: 16, y: 10, width: 1000, height: 700 };
      window.change("move");
      await Condition.waitAsync(() => connection.calls.includes("desktop.writeWindowBounds"));

      Assert.areEqual(JSON.stringify({ ...expected, width: 1000, height: 700, maximized: false }),
        JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
    }
  }

  @TestMethod
  @TestData("win32", "Back,Forward")
  @TestData("linux", "")
  public async tellsAWindowOfTheSystemsBackAndForwardWithTheMousesPlaceInItWhereTheSystemSendsThemOnlySo(platform: string, expected: string): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(new FakeRuntimeConnection()));
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.screen.cursor = { x: 420, y: 280 };

    for (const command of ["browser-backward", "volume-up", "browser-forward"])
      window.command(command);

    const pressed = window.webContents.sent.filter(t => t[0] === "desktop:historyPress").map(t => t[1]);
    Assert.areEqual(JSON.stringify(expected.split(",").filter(t => t !== String.empty).map(action => ({ action, x: 0.25, y: 0.25 }))), JSON.stringify(pressed));
  }

  @TestMethod
  public async tellsAWindowOfASwipeBetweenPagesAndOfNoSwipeUpOrDown(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(new FakeRuntimeConnection()));
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.screen.cursor = { x: 740, y: 480 };

    for (const direction of ["left", "up", "down", "right"])
      window.swipe(direction);

    Assert.areEqual(JSON.stringify([{ action: "Back", x: 0.5, y: 0.5 }, { action: "Forward", x: 0.5, y: 0.5 }]),
      JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:historyPress").map(t => t[1])));
  }

  @TestMethod
  public async maximizesAWindowSavedMaximizedAsItShowsItSoItOpensFocused(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: true });
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("darwin"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.calls.includes("show"));

    Assert.areEqual(JSON.stringify(["setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}", "maximize", "show"]), JSON.stringify(window.calls));
  }

  @TestMethod
  public async restoresTheSavedBoundsTheNextTimeTheRuntimeIsReadyWhenTheConnectionEndsDuringTheRead(): Promise<void> {
    const first = new FakeRuntimeConnection();
    first.deferred.set("desktop.readWindowBounds", () => {
      first.isClosed = true;
      return Promise.reject(new ConnectionClosedException());
    });
    const second = new FakeRuntimeConnection();
    second.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const reconnection = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(first, reconnection.promise);
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    launcher.listener?.onDisconnected(null);
    reconnection.resolve(second);
    await Condition.waitAsync(() => window.calls.some(t => t.startsWith("setBounds")));

    Assert.areEqual(JSON.stringify(["show", "setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}"]), JSON.stringify(window.calls));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "The window's saved bounds").length);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "The window's bounds").length);
  }

  @TestMethod
  public async readsTheSavedBoundsAgainTheNextTimeTheRuntimeIsReadyWhenItRefusedToReadThem(): Promise<void> {
    const saved = { x: 200, y: 100, width: 1000, height: 700, maximized: false };
    const first = new FakeRuntimeConnection();
    first.answers.set("desktop.readWindowBounds", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    const second = new FakeRuntimeConnection();
    second.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, saved);
    const reconnection = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(first, reconnection.promise);
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    launcher.listener?.onDisconnected(null);
    reconnection.resolve(second);
    await Condition.waitAsync(() => window.calls.some(t => t.startsWith("setBounds")));

    Assert.areEqual(JSON.stringify(["show", "setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}"]), JSON.stringify(window.calls));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The window's saved bounds could not be restored, so it opens with its default bounds: WindowStateRefusedException").length);
  }

  @TestMethod
  public async keepsWhereThePersonPlacedTheWindowAfterTheRuntimeRefusedToReadItsSavedBounds(): Promise<void> {
    const first = new FakeRuntimeConnection();
    first.answers.set("desktop.readWindowBounds", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    const second = new FakeRuntimeConnection();
    second.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const reconnection = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(first, reconnection.promise);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("move");
    launcher.listener?.onDisconnected(null);
    reconnection.resolve(second);
    await Condition.waitAsync(() => MainProcessTests.countWrites(second) === 1);

    Assert.areEqual(0, MainProcessTests.countWrites(first));
    Assert.isFalse(window.calls.some(t => t.startsWith("setBounds")));
    Assert.areEqual(JSON.stringify({ x: 40, y: 60, width: 900, height: 640, maximized: false }),
      JSON.stringify(second.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async readsTheDeviceIdentityFromTheFolderItIsGivenOrTheOperatingSystemsOne(): Promise<void> {
    const given = new FakeDeviceIdentity();
    const located = new FakeDeviceIdentity();
    const environment = { LOCALAPPDATA: "C:\\Users\\person\\AppData\\Local" };

    const first = new FakeElectron();
    const second = new FakeElectron();

    await MainProcessStartFixture.startAsync(first, new FakeMainProcessEnvironment("win32", ["--device-dir=/devices/this"]), new FakeRuntimeLauncher(), given);
    await MainProcessStartFixture.startAsync(second, new FakeMainProcessEnvironment("win32", [], environment, "C:\\Users\\person"), new FakeRuntimeLauncher(), located);
    await first.app.becomeReadyAsync();
    await second.app.becomeReadyAsync();

    Assert.areEqual(JSON.stringify(["/devices/this"]), JSON.stringify(given.folders));
    Assert.areEqual(JSON.stringify([DeviceFolder.locate("win32", environment, "C:\\Users\\person")]), JSON.stringify(located.folders));
  }

  @TestMethod
  @TestData("win32", "icon-dark.ico")
  @TestData("linux", "icon-dark-512.png")
  @TestData("darwin", null)
  public async handsANotificationTheAppsIconExceptOnMacosWhichShowsItByItself(platform: string, icon: string | null): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.notifications", Response.success("r", { notifications: [], isDoNotDisturb: false, mutedModules: [], sequence: 0 }));
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync(platform, launcher);
    await MainProcessStartFixture.showAsync(electron, platform, MainProcessStartFixture.firstWindow(electron));
    await MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent(platform), "desktop.notifications", {});

    launcher.listener?.onEvent(new Event(ShellEvents.notifications,
      { notifications: [MainProcessTests.wireNotification(1, "Alarm")], quietDevices: [], mutedModules: [], sequence: 1 }));

    const expected = Object.isNull(icon) ? [] : [["icon", MainProcessStartFixture.icon(icon)]];
    Assert.areEqual(JSON.stringify([expected]), JSON.stringify(electron.notifications.created.map(t => Object.entries(t.options).filter(([name]) => name === "icon"))));
  }

  @TestMethod
  public async showsTheOperatingSystemANotificationPostedAfterItsWindowsReadWhileNoWindowIsFocusedAndOpensItInTheWindow(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const early = MainProcessTests.wireNotification(1, "Early");
    connection.answers.set("desktop.notifications", Response.success("r", { notifications: [early], isDoNotDisturb: false, mutedModules: [], sequence: 1 }));
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    const later = TrayFixture.opening(2, "Later");
    await MainProcessStartFixture.showAsync(electron, "linux", window);

    launcher.listener?.onEvent(new Event(ShellEvents.notifications, { notifications: [early], quietDevices: [], mutedModules: [], sequence: 1 }));
    await MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("linux"), "desktop.notifications", {});
    launcher.listener?.onEvent(new Event(ShellEvents.notifications, { notifications: [later, early], quietDevices: [], mutedModules: [], sequence: 2 }));
    window.isFocusedNow = true;
    launcher.listener?.onEvent(new Event(ShellEvents.notifications, { notifications: [MainProcessTests.wireNotification(3, "Focused"), later, early], quietDevices: [], mutedModules: [], sequence: 3 }));
    window.isMinimizedNow = true;
    electron.notifications.created[0]?.click();

    Assert.areEqual("Later", electron.notifications.created.map(t => t.title).join(","));
    Assert.isTrue(String(electron.notifications.created[0]?.options.icon).endsWith("icon-dark-512.png"));
    Assert.areEqual("restore,focus", window.calls.filter(t => t === "restore" || t === "focus").join(","));
    Assert.areEqual(JSON.stringify({ name: "clock.open", arguments: { alarm: "Later" } }), JSON.stringify(await MainProcessTests.takeCommandAsync(electron)));
  }

  @TestMethod
  public async holdsTheOperatingSystemsNotificationsWhileItsWindowReloadsUntilTheWindowReadsAgain(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const alarm = MainProcessTests.wireNotification(1, "Alarm");
    connection.answers.set("desktop.notifications", Response.success("r", { notifications: [alarm], isDoNotDisturb: false, mutedModules: [], sequence: 1 }));
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await MainProcessTests.requestAsync(electron, event, "desktop.notifications", {});
    const reposted = MainProcessTests.wireNotification(2, "Re-posted by the window");

    window.webContents.startLoading();
    launcher.listener?.onEvent(new Event(ShellEvents.notifications, { notifications: [reposted, alarm], quietDevices: [], mutedModules: [], sequence: 2 }));
    const whileLoading = electron.notifications.created.length;
    connection.answers.set("desktop.notifications", Response.success("r", { notifications: [reposted, alarm], isDoNotDisturb: false, mutedModules: [], sequence: 2 }));
    await MainProcessTests.requestAsync(electron, event, "desktop.notifications", {});
    launcher.listener?.onEvent(new Event(ShellEvents.notifications, { notifications: [MainProcessTests.wireNotification(3, "Posted after"), reposted, alarm], quietDevices: [], mutedModules: [], sequence: 3 }));

    Assert.areEqual(0, whileLoading);
    Assert.areEqual("Posted after", electron.notifications.created.map(t => t.title).join(","));
  }

  @TestMethod
  public async keepsShowingTheOperatingSystemsNotificationsWhenAFrameOfItsWindowLoads(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const alarm = MainProcessTests.wireNotification(1, "Alarm");
    connection.answers.set("desktop.notifications", Response.success("r", { notifications: [alarm], isDoNotDisturb: false, mutedModules: [], sequence: 1 }));
    const launcher = new FakeRuntimeLauncher(connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("linux"), "desktop.notifications", {});

    window.webContents.startFrameLoading(false);
    launcher.listener?.onEvent(new Event(ShellEvents.notifications, { notifications: [MainProcessTests.wireNotification(2, "Posted"), alarm], quietDevices: [], mutedModules: [], sequence: 2 }));

    Assert.areEqual("Posted", electron.notifications.created.map(t => t.title).join(","));
  }

  @TestMethod
  public async showsTheOperatingSystemNothingWithoutAWindowReadForAKnownDeviceOrAfterTheRuntimeLeaves(): Promise<void> {
    const first = new FakeRuntimeConnection();
    first.answers.set("desktop.notifications", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    const second = new FakeRuntimeConnection();
    let reconnect: (connection: FakeRuntimeConnection) => void = () => undefined;
    const launcher = new FakeRuntimeLauncher(first, new Promise<FakeRuntimeConnection>(resolve => {
      reconnect = resolve;
    }));
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const unidentified = new FakeDeviceIdentity();
    unidentified.failure = new Error("The identity file is not JSON.");
    const lostLauncher = new FakeRuntimeLauncher(new FakeRuntimeConnection());
    const lost = await MainProcessStartFixture.startReadyAsync("linux", lostLauncher, new FakeElectron(), unidentified);
    const event = MainProcessStartFixture.trustedEvent("linux");
    const posted = new Event(ShellEvents.notifications, { notifications: [MainProcessTests.wireNotification(1, "Alarm")], quietDevices: [], mutedModules: [], sequence: 1 });

    await MainProcessTests.requestAsync(electron, event, "desktop.notifications", {});
    await MainProcessTests.requestAsync(lost, event, "desktop.notifications", {});
    launcher.listener?.onEvent(posted);
    lostLauncher.listener?.onEvent(posted);
    first.answers.set("desktop.notifications", Response.success("r", { notifications: [] }));
    await MainProcessTests.requestAsync(electron, event, "desktop.notifications", {});
    first.answers.set("desktop.notifications", Response.success("r", { notifications: [], isDoNotDisturb: false, mutedModules: [], sequence: 1 }));
    await MainProcessTests.requestAsync(electron, event, "desktop.notifications", {});
    launcher.listener?.onDisconnected(null);
    reconnect(second);
    await Condition.waitAsync(() => launcher.connections.length === 2 && MainProcessTests.isReady(electron));
    launcher.listener?.onEvent(posted);

    Assert.areEqual("0,0", [electron.notifications.created.length, lost.notifications.created.length].join(","));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The notifications could not be read, so the operating system shows none until the window reads them again: ").length);
  }

  @TestMethod
  public async showsAWindowWhoseRuntimeIsSlowToStartAndRestoresItsBoundsOnceReady(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    let arrive: (connection: FakeRuntimeConnection) => void = () => undefined;
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new Promise(resolve => {
        arrive = resolve;
      })));
      const window = MainProcessStartFixture.firstWindow(electron);

      electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
      await setImmediate();
      mock.timers.tick(1_999);
      await setImmediate();
      const isShownBeforeTheWait = window.isShown;
      mock.timers.tick(1);
      await Condition.waitAsync(() => window.isShown);
      arrive(connection);
      await Condition.waitAsync(() => window.calls.length > 1);

      Assert.isFalse(isShownBeforeTheWait);
      Assert.areEqual(JSON.stringify(["show", "setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}"]), JSON.stringify(window.calls));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async opensAtTheBoundsKeptOnThisDeviceAndShowsOnceItPaintsWithoutWaitingForOrMovingWithTheRuntime(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const files = new FakeDeviceFiles();
    files.windowState.kept = { x: 300, y: 150, width: 900, height: 600, maximized: false };
    let arrive: (connection: FakeRuntimeConnection) => void = () => undefined;
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new Promise(resolve => {
      arrive = resolve;
    })), undefined, undefined, undefined, files);
    const window = MainProcessStartFixture.firstWindow(electron);

    MainProcessTests.paint(electron, "linux", window);
    await Condition.waitAsync(() => window.isShown);
    const callsAtShow = JSON.stringify(window.calls);
    arrive(connection);
    await Condition.waitAsync(() => connection.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(JSON.stringify([900, 600]), JSON.stringify([window.options.width, window.options.height]));
    Assert.areEqual(JSON.stringify(["setBounds {\"x\":300,\"y\":150,\"width\":900,\"height\":600}", "show"]), callsAtShow);
    Assert.areEqual(callsAtShow, JSON.stringify(window.calls));
    Assert.isFalse(connection.calls.includes("desktop.readWindowBounds"));
    Assert.areEqual(
      JSON.stringify({ x: 300, y: 150, width: 900, height: 600, maximized: false }),
      JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async opensMaximizedAsKeptOnThisDeviceAndGivesTheRuntimeThoseBoundsInsteadOfItsOwn(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const files = new FakeDeviceFiles();
    files.windowState.kept = { x: 300, y: 150, width: 900, height: 600, maximized: true };
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    const window = MainProcessStartFixture.firstWindow(electron);

    MainProcessTests.paint(electron, "darwin", window);
    await Condition.waitAsync(() => window.isShown && connection.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(JSON.stringify(["setBounds {\"x\":300,\"y\":150,\"width\":900,\"height\":600}", "maximize", "show"]), JSON.stringify(window.calls));
    Assert.isFalse(connection.calls.includes("desktop.readWindowBounds"));
    Assert.areEqual(
      JSON.stringify({ x: 300, y: 150, width: 900, height: 600, maximized: true }),
      JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async keepsBoundsMovedBeforeTheRuntimeConnectsOnThisDevice(): Promise<void> {
    const files = new FakeDeviceFiles();
    files.windowState.kept = { x: 300, y: 150, width: 900, height: 600, maximized: false };
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new Promise<FakeRuntimeConnection>(() => undefined)),
      undefined, undefined, undefined, files);
    const window = MainProcessStartFixture.firstWindow(electron);
    MainProcessTests.paint(electron, "linux", window);
    await Condition.waitAsync(() => window.isShown);

    window.bounds = { x: 40, y: 60, width: 1000, height: 640 };
    window.change("move");
    await Condition.waitAsync(() => files.windowState.writes.length > 0);

    Assert.areEqual(JSON.stringify([{ x: 40, y: 60, width: 1000, height: 640, maximized: false }]), JSON.stringify(files.windowState.writes));
  }

  @TestMethod
  public async logsBoundsKeptOnThisDeviceThatCannotBeReadAndWaitsForTheRuntimesBounds(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const files = new FakeDeviceFiles();
    files.windowState.readFailure = new Error("The disk is gone.");
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    const window = MainProcessStartFixture.firstWindow(electron);

    MainProcessTests.paint(electron, "linux", window);
    await Condition.waitAsync(() => window.isShown);

    Assert.areEqual(JSON.stringify(["setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}", "show"]), JSON.stringify(window.calls));
    Assert.areEqual(JSON.stringify(["The window's bounds kept on this device could not be read, so it waits for the runtime's: Error: The disk is gone."]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The window's bounds kept on this device")));
  }

  @TestMethod
  public async keepsTheRuntimesBoundsOnThisDeviceToo(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const files = new FakeDeviceFiles();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);

    window.bounds = { x: 40, y: 60, width: 1000, height: 640 };
    window.change("move");
    await Condition.waitAsync(() => files.windowState.writes.length > 1 && connection.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(JSON.stringify([{ x: 200, y: 100, width: 1000, height: 700, maximized: false }, { x: 40, y: 60, width: 1000, height: 640, maximized: false }]),
      JSON.stringify(files.windowState.writes));
  }

  @TestMethod
  public async keepsAndSavesWhereThePersonPlacedAWindowShownBeforeTheRuntimeWasReady(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    let arrive: (connection: FakeRuntimeConnection) => void = () => undefined;
    const electron = await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(new Promise(resolve => {
      arrive = resolve;
    })));
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("win32"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("will-move");
    arrive(connection);
    await Condition.waitAsync(() => connection.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(JSON.stringify(["show"]), JSON.stringify(window.calls));
    Assert.areEqual(
      JSON.stringify({ x: 40, y: 60, width: 900, height: 640, maximized: false }),
      JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async logsWhereThePersonPlacedAWindowShownBeforeTheRuntimeWasReadyWhenTheRuntimeRefusesIt(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.writeWindowBounds", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    let arrive: (connection: FakeRuntimeConnection) => void = () => undefined;
    const process = new FakeMainProcessEnvironment("win32");
    const files = new FakeDeviceFiles();
    files.windowState.kept = { x: 300, y: 150, width: 900, height: 600, maximized: false };
    const electron = await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(new Promise(resolve => {
      arrive = resolve;
    })), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("win32"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("will-move");
    arrive(connection);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The window's bounds").length > 0);

    Assert.areEqual(JSON.stringify(["The window's bounds could not be saved: WindowStateRefusedException: The runtime refused desktop.writeWindowBounds: The database is busy."]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The window's bounds")));
  }

  @TestMethod
  public async writesWhereThePersonPlacedAWindowToTheNextConnectionWhenTheFirstClosesDuringTheRestore(): Promise<void> {
    const first = new FakeRuntimeConnection();
    first.deferred.set("desktop.writeWindowBounds", () => {
      first.isClosed = true;
      return Promise.reject(new ConnectionClosedException());
    });
    const second = new FakeRuntimeConnection();
    second.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    const connections = [Promise.withResolvers<FakeRuntimeConnection>(), Promise.withResolvers<FakeRuntimeConnection>()];
    const launcher = new FakeRuntimeLauncher(...connections.map(t => t.promise));
    const process = new FakeMainProcessEnvironment("win32");
    const electron = await MainProcessStartFixture.startReadyAsync("win32", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("win32"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("will-move");
    connections[0]?.resolve(first);
    await Condition.waitAsync(() => first.calls.includes("desktop.writeWindowBounds"));
    await setImmediate();
    launcher.listener?.onDisconnected(null);
    connections[1]?.resolve(second);
    await Condition.waitAsync(() => second.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(JSON.stringify(["show"]), JSON.stringify(window.calls));
    Assert.isFalse(second.calls.includes("desktop.readWindowBounds"));
    Assert.areEqual(
      JSON.stringify({ x: 40, y: 60, width: 900, height: 640, maximized: false }),
      JSON.stringify(second.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "The window's saved bounds").length);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "The window's bounds").length);
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async restoresTheSavedBoundsOfAWindowMovedBeforeTheRuntimeWasReadyWhereTheSystemAlsoMovesIt(platform: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: false });
    let arrive: (connection: FakeRuntimeConnection) => void = () => undefined;
    const electron = await MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(new Promise(resolve => {
      arrive = resolve;
    })));
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent(platform), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    window.change("will-move");
    arrive(connection);
    await Condition.waitAsync(() => window.calls.some(t => t.startsWith("setBounds")));

    Assert.areEqual(0, connection.calls.filter(t => t === "desktop.writeWindowBounds").length);
  }

  @TestMethod
  public async recordsBoundsLostWhenAWindowMovedBeforeTheRuntimeWasReadyClosesFirst(): Promise<void> {
    const process = new FakeMainProcessEnvironment("win32");
    const electron = await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(new Promise<FakeRuntimeConnection>(() => undefined)), new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("win32"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("will-move");

    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "win32", window, 1);
    await Condition.waitAsync(() => window.isGone);

    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The window closed without saving its bounds, because the runtime could not be reached").length);
  }

  @TestMethod
  public async savesTheBoundsBeforeTheWindowCloses(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    await Condition.waitAsync(() => connection.calls.length > 0);
    window.bounds = { x: 300, y: 150, width: 1100, height: 750 };

    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => window.isGone);

    Assert.areEqual(
      JSON.stringify({ x: 300, y: 150, width: 1100, height: 750, maximized: false }),
      JSON.stringify(connection.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async stopsClosingAWindowThatIsGoneWhileItsBoundsAreSaved(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    await Condition.waitAsync(() => connection.calls.length > 0);
    window.calls.length = 0;
    connection.onCall = () => {
      if (connection.calls.at(-1) === "desktop.writeWindowBounds")
        window.destroy();
    };

    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => window.isGone);
    await setImmediate();

    Assert.areEqual(JSON.stringify(["close"]), JSON.stringify(window.calls));
  }

  @TestMethod
  public async closesEvenWhenTheBoundsCannotBeSaved(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    await Condition.waitAsync(() => connection.calls.length > 0);
    connection.isFailing = true;

    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => window.isGone);

    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The window's bounds could not be saved: WindowStateRefusedException: The runtime refused desktop.writeWindowBounds").length);
  }

  @TestMethod
  public async showsTheWindowWithItsDefaultBoundsWhenTheSavedOnesCannotBeUsed(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { width: 10 });
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    Assert.areEqual(JSON.stringify(["show"]), JSON.stringify(window.calls));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The window's saved bounds could not be restored, so it opens with its default bounds:").length);
  }

  @TestMethod
  public async showsTheWindowWithoutKeepingBoundsWhenTheDeviceHasNoIdentity(): Promise<void> {
    const device = new FakeDeviceIdentity();
    device.failure = new Error("The identity file is not JSON.");
    const connection = new FakeRuntimeConnection();
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), device, process);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    Assert.areEqual("desktop.agentControl,desktop.readSetting", connection.calls.filter(t => !t.startsWith("desktop.app") && !["desktop.awake", "desktop.launcherEntries", "desktop.mainWindowChanged", "desktop.readWebViewBlockedPorts", "desktop.webViewPortsBlocked", "desktop.windowKeys"].includes(t)).join(","));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "This device's identity could not be read, so window bounds are not kept:").length);
  }

  @TestMethod
  public async showsARefusalAtOnceAndRestoresTheBoundsOnceTheRuntimeIsReady(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`, { x: 200, y: 100, width: 1000, height: 700, maximized: true });
    const launcher = new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old")), connection);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);
    await electron.ipcMain.invoke("desktop:startupAction", MainProcessStartFixture.trustedEvent("linux"), "moveAside");
    await Condition.waitAsync(() => window.calls.includes("maximize"));

    Assert.areEqual(JSON.stringify(["show", "setBounds {\"x\":200,\"y\":100,\"width\":1000,\"height\":700}", "maximize"]), JSON.stringify(window.calls));
  }

  @TestMethod
  public async showsTheFolderThatCannotBeKeptPrivateInTheSystemsFileManager(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new KeyFolderNotPrivateException("/data", "its rights stayed 777", false)));

    await electron.ipcMain.invoke("desktop:startupAction", MainProcessStartFixture.trustedEvent("linux"), "showFolder");

    Assert.areEqual("/data", electron.shell.shownFiles.join());
  }

  @TestMethod
  public async writesBoundsMovedWhileTheRuntimeWasGoneOnceItIsReadyAgain(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const second = new FakeRuntimeConnection();
    let reconnect: (connection: FakeRuntimeConnection) => void = () => undefined;
    const launcher = new FakeRuntimeLauncher(first, new Promise<FakeRuntimeConnection>(resolve => {
      reconnect = resolve;
    }));
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown && first.calls.includes("desktop.readWindowBounds"));

    launcher.listener?.onDisconnected(null);
    const readsBeforeTheMove = window.boundsReads;
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("move");
    await Condition.waitAsync(() => window.boundsReads > readsBeforeTheMove);
    const writesWhileGone = [...first.calls, ...second.calls].filter(t => t === "desktop.writeWindowBounds").length;
    reconnect(second);
    await Condition.waitAsync(() => second.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(0, writesWhileGone);
    Assert.areEqual(JSON.stringify({ x: 40, y: 60, width: 900, height: 640, maximized: false }), JSON.stringify(second.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "The window's bounds").length);
  }

  @TestMethod
  public async keepsBoundsWhoseConnectionClosesAsItBecomesReadyForTheNextConnection(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const second = new FakeRuntimeConnection();
    const third = new FakeRuntimeConnection();
    second.deferred.set("desktop.writeWindowBounds", () => {
      second.isClosed = true;
      return Promise.reject(new ConnectionClosedException());
    });
    const reconnections = [Promise.withResolvers<FakeRuntimeConnection>(), Promise.withResolvers<FakeRuntimeConnection>()];
    const launcher = new FakeRuntimeLauncher(first, ...reconnections.map(t => t.promise));
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown && first.calls.includes("desktop.readWindowBounds"));

    launcher.listener?.onDisconnected(null);
    const readsBeforeTheMove = window.boundsReads;
    window.bounds = { x: 40, y: 60, width: 900, height: 640 };
    window.change("move");
    await Condition.waitAsync(() => window.boundsReads > readsBeforeTheMove);
    reconnections[0]?.resolve(second);
    await Condition.waitAsync(() => second.calls.includes("desktop.writeWindowBounds"));
    await setImmediate();
    launcher.listener?.onDisconnected(null);
    reconnections[1]?.resolve(third);
    await Condition.waitAsync(() => third.calls.includes("desktop.writeWindowBounds"));

    Assert.areEqual(JSON.stringify({ x: 40, y: 60, width: 900, height: 640, maximized: false }), JSON.stringify(third.states.get(`writeWindowBounds:${FakeDeviceIdentity.ID}:main`)));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "The window's bounds").length);
  }

  @TestMethod
  public async reportsBoundsTheRuntimeRefusesOnceItIsReadyAgain(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const second = new FakeRuntimeConnection();
    second.isFailing = true;
    let reconnect: (connection: FakeRuntimeConnection) => void = () => undefined;
    const launcher = new FakeRuntimeLauncher(first, new Promise<FakeRuntimeConnection>(resolve => {
      reconnect = resolve;
    }));
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown && first.calls.includes("desktop.readWindowBounds"));

    launcher.listener?.onDisconnected(null);
    const readsBeforeTheMove = window.boundsReads;
    window.change("move");
    await Condition.waitAsync(() => window.boundsReads > readsBeforeTheMove);
    reconnect(second);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The window's bounds").length > 0);

    Assert.areEqual(JSON.stringify(["The window's bounds could not be saved: WindowStateRefusedException: The runtime refused desktop.writeWindowBounds: The database is busy."]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The window's bounds")));
  }

  @TestMethod
  public async copiesAPackagedMacAppIntoItsInstallFolderAndStartsNothingElseKeepingTheOldCopyForItsRelaunch(): Promise<void> {
    const name = ProductInfo.current.name;
    const program = `/Applications/${name}.app/Contents/MacOS/${name}`;
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("darwin", [program]);
    process.execPath = program;
    const files = new ExistingFiles([]);
    process.files = files;
    const launcher = new FakeRuntimeLauncher();

    const starting = MainProcessStartFixture.startAsync(electron, process, launcher);
    for (let copied = 0; copied < 2; copied++) {
      await Condition.waitAsync(() => process.programs.waiting > 0);
      await process.programs.answerAsync(String.empty);
    }
    await electron.app.becomeReadyAsync();
    const settings = await starting;

    Assert.areEqual("Noldova", ProductInfo.current.installFolder);
    Assert.areEqual(0, settings.length);
    Assert.areEqual(2, process.programs.runs.length);
    Assert.areEqual(`/Applications/Noldova/.${process.processId}-${name}.app -> /Applications/Noldova/${name}.app`, files.renames.join());
    Assert.areEqual(`relaunch /Applications/Noldova/${name}.app/Contents/MacOS/${name} []`, electron.app.calls.find(t => t.startsWith("relaunch")));
    Assert.areEqual(0, electron.shell.trashed.length);
  }

  @TestMethod
  public async trashesTheOldCopyOnceStartedFromTheInstallFolderAndStartsTheRuntime(): Promise<void> {
    const name = ProductInfo.current.name;
    const program = `/Applications/Noldova/${name}.app/Contents/MacOS/${name}`;
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("darwin", [program]);
    process.execPath = program;
    const files = new ExistingFiles([`/Applications/${name}.app`, `/Applications/Noldova/${name}.app`]);
    process.files = files;
    const launcher = new FakeRuntimeLauncher();

    const starting = MainProcessStartFixture.startAsync(electron, process, launcher);
    for (const read of ["com.noldova.sample", "com.noldova.sample", "1.2.3", "1.2.3"]) {
      await Condition.waitAsync(() => process.programs.waiting > 0);
      await process.programs.answerAsync(read);
    }
    await electron.app.becomeReadyAsync();
    const settings = await starting;

    Assert.areEqual(1, settings.length);
    Assert.areEqual(4, process.programs.runs.length);
    Assert.areEqual(`/Applications/${name}.app`, electron.shell.trashed.join());
    Assert.areEqual(0, files.renames.length);
    Assert.isUndefined(electron.app.calls.find(t => t.startsWith("relaunch") || t.startsWith("exit")));
  }

  @TestMethod
  @TestData(true, false, true)
  @TestData(false, false, false)
  @TestData(true, true, false)
  public async checksAFeedOffThisMachineOnlyFromAPackagedBuildAndLogsTheRefusedFeedsHost(isPackaged: boolean, isDefaultApp: boolean, isChecked: boolean): Promise<void> {
    const created: string[] = [];
    const process = new FakeMainProcessEnvironment("linux");
    process.isDefaultApp = isDefaultApp;

    await MainProcessStartFixture.startAsync(new FakeElectron(true, isPackaged), process, new FakeRuntimeLauncher(), new FakeDeviceIdentity(), new FakeDeviceFiles(), new FakePathCommand(), [],
      () => Promise.resolve(true), (_, feed) => {
        created.push(feed);
        return null;
      }, undefined, undefined, undefined, "https://updates.example.com/desktop/");

    Assert.areEqual(JSON.stringify(isChecked ? ["https://updates.example.com/desktop/"] : []), JSON.stringify(created));
    Assert.areEqual(isChecked ? 0 : 1, MainProcessStartFixture.readErrors(process,
      "This development build doesn't check for updates at updates.example.com; a build that isn't packaged checks only a feed on this machine.").length);
  }

  @TestMethod
  public async checksAFeedOnThisMachineFromABuildThatIsNotPackaged(): Promise<void> {
    const created: string[] = [];

    await MainProcessStartFixture.startAsync(new FakeElectron(true, false), new FakeMainProcessEnvironment("linux"), new FakeRuntimeLauncher(), new FakeDeviceIdentity(), new FakeDeviceFiles(), new FakePathCommand(), [],
      () => Promise.resolve(true), (_, feed) => {
        created.push(feed);
        return null;
      });

    Assert.areEqual(JSON.stringify([MainProcessStartFixture.LOCAL_FEED]), JSON.stringify(created));
  }

  @TestMethod
  public async createsNoUpdaterForABuildThatNamesNoFeed(): Promise<void> {
    const created: string[] = [];

    await MainProcessStartFixture.startAsync(new FakeElectron(true, true), new FakeMainProcessEnvironment("linux"), new FakeRuntimeLauncher(), new FakeDeviceIdentity(), new FakeDeviceFiles(), new FakePathCommand(), [],
      () => Promise.resolve(true), (_, feed) => {
        created.push(feed);
        return null;
      }, undefined, undefined, undefined, null);

    Assert.areEqual(0, created.length);
  }

  @TestMethod
  public async startsWithItsUpdatesFailedAndTheReasonLoggedWhenItsUpdaterCannotBeCreated(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux");
    await MainProcessStartFixture.startAsync(electron, process, new FakeRuntimeLauncher(), new FakeDeviceIdentity(), new FakeDeviceFiles(), new FakePathCommand(), [], () => Promise.resolve(true), () => {
      throw new Error("ERR_UPDATER_INVALID_VERSION: App version is not a valid semver version: \"0.0\"");
    });
    await MainProcessStartFixture.openAsync(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux");

    const state = electron.ipcMain.invoke("desktop:readUpdate", trusted);
    const acted = electron.ipcMain.invoke("desktop:updateAction", trusted, "Check");

    Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: null, reason: "Noldova Desktop Sample couldn't start checking for updates.", mustMove: false }), JSON.stringify(state));
    Assert.areEqual(false, acted);
    Assert.areEqual(1, electron.windows.length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process,
      "The updater could not be created, so this main process doesn't check for updates: Error: ERR_UPDATER_INVALID_VERSION: App version is not a valid semver version: \"0.0\"").length);
  }

  @TestMethod
  public async writesAnErrorItsMainProcessDoesNotCatchToItsLogRedactedAndOffersTheLogFolderInItsOwnBox(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      electron.dialog.answers.push(1);
      await MainProcessStartFixture.startAsync(electron, process);

      for (const listener of process.exceptionListeners)
        listener(new Error(`The pipe at ${process.homeFolder}/noldova-desktop/runtime.sock broke.`));
      for (const listener of process.rejectionListeners)
        listener(new Error("A request was left unhandled."));
      await electron.app.becomeReadyAsync();
      await Condition.waitAsync(() => electron.dialog.boxes.length === 2);

      Assert.areEqual(JSON.stringify([1, 1]), JSON.stringify([process.exceptionListeners.length, process.rejectionListeners.length]));
      Assert.isTrue(process.errors.includes("The main process's main process failed with an uncaught exception: Error: The pipe at ~/noldova-desktop/runtime.sock broke.\n    at "), process.errors);
      Assert.isTrue(process.errors.includes("The main process's main process failed with an unhandled rejection: Error: A request was left unhandled.\n    at "), process.errors);
      Assert.isTrue(process.errors.includes("main-process.test"), "the log keeps the error's stack");
      Assert.areEqual(JSON.stringify([null, null]), JSON.stringify(electron.dialog.boxes.map(t => t.windowId)));
      Assert.areEqual(JSON.stringify([join(data, "logs")]), JSON.stringify(electron.shell.opened));
      electron.dialog.pendingBoxes[0]?.({ response: MainProcessTests.QUIT_ANSWER, checkboxChecked: false });
      await MainProcessTests.exitAsync(electron, process);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async stopsItsTrayHostMonitorWhenItQuitsAfterAMainProcessFailure(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      electron.dialog.answers.push(2);
      await MainProcessStartFixture.startAsync(electron, process);
      await electron.app.becomeReadyAsync();
      await Condition.waitAsync(() => process.programs.starts.length === 1);

      for (const listener of process.exceptionListeners)
        listener(new Error("The pipe broke."));
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      Assert.areEqual(1, process.programs.stops);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async asksTheLinuxDesktopForItsLookAgainWhenItsMonitorEndsAndStopsTheRestWhenItQuits(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    process.programs.answers = (_, programArguments) => Promise.resolve(programArguments.includes(MainProcessTests.LOOK) ? "(<<uint32 1>>,)\n" : "(<false>,)\n");
    const files = new FakeDeviceFiles();
    files.appearance.kept = { "desktop.mode": "Light" };
    const electron = await MainProcessStartFixture.startReadyAsync("linux", undefined, undefined, undefined, process, files);
    const asked = (): number => process.programs.runs.filter(t => t.programArguments.includes(MainProcessTests.LOOK)).length;
    await Condition.waitAsync(() => asked() === 1);

    process.programs.exit(process.programs.starts.findIndex(t => t.programArguments.includes(MainProcessTests.PORTAL)));
    await Condition.waitAsync(() => asked() === 2);
    electron.app.emit("will-quit");

    Assert.areEqual("light", electron.theme.themeSource);
    Assert.areEqual(2, process.programs.starts.length);
    Assert.areEqual(1, process.programs.stops);
  }

  @TestMethod
  public async exitsAfterAMainProcessFailureOnlyOnceItsLogNoLongerHoldsItsFileOpen(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      using closes = new HeldCloseFixture(data);
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);
      await Condition.waitAsync(() => existsSync(join(data, "logs", "main.log")));
      electron.dialog.answers.push(MainProcessTests.QUIT_ANSWER);
      closes.holdNext();
      let openAtExit = -1;
      electron.app.exiting = () => {
        openAtExit = closes.openCount;
      };

      for (const listener of process.exceptionListeners)
        listener(new Error("The pipe broke."));
      await closes.heldAsync();
      await Condition.waitAsync(() => process.errors.includes(" chose Quit."));
      const hasExitedWhileOpen = electron.app.calls.includes("exit 0");
      closes.release();
      await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

      Assert.isFalse(hasExitedWhileOpen);
      Assert.areEqual(0, openAtExit);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async namesTheDataFolderItCannotUseOnStandardErrorAndInTheBoxAndOffersToRestartOrQuit(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("linux", ["/opt/noldova-desktop/noldova-desktop", "--data-dir=/var/locked/noldova-desktop"]);
    const cause = new TypeError("Failed to set path");
    electron.app.pathFailure = cause;
    electron.dialog.answers.push(1);

    const failure = await Assert.throwsAsync(() => MainProcessStartFixture.startAsync(electron, process), UnusableFolderException);
    for (const listener of process.exceptionListeners)
      listener(failure);
    await electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => electron.app.calls.includes("exit 0"));

    const message = `Noldova Desktop Sample cannot use the data folder ${resolve("/var/locked/noldova-desktop")}: TypeError: Failed to set path`;
    Assert.areEqual(message, failure.message);
    Assert.areEqual(cause, failure.cause);
    Assert.isTrue(process.errors.includes(`The main process's main process failed with an uncaught exception: UnusableFolderException: ${message}`), process.errors);
    Assert.areEqual(JSON.stringify([`${message}\n\nThis happened while Noldova Desktop Sample was starting. Restart Noldova Desktop Sample to try again.`]), JSON.stringify(electron.dialog.boxes.map(t => t.options.detail)));
    Assert.areEqual(JSON.stringify([["Restart Noldova Desktop Sample", "Quit"]]), JSON.stringify(electron.dialog.boxes.map(t => t.options.buttons)));
    Assert.areEqual(JSON.stringify(["setName Noldova Desktop Sample", "exit 0"]), JSON.stringify(electron.app.calls));
  }

  @TestMethod
  public async startsItsLogOnceARuntimeOwnsTheDataDirectoryAndNeverInDataFromBeforeTheShell(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const owned = join(data, "owned");
      const refused = join(data, "refused");
      await mkdir(owned);
      await mkdir(refused);
      const ownedProcess = new FakeMainProcessEnvironment("linux", [`--data-dir=${owned}`]);
      const refusedProcess = new FakeMainProcessEnvironment("linux", [`--data-dir=${refused}`]);
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), ownedProcess);
      const refusal = new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData(refused)));
      const refusedElectron = await MainProcessStartFixture.startReadyAsync("linux", refusal, new FakeElectron(), new FakeDeviceIdentity(), refusedProcess);

      electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), { background: "red" });
      refusedElectron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent("linux"), { background: "red" });
      await Condition.waitAsync(() => MainProcessStartFixture.firstWindow(refusedElectron).isShown);
      const log = join(owned, "logs", "main.log");
      await Condition.waitAsync(() => existsSync(log) && readFileSync(log, "utf8").includes(" The window reported"));

      const lines = (await readFile(log, "utf8")).trimEnd().split("\n");
      Assert.areEqual(1, lines.length);
      Assert.isTrue(/^\d{4}-\d\d-\d\dT[\d:.]+Z The window reported an appearance that is not valid/.test(lines[0] ?? String.empty));
      Assert.isFalse(existsSync(join(refused, "logs")));
      Assert.areEqual(1, MainProcessStartFixture.readErrors(refusedProcess, "The window reported").length);
      await MainProcessTests.exitAsync(electron, ownedProcess);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async quitsOrOpensTheLogFolderAsThePersonChoosesForAWindowWhosePageStops(): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const quitting = new FakeElectron();
      quitting.dialog.answers.push(1);
      const looping = new FakeElectron();
      looping.dialog.answers.push(0, 0);
      await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), quitting);
      const loopingProcess = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), looping, new FakeDeviceIdentity(), loopingProcess);

      MainProcessStartFixture.firstWindow(quitting).webContents.crashed = true;
      MainProcessStartFixture.firstWindow(quitting).webContents.goAway("crashed", 5);
      MainProcessStartFixture.firstWindow(looping).webContents.goAway("crashed", 5);
      await Condition.waitAsync(() => MainProcessStartFixture.firstWindow(looping).webContents.calls.includes("reload"));
      MainProcessStartFixture.firstWindow(looping).webContents.goAway("crashed", 5);
      await Condition.waitAsync(() => looping.shell.opened.length === 1 && quitting.app.calls.includes("quit"));

      Assert.areEqual(1, quitting.app.calls.filter(t => t === "quit").length);
      Assert.areEqual(JSON.stringify([join(data, "logs")]), JSON.stringify(looping.shell.opened));
      Assert.areEqual(0, looping.app.calls.filter(t => t === "quit").length);
      await MainProcessTests.exitAsync(looping, loopingProcess);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async registersTheSharedFileAndWindowPageSchemesBeforeTheAppIsReady(): Promise<void> {
    const electron = new FakeElectron();

    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment(globalThis.process.platform));

    Assert.areEqual("[{\"scheme\":\"desktop-file\",\"privileges\":{\"standard\":true,\"secure\":true,\"supportFetchAPI\":true,\"corsEnabled\":true}},"
      + "{\"scheme\":\"desktop-window\",\"privileges\":{\"standard\":true,\"secure\":true,\"supportFetchAPI\":true,\"codeCache\":true}}]", JSON.stringify(electron.protocol.schemes));
    Assert.areEqual(0, electron.windows.length);
  }

  @TestMethod
  public async reportsTheAppsWindowsAndShortcutsAsTheRuntimeBecomesReadyAndAsTheyChange(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    await fixture.startAsync();
    const window = MainProcessStartFixture.firstWindow(fixture.electron);
    const trusted = MainProcessStartFixture.trustedEvent("darwin", window.id);
    await Condition.waitAsync(() => MainProcessTests.windowCount(fixture.connection) === 1);
    const ready = [MainProcessTests.last(fixture.connection, MainProcessTests.WINDOWS), MainProcessTests.last(fixture.connection, MainProcessTests.SHORTCUTS)];

    fixture.electron.ipcMain.send("desktop:appShortcuts", trusted, { shortcuts: [{ key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: true }] });
    fixture.electron.ipcMain.send("desktop:appShortcuts", { sender: { id: window.id }, senderFrame: null }, { shortcuts: [{ key: "Mod+K", command: "notes.find", isGlobal: false }] });
    fixture.send("settingsChanged", { name: "desktop.keyBindings", value: { "desktop.stopAgentControl": "Ctrl+Alt+F12" }, isSet: true });
    const changed = MainProcessTests.last(fixture.connection, MainProcessTests.SHORTCUTS);
    window.destroy();
    await Condition.waitAsync(() => MainProcessTests.windowCount(fixture.connection) === 0);

    Assert.areEqual(JSON.stringify([
      { windows: [{ handle: window.id * 1000, processId: 1000 }] },
      { shortcuts: [{ key: "Ctrl+Shift+Period", command: "desktop.stopAgentControl", isGlobal: true }, ...MainProcessTests.MAC_KEYS] }
    ]), JSON.stringify(ready));
    Assert.areEqual(JSON.stringify({ shortcuts: [
      { key: "Ctrl+Alt+F12", command: "desktop.stopAgentControl", isGlobal: true },
      { key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: false },
      ...MainProcessTests.MAC_KEYS
    ] }), JSON.stringify(changed));
    Assert.areEqual(JSON.stringify({ shortcuts: [{ key: "Ctrl+Alt+F12", command: "desktop.stopAgentControl", isGlobal: true }, ...MainProcessTests.MAC_KEYS] }),
      JSON.stringify(MainProcessTests.last(fixture.connection, MainProcessTests.SHORTCUTS)));
  }

  @TestMethod
  @TestData("wayland", false)
  @TestData("x11", true)
  public async listsAWindowWithoutAHandleUnderWaylandAndItsX11WindowOtherwise(ozonePlatform: string, hasHandle: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = new FakeElectron();
    electron.app.switches.set("ozone-platform", ozonePlatform);
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), electron);
    const window = MainProcessStartFixture.firstWindow(electron);

    await Condition.waitAsync(() => MainProcessTests.windowCount(connection) === 1);

    Assert.areEqual(JSON.stringify({ windows: [{ handle: hasHandle ? window.id * 1000 : null, processId: 1000 }] }),
      JSON.stringify(MainProcessTests.last(connection, MainProcessTests.WINDOWS)));
    Assert.areEqual(hasHandle ? 1 : 0, window.mediaSourceReads);
    Assert.areEqual(JSON.stringify({ shortcuts: [{ key: "Ctrl+Shift+Period", command: "desktop.stopAgentControl", isGlobal: true }] }),
      JSON.stringify(MainProcessTests.last(connection, MainProcessTests.SHORTCUTS)));
  }

  @TestMethod
  public async listsNoStopKeyInAnAppWithoutAgentControl(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, undefined, undefined, undefined, undefined, false);
    const window = MainProcessStartFixture.firstWindow(electron);

    electron.ipcMain.send("desktop:appShortcuts", MainProcessStartFixture.trustedEvent("win32", window.id), { shortcuts: [{ key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: false }] });
    await Condition.waitAsync(() => String(JSON.stringify(MainProcessTests.last(connection, MainProcessTests.SHORTCUTS))).includes("Mod+B"));

    Assert.areEqual(JSON.stringify({ shortcuts: [{ key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: false }] }), JSON.stringify(MainProcessTests.last(connection, MainProcessTests.SHORTCUTS)));
  }

  @TestMethod
  public async sendsBothListsAgainToTheNextRuntimeConnection(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const second = new FakeRuntimeConnection();
    const reconnection = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(first, reconnection.promise);
    const electron = await MainProcessStartFixture.startReadyAsync("win32", launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:appShortcuts", MainProcessStartFixture.trustedEvent("win32", window.id), { shortcuts: [{ key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: false }] });
    await Condition.waitAsync(() => MainProcessTests.windowCount(first) === 1);

    launcher.listener?.onDisconnected(null);
    reconnection.resolve(second);
    await Condition.waitAsync(() => second.calls.includes(MainProcessTests.SHORTCUTS));

    Assert.areEqual(JSON.stringify(MainProcessTests.last(first, MainProcessTests.WINDOWS)), JSON.stringify(MainProcessTests.last(second, MainProcessTests.WINDOWS)));
    Assert.areEqual(JSON.stringify({ shortcuts: [
      { key: "Ctrl+Shift+Period", command: "desktop.stopAgentControl", isGlobal: true },
      { key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: false }
    ] }), JSON.stringify(MainProcessTests.last(second, MainProcessTests.SHORTCUTS)));
  }

  @TestMethod
  public async reportsTheMainWindowsTitleAndWhetherItIsShownAsTheyChange(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    const reported: string[] = [];
    const reach = async (title: string, isVisible: boolean): Promise<void> => {
      const expected = JSON.stringify({ title, isVisible, isPainted: false });
      await Condition.waitAsync(() => MainProcessTests.mainWindow(connection) === expected);
      reported.push(MainProcessTests.mainWindow(connection));
    };

    window.show();
    await reach("Electron", true);
    window.setPageTitle("Notes");
    await reach("Notes", true);
    window.hide();
    await reach("Notes", false);
    window.destroy();
    await reach(String.empty, false);

    Assert.areEqual(JSON.stringify([{ title: "Electron", isVisible: true, isPainted: false }, { title: "Notes", isVisible: true, isPainted: false }, { title: "Notes", isVisible: false, isPainted: false },
      { title: String.empty, isVisible: false, isPainted: false }].map(t => JSON.stringify(t))),
      JSON.stringify(reported));
  }

  @TestMethod
  public async reportsTheMainWindowAsPaintedOnceItsPagePaintsEvenBeforeItShows(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.deferred.set("desktop.readWindowBounds", () => new Promise<Response>(() => undefined));
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);
    await Condition.waitAsync(() => MainProcessTests.mainWindow(connection) === JSON.stringify({ title: "Electron", isVisible: false, isPainted: false }));

    MainProcessTests.paint(electron, "linux", window);
    await Condition.waitAsync(() => MainProcessTests.mainWindow(connection) === JSON.stringify({ title: "Electron", isVisible: false, isPainted: true }));

    Assert.isFalse(window.isShown);
    window.destroy();
  }

  @TestMethod
  public async reportsAWindowShownBeforeItsPagePaintedAsNotPainted(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const window = MainProcessStartFixture.firstWindow(electron);

    window.webContents.goAway("crashed", 5);
    await Condition.waitAsync(() => window.isShown && MainProcessTests.mainWindow(connection) === JSON.stringify({ title: "Electron", isVisible: true, isPainted: false }));

    Assert.isFalse(MainProcessTests.mainWindow(connection).includes("\"isPainted\":true"));
  }

  @TestMethod
  public async reportsTheMainWindowAsPaintedOnceItsPagePaintsAfterItWasShownUnpainted(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
      const window = MainProcessStartFixture.firstWindow(electron);
      await setImmediate();
      mock.timers.tick(10_000);
      await Condition.waitAsync(() => window.isShown && MainProcessTests.mainWindow(connection) === JSON.stringify({ title: "Electron", isVisible: true, isPainted: false }));

      MainProcessTests.paint(electron, "linux", window);

      await Condition.waitAsync(() => MainProcessTests.mainWindow(connection) === JSON.stringify({ title: "Electron", isVisible: true, isPainted: true }));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async logsAListTheRuntimeRefuses(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set(MainProcessTests.WINDOWS, Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    const process = new FakeMainProcessEnvironment("linux");
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), undefined, process);

    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The runtime was not told").length > 0);

    Assert.areEqual(JSON.stringify(["The runtime was not told desktop.appWindowsChanged, so it is sent again at the next change: The database is busy."]),
      JSON.stringify([...new Set(MainProcessStartFixture.readErrors(process, "The runtime was not told"))]));
  }

  private static async startRecordingAsync(answer: boolean | Error): Promise<FakeMainProcessEnvironment> {
    const electron = new FakeElectron();
    const mainProcess = new FakeMainProcessEnvironment("linux");
    const installations: Installation[] = [];
    const recorded: Installation[] = [];
    await MainProcessStartFixture.startAsync(electron, mainProcess, undefined, undefined, undefined, undefined, installations, t => {
      recorded.push(t);
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    });
    await MainProcessStartFixture.openAsync(electron);
    Assert.areEqual(1, recorded.length);
    Assert.areEqual(installations[0], recorded[0]);
    return mainProcess;
  }

  private static async requestAsync(electron: FakeElectron, event: IIpcEvent, method: unknown, payload: unknown, page?: string): Promise<Response> {
    return Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, method, payload, page));
  }

  private static countWrites(connection: FakeRuntimeConnection): number {
    return connection.calls.filter(t => t === "desktop.writeWindowBounds").length;
  }

  private static isReady(electron: FakeElectron): boolean {
    return JSON.stringify(electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("linux"))) === JSON.stringify({ kind: "Ready", details: [] });
  }

  private static paint(electron: FakeElectron, platform: string, window: FakeMainProcessWindow): void {
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent(platform, window.id), MainProcessStartFixture.APPEARANCE);
  }

  private static busy(): Response {
    return Response.failure("r", new Failure(FailureCode.Conflict, "Work is in progress.", { descriptions: ["Indexing the project"] }));
  }

  private static answerStops(connection: FakeRuntimeConnection, answers: Response[]): void {
    connection.deferred.set("desktop.stop", () => Promise.resolve(answers.shift() ?? Response.success("r", null)));
  }

  private static stops(connection: FakeRuntimeConnection): unknown[] {
    return connection.payloads.filter((_t, u) => connection.calls[u] === "desktop.stop");
  }

  private static async exitAsync(electron: FakeElectron, process: FakeMainProcessEnvironment): Promise<void> {
    if (!MainProcessTests.hasExited(electron)) {
      electron.dialog.answers.splice(0, electron.dialog.answers.length, MainProcessTests.QUIT_ANSWER);
      for (const listener of process.exceptionListeners)
        listener(new Error("The test is over."));
      await electron.app.becomeReadyAsync();
    }
    await Condition.waitAsync(() => MainProcessTests.hasExited(electron));
  }

  private static hasExited(electron: FakeElectron): boolean {
    return electron.app.calls.some(t => t.startsWith("exit "));
  }

  private static noticesOf(window: FakeMainProcessWindow): readonly string[] {
    return MainProcessTests.quitQuestions(window).flatMap(t => {
      const notice = Object.isNull(t) ? null : JsonReader.fromValue(t).toJson()["notice"];
      return Object.isNullOrUndefined(notice) ? [] : [`${JsonReader.fromValue(notice).readString("title")} ${JsonReader.fromValue(notice).readBoolean("losesText")}`];
    });
  }

  private static quitQuestions(window: FakeMainProcessWindow): unknown[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:quitQuestion").map(t => t[1]);
  }

  private static async takeCommandAsync(electron: FakeElectron): Promise<unknown> {
    return await electron.ipcMain.invoke("desktop:takeCommand", MainProcessStartFixture.trustedEvent("linux"));
  }

  private static wireNotification(id: number, title: string): JsonObject {
    return { id: String(id), sequence: id, post: { kind: "clock.alarm", title, severity: "Info", actions: [] }, postedAt: "2026-10-03T08:00:00.000Z", isRead: false };
  }

  private static last(connection: FakeRuntimeConnection, method: string): JsonValue | undefined {
    return connection.payloads.filter((_, index) => connection.calls[index] === method).at(-1);
  }

  private static mainWindow(connection: FakeRuntimeConnection): string {
    return JSON.stringify(MainProcessTests.last(connection, "desktop.mainWindowChanged") ?? null);
  }

  private static windowCount(connection: FakeRuntimeConnection): number | undefined {
    const windows = MainProcessTests.last(connection, MainProcessTests.WINDOWS);
    return Object.isUndefined(windows) ? undefined : JsonReader.fromValue(windows).readObjectArray("windows").length;
  }

  private static async withDataAsync(test: (data: string, launcher: FakeRuntimeLauncher, electron: FakeElectron, process: FakeMainProcessEnvironment) => Promise<void>): Promise<void> {
    const data = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const launcher = new FakeRuntimeLauncher();
      const process = new FakeMainProcessEnvironment("linux", [`--data-dir=${data}`]);
      const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
      await Condition.waitAsync(() => existsSync(join(data, "logs", "main.log")));
      await test(data, launcher, electron, process);
      await MainProcessTests.exitAsync(electron, process);
    }
    finally {
      await rm(data, { recursive: true, force: true });
    }
  }

  private static failGraphicsStarts(electron: FakeElectron): void {
    for (let failed = 0; failed < 3; failed += 1)
      electron.app.emit("child-process-gone", {}, { type: "GPU", reason: "launch-failed" });
  }
}
