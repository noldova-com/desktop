/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { PreShellData, WebViewDeclaration, WebViewPane } from "@noldova/desktop.protocol";
import { FolderCreation, PreShellDataFoundException, RuntimeBuild } from "@noldova/desktop.runtime";

import type { IIpcEvent } from "../../src/interfaces/i-ipc-event.js";
import { WebViewSessionKey } from "../../src/models/web-view-session-key.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeWebViewDownloadItem } from "../fixtures/fake-web-view-download-item.fixture.js";
import { Condition } from "../fixtures/condition.fixture.js";

@TestClass
export class IpcRouterTests {
  @TestMethod
  public carriesOutThePersonsStartupChoiceFromItsWindowOnly(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old")));
    return MainProcessStartFixture.startReadyAsync("linux", launcher).then(async electron => {
      const window = MainProcessStartFixture.firstWindow(electron);

      const startup = JSON.stringify(electron.ipcMain.invoke("desktop:readStartup", MainProcessStartFixture.trustedEvent("linux")));
      Assert.areEqual(false, electron.ipcMain.invoke("desktop:startupAction", { sender: { id: 1 }, senderFrame: null }, "moveAside"));
      window.isGone = true;
      const sent = window.webContents.sent.length;
      Assert.areEqual(true, await electron.ipcMain.invoke("desktop:startupAction", MainProcessStartFixture.trustedEvent("linux"), "moveAside"));

      Assert.isTrue(startup.includes("\"PreShellData\""), startup);
      Assert.areEqual(JSON.stringify(["attach main IfIdle", "moveAside main IfIdle"]), JSON.stringify(launcher.calls));
      Assert.areEqual(sent, window.webContents.sent.length);
    });
  }

  @TestMethod
  public async tellsOnlyItsOwnWindowWhichBuildItIs(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");

    const build = electron.ipcMain.invoke("desktop:readBuild", MainProcessStartFixture.trustedEvent("linux"));
    const refused = electron.ipcMain.invoke("desktop:readBuild", { sender: { id: 1 }, senderFrame: null });

    Assert.areEqual(JSON.stringify(RuntimeBuild.identity.toJson()), JSON.stringify(build));
    Assert.isNull(refused);
  }

  @TestMethod
  public async answersEveryPageThatStartsSoItNeverWaitsAndTakesOnlyItsOwnWindowsPageWithAName(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const refused: IIpcEvent = { sender: { id: 1 }, senderFrame: null };
    const unnamed = MainProcessStartFixture.trustedEvent("linux");

    electron.ipcMain.send("desktop:page", trusted, "first");
    electron.ipcMain.send("desktop:page", refused, "first");
    electron.ipcMain.send("desktop:page", unnamed, String.empty);

    Assert.areEqual(JSON.stringify([true, false, false]), JSON.stringify([trusted.returnValue, refused.returnValue, unnamed.returnValue]));
  }

  @TestMethod
  public async answersAPageWhoseStartFailsSoItNeverWaitsAndPassesTheFailureOn(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const failure = new Error("Render frame was disposed before WebFrameMain could be accessed");
    const failing: IIpcEvent = {
      sender: { id: 1 },
      get senderFrame(): never {
        throw failure;
      }
    };

    const thrown = Assert.throws(() => electron.ipcMain.send("desktop:page", failing, "first"), Error);

    Assert.areEqual(failure, thrown);
    Assert.areEqual(false, failing.returnValue);
  }

  @TestMethod
  public async givesOnlyItsOwnWindowTheKeysItsPageKeptUnderFileInAHiddenPageOfItsOwn(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const windows = electron.windows.length;
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const refused: IIpcEvent = { sender: { id: 1 }, senderFrame: null };

    electron.ipcMain.send("desktop:fileOriginStorage", refused);
    electron.ipcMain.send("desktop:fileOriginStorage", trusted);
    await Condition.waitAsync(() => !Object.isUndefined(trusted.returnValue));

    const hidden = electron.windows[windows];
    Assert.isDefined(hidden);
    Assert.areEqual(JSON.stringify([null, [], false, true]), JSON.stringify([refused.returnValue, trusted.returnValue, hidden.options.show, hidden.loadedUrl?.endsWith("/file-origin-storage.js")]));
  }

  @TestMethod
  public async recordsOnlyForItsOwnWindowThatItsPageKeptItsStorageAndLogsWhenAPageAsksAgain(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const files = new FakeDeviceFiles();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const readLosses = (): readonly string[] => MainProcessStartFixture.readErrors(process, "The window's page asked again for the localStorage keys");

    electron.ipcMain.send("desktop:windowStorageKept", { sender: { id: 1 }, senderFrame: null });
    const refusedReads = files.windowStorage.reads;
    electron.ipcMain.send("desktop:windowStorageKept", trusted);
    await Condition.waitAsync(() => files.windowStorage.writes.length > 0);
    const before = readLosses().length;
    electron.ipcMain.send("desktop:fileOriginStorage", trusted);
    await Condition.waitAsync(() => readLosses().length > 0);

    Assert.areEqual(JSON.stringify([0, [{ isKept: true }], 0, 1]), JSON.stringify([refusedReads, files.windowStorage.writes, before, readLosses().length]));
  }

  @TestMethod
  public async logsThatItCouldNotReadTheKeysItsPageKeptUnderFileAndGivesItsWindowNone(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);
    const windows = electron.windows.length;
    const trusted = MainProcessStartFixture.trustedEvent("linux");

    electron.ipcMain.send("desktop:fileOriginStorage", trusted);
    const hidden = electron.windows[windows];
    Assert.isDefined(hidden);
    hidden.webContents.script = () => Promise.resolve("{}");
    await Condition.waitAsync(() => !Object.isUndefined(trusted.returnValue));

    Assert.areEqual(JSON.stringify([null, 1, true]), JSON.stringify([trusted.returnValue,
      MainProcessStartFixture.readErrors(process, "The window's localStorage under file:// couldn't be read").length, hidden.isDestroyed()]));
  }

  @TestMethod
  public async answersItsWindowWhenItsHiddenPageCannotBeOpenedSoItsPageNeverWaits(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    electron.createWindow = () => {
      throw new Error("No window");
    };

    electron.ipcMain.send("desktop:fileOriginStorage", trusted);
    await Condition.waitAsync(() => !Object.isUndefined(trusted.returnValue));

    Assert.areEqual(JSON.stringify([null, 1]), JSON.stringify([trusted.returnValue,
      MainProcessStartFixture.readErrors(process, "The window's localStorage under file:// couldn't be read, so its keys stay there for the next start: Error: No window").length]));
  }

  @TestMethod
  public async dropsTheKeptWebViewSessionsOfPanesItsOwnWindowNoLongerHasOpen(): Promise<void> {
    const profiles = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const electron = new FakeElectron();
      electron.app.sessionData = profiles;
      await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron);
      const sessions = join(profiles, "Partitions", "browser.main", "noldova-web-view-sessions");
      await FolderCreation.createAsync(sessions);
      const open = { name: "browser.page", instance: "open" };
      const kept = new WebViewSessionKey("main", WebViewPane.fromJson(open), "tab-1").fileName;
      const closed = new WebViewSessionKey("main", WebViewPane.fromJson({ name: "browser.page", instance: "closed" }), "tab-1").fileName;
      for (const file of [kept, closed])
        await writeFile(join(sessions, file), String.empty);

      electron.ipcMain.send("desktop:webViewPanes", { sender: { id: 1 }, senderFrame: null }, []);
      electron.ipcMain.send("desktop:webViewPanes", MainProcessStartFixture.trustedEvent("linux"), [open]);
      await Condition.waitAsync(async () => (await readdir(sessions)).length < 2);

      Assert.areEqual(kept, (await readdir(sessions)).join(","));
    }
    finally {
      await rm(profiles, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async setsWhatAViewsDownloadsDoForItsOwnWindowOnly(): Promise<void> {
    const environment = new FakeMainProcessEnvironment("linux");
    environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ methods: [], events: [] })]]);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), environment);
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const opened = JsonReader.fromValue(await electron.ipcMain.invoke("desktop:webViewOpen", trusted, "browser", { name: "browser.pane" }, "workspace-1", null,
      { choice: "Refuse", waitsWithoutPress: false, needsPermit: false }));
    const partition = opened.readString("partition");
    const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, partition);
    await electron.ipcMain.invoke("desktop:webViewAttach", trusted, "browser", "1", guest.contents.id);
    guest.contents.url = "https://example.com/page";
    const isRefused = (): boolean => electron.webViews.session(partition).download(new FakeWebViewDownloadItem(), guest.contents.id);

    const untrusted = electron.ipcMain.invoke("desktop:webViewDownloadsSet", { ...trusted, senderFrame: null }, "browser", "1", "Ask");
    const isRefusedStill = isRefused();
    const own = electron.ipcMain.invoke("desktop:webViewDownloadsSet", trusted, "browser", "1", "Ask");
    const isRefusedAfter = isRefused();

    Assert.areEqual("[false,true,true,false]", JSON.stringify([untrusted, isRefusedStill, own, isRefusedAfter]));
  }

  @TestMethod
  public async cancelsAViewsSecurityKeyRequestForItsOwnWindowOnly(): Promise<void> {
    const environment = new FakeMainProcessEnvironment("linux");
    environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ methods: [], events: [], securityKeys: true })]]);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), environment);
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const opened = JsonReader.fromValue(await electron.ipcMain.invoke("desktop:webViewOpen", trusted, "browser", { name: "browser.pane" }, "workspace-1", null,
      { choice: "Refuse", waitsWithoutPress: false, needsPermit: false }));
    const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, opened.readString("partition"));
    await electron.ipcMain.invoke("desktop:webViewAttach", trusted, "browser", "1", guest.contents.id);
    guest.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteVideo", executionContextId: 1, payload: "KeyAsked,https://example.com" });

    const answers = [{ ...trusted, senderFrame: null }, trusted, trusted].map(t => electron.ipcMain.invoke("desktop:webViewSecurityKeyAnswer", t, "browser", "1", "1", null));

    Assert.areEqual("[false,true,false]", JSON.stringify(answers));
  }

  @TestMethod
  public async readsWhetherItsTrustedWindowIsInFullScreen(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), new FakeMainProcessEnvironment("darwin"));
    const trusted = MainProcessStartFixture.trustedEvent("darwin");
    const window = MainProcessStartFixture.firstWindow(electron);

    const before = electron.ipcMain.invoke("desktop:readFullScreen", trusted);
    window.isFullScreenNow = true;
    const after = electron.ipcMain.invoke("desktop:readFullScreen", trusted);
    const untrusted = electron.ipcMain.invoke("desktop:readFullScreen", { ...trusted, senderFrame: null });

    Assert.areEqual("[false,true,null]", JSON.stringify([before, after, untrusted]));
  }

  @TestMethod
  public async readsWhetherItsTrustedWindowIsMaximized(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const window = MainProcessStartFixture.firstWindow(electron);

    const before = electron.ipcMain.invoke("desktop:readMaximized", trusted);
    window.isMaximizedNow = true;
    const after = electron.ipcMain.invoke("desktop:readMaximized", trusted);
    const untrusted = electron.ipcMain.invoke("desktop:readMaximized", { ...trusted, senderFrame: null });

    Assert.areEqual("[false,true,null]", JSON.stringify([before, after, untrusted]));
  }

  @TestMethod
  public async readsWhetherItsTrustedWindowIsInFrontFromItsEventsAlsoWhileAPanelOverItHasTheKeys(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const trusted = MainProcessStartFixture.trustedEvent("linux");
    const window = MainProcessStartFixture.firstWindow(electron);

    window.change("blur");
    const before = electron.ipcMain.invoke("desktop:readInFront", trusted);
    window.change("focus");
    window.isFocusedNow = false;
    const underPanel = electron.ipcMain.invoke("desktop:readInFront", trusted);
    const untrusted = electron.ipcMain.invoke("desktop:readInFront", { ...trusted, senderFrame: null });

    Assert.areEqual("[false,true,null]", JSON.stringify([before, underPanel, untrusted]));
  }
}
