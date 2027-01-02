/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import { JsonException, type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import {
  FileGrantsDiscard, KeptText, KeyChord, QualifiedName, WebViewAction, WebViewDownload, WebViewDownloadAction, WebViewDownloadRules, WebViewHistoryRules, WebViewDownloads, WebViewDownloadState,
  WebViewNavigationKind, WebViewPane, WebViewPermission, WebViewPermissionAnswer, WebViewPermissionSetting, WebViewSitePermission, WindowAction
} from "@noldova/desktop.protocol";

import { FileSaveOutcome } from "../../../src/app/enums/file-save-outcome";
import { MicrophoneState } from "../../../src/app/enums/microphone-state";
import { QuitChoice } from "../../../src/app/enums/quit-choice";
import { UpdateAction } from "../../../src/app/enums/update-action";
import { PreloadBridgeException } from "../../../src/app/exceptions/preload-bridge.exception";
import { RuntimeDisconnectedException } from "../../../src/app/exceptions/runtime-disconnected.exception";
import { RuntimeRequestException } from "../../../src/app/exceptions/runtime-request.exception";
import type { FieldMenuRequest } from "../../../src/app/models/field-menu-request";
import { IssuedFileGrants } from "../../../src/app/models/issued-file-grants";
import { InputHold } from "../../../src/app/models/input-hold";
import type { QuitQuestion } from "../../../src/app/models/quit-question";
import { SaveFailure } from "../../../src/app/models/save-failure";
import { WindowAppearance } from "../../../src/app/models/window-appearance";
import { WindowPoint } from "../../../src/app/models/window-point";
import { WindowSaveFailures } from "../../../src/app/models/window-save-failures";
import { PreloadBridgeService } from "../../../src/app/services/preload-bridge.service";
import { FailureFixture } from "../../fixtures/failure.fixture";
import { FullScreenFixture } from "../../fixtures/full-screen.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { WrittenStartupPhase } from "../../fixtures/written-startup-phase";

describe("PreloadBridgeService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    PreloadBridgeFixture.remove();
  });

  const complete = {
    platform: "linux",
    processor: "x64",
    isManyWindows: false,
    isTimingStartup: false,
    canBeTranslucent: true,
    isElevated: true,
    windowKey: "window-5d1f0c2e",
    notifyReady: (): void => undefined,
    notifyAppearance: (): void => undefined,
    onCloseRequest: (): (() => void) => () => undefined,
    answerClose: (): Promise<boolean> => Promise.resolve(true),
    holdClose: (): Promise<boolean> => Promise.resolve(true),
    setUnsavedText: (): Promise<boolean> => Promise.resolve(true),
    keepTexts: (): Promise<boolean> => Promise.resolve(true),
    readKeptTexts: (): Promise<unknown> => Promise.resolve([]),
    forgetKeptText: (): Promise<boolean> => Promise.resolve(true),
    onUpdateSaveRequest: (): (() => void) => () => undefined,
    answerUpdateSave: (): Promise<boolean> => Promise.resolve(true),
    takeSwitchTurn: (): Promise<boolean> => Promise.resolve(true),
    startTurnOff: (): Promise<boolean> => Promise.resolve(true),
    saveModules: (): Promise<unknown> => Promise.resolve([]),
    commitSwitch: (): Promise<boolean> => Promise.resolve(true),
    endSwitchTurn: (): Promise<boolean> => Promise.resolve(true),
    noteSwitchApplied: (): void => undefined,
    readInputHold: (): Promise<unknown> => Promise.resolve({ isHeld: false, moduleIds: [], turn: null }),
    noteLateText: (): void => undefined,
    showTurnOff: (): void => undefined,
    readStartup: (): Promise<unknown> => Promise.resolve(null),
    onStartup: (): (() => void) => () => undefined,
    actOnStartup: (): Promise<boolean> => Promise.resolve(true),
    readLayout: (): Promise<unknown> => Promise.resolve(null),
    writeLayout: (): Promise<unknown> => Promise.resolve({ payload: null }),
    request: (): Promise<unknown> => Promise.resolve(null),
    cancelRequest: (): void => undefined,
    onEvent: (): (() => void) => () => undefined,
    readBuild: (): Promise<unknown> => Promise.resolve(null),
    copyText: (): Promise<boolean> => Promise.resolve(true),
    copyImage: (): Promise<boolean> => Promise.resolve(true),
    openLogFolder: (): Promise<boolean> => Promise.resolve(true),
    openBackupsFolder: (): Promise<boolean> => Promise.resolve(true),
    openLicenses: (): Promise<boolean> => Promise.resolve(true),
    copyDetails: (): Promise<boolean> => Promise.resolve(true),
    openLink: (): Promise<boolean> => Promise.resolve(true),
    showInFolder: (): Promise<unknown> => Promise.resolve(null),
    openFile: (): Promise<unknown> => Promise.resolve(null),
    chooseFolder: (): Promise<unknown> => Promise.resolve(null),
    chooseFilePath: (): Promise<unknown> => Promise.resolve(null),
    saveFile: (): Promise<unknown> => Promise.resolve("Saved"),
    chooseFiles: (): Promise<unknown> => Promise.resolve(null),
    grantFiles: (): Promise<unknown> => Promise.resolve(null),
    installCommand: (): Promise<boolean> => Promise.resolve(true),
    readUpdate: (): Promise<unknown> => Promise.resolve(null),
    onUpdate: (): (() => void) => () => undefined,
    actOnUpdate: (): Promise<boolean> => Promise.resolve(true),
    keepAppearance: (): void => undefined,
    readSpelling: (): Promise<unknown> => Promise.resolve(null),
    keepSpelling: (): void => undefined,
    onFieldMenu: (): (() => void) => () => undefined,
    replaceMisspelling: (): Promise<boolean> => Promise.resolve(true),
    addToDictionary: (): Promise<boolean> => Promise.resolve(true),
    onBrowserLinksWaiting: (): (() => void) => () => undefined,
    browserDefaults: (): Promise<unknown> => Promise.resolve(null),
    chooseBrowserFile: (): Promise<unknown> => Promise.resolve(null),
    takeBrowserLinks: (): Promise<unknown> => Promise.resolve([]),
    onCommandWaiting: (): (() => void) => () => undefined,
    onFileDialogOpened: (): (() => void) => () => undefined,
    onHoldInput: (): (() => void) => () => undefined,
    onApplySwitch: (): (() => void) => () => undefined,
    onQuitQuestion: (): (() => void) => () => undefined,
    onUpdateFailure: (): (() => void) => () => undefined,
    notifyQuitShown: (): void => undefined,
    answerQuit: (): Promise<boolean> => Promise.resolve(true),
    readTrayAvailable: (): Promise<unknown> => Promise.resolve(true),
    onTrayAvailable: (): (() => void) => () => undefined,
    readNotificationsBlocked: (): Promise<unknown> => Promise.resolve(false),
    onNotificationsBlocked: (): (() => void) => () => undefined,
    openNotificationSettings: (): Promise<boolean> => Promise.resolve(true),
    readFullScreen: (): Promise<unknown> => Promise.resolve(false),
    onFullScreen: (): (() => void) => () => undefined,
    readMaximized: (): Promise<unknown> => Promise.resolve(false),
    onMaximized: (): (() => void) => () => undefined,
    readInFront: (): Promise<unknown> => Promise.resolve(true),
    onInFront: (): (() => void) => () => undefined,
    actOnWindow: (): Promise<unknown> => Promise.resolve(true),
    readOtherWindows: (): Promise<unknown> => Promise.resolve([]),
    onOtherWindows: (): (() => void) => () => undefined,
    moveWindow: (): Promise<boolean> => Promise.resolve(true),
    dragTabs: (): Promise<boolean> => Promise.resolve(false),
    moveTabs: (): Promise<boolean> => Promise.resolve(false),
    onTabsOver: (): (() => void) => () => undefined,
    onTabsArrived: (): (() => void) => () => undefined,
    claimTabsArrived: (): Promise<boolean> => Promise.resolve(true),
    answerTabsArrived: (): Promise<boolean> => Promise.resolve(true),
    takeCommand: (): Promise<unknown> => Promise.resolve(null),
    takeOpenPath: (): Promise<unknown> => Promise.resolve(null),
    openWebView: (): Promise<unknown> => Promise.resolve(null),
    setWebViewDownloads: (): Promise<boolean> => Promise.resolve(false),
    answerWebViewPermission: (): Promise<boolean> => Promise.resolve(false),
    answerWebViewSecurityKey: (): Promise<boolean> => Promise.resolve(false),
    readWebViewPermissions: (): Promise<unknown> => Promise.resolve([]),
    setWebViewPermission: (): Promise<boolean> => Promise.resolve(false),
    clearWebViewPermissions: (): Promise<boolean> => Promise.resolve(false),
    answerWebViewAppLink: (): Promise<boolean> => Promise.resolve(false),
    muteWebView: (): Promise<boolean> => Promise.resolve(false),
    openUntrustedWebView: (): Promise<boolean> => Promise.resolve(false),
    answerWebViewSignIn: (): Promise<boolean> => Promise.resolve(false),
    attachWebView: (): Promise<unknown> => Promise.resolve(null),
    navigateWebView: (): Promise<unknown> => Promise.resolve(null),
    actOnWebView: (): Promise<unknown> => Promise.resolve(null),
    actOnWebViewMenu: (): Promise<unknown> => Promise.resolve(true),
    leaveWebViewMenu: (): Promise<unknown> => Promise.resolve(true),
    openDeveloperTools: (): Promise<boolean> => Promise.resolve(false),
    placeDeveloperTools: (): Promise<boolean> => Promise.resolve(false),
    showDeveloperToolsPart: (): Promise<boolean> => Promise.resolve(false),
    captureDeveloperTools: (): Promise<unknown> => Promise.resolve(null),
    keepDeveloperToolsShare: (): void => undefined,
    closeDeveloperTools: (): Promise<boolean> => Promise.resolve(false),
    pasteIntoWebView: (): Promise<boolean> => Promise.resolve(false),
    setDeveloperToolsLook: (): void => undefined,
    placeLayer: (): void => undefined,
    placeMicrophone: (): void => undefined,
    stopMicrophone: (): void => undefined,
    readMicrophone: (): Promise<unknown> => Promise.resolve(null),
    onMicrophoneState: (): (() => void) => () => undefined,
    onMicrophoneLevel: (): (() => void) => () => undefined,
    onCoveredAreas: (): (() => void) => () => undefined,
    zoomWebView: (): Promise<unknown> => Promise.resolve(null),
    findInWebView: (): Promise<unknown> => Promise.resolve(null),
    closeWebView: (): void => undefined,
    checkWebViewPage: (): Promise<unknown> => Promise.resolve(false),
    sleepWebView: (): Promise<unknown> => Promise.resolve(null),
    readWebViewMoveLosses: (): Promise<unknown> => Promise.resolve(null),
    hasActiveDownloads: (): Promise<boolean> => Promise.resolve(false),
    keepWebViewPanes: (): void => undefined,
    keepWebViews: (): unknown => true,
    expectWebView: (): unknown => true,
    setWebViewShortcuts: (): void => undefined,
    setAppShortcuts: (): void => undefined,
    onWebViewEvent: (): (() => void) => () => undefined,
    onWebViewShortcut: (): (() => void) => () => undefined,
    answerWebViewShortcut: (): void => undefined,
    onWebViewInput: (): (() => void) => () => undefined,
    onHistoryPress: (): (() => void) => () => undefined,
    releaseWebViewFocus: (): void => undefined,
    pressWebView: (): void => undefined,
    answerWebViewBox: (): void => undefined,
    watchWebViewDismissal: (): void => undefined,
    watchWebViewLink: (): void => undefined,
    setWebViewShown: (): void => undefined,
    setWebViewSelected: (): void => undefined,
    logModule: (): void => undefined,
    logError: (): void => undefined,
    writeStartupPhase: (): void => undefined
  };
  const incomplete: readonly [string, unknown][] = [
    ["nothing", undefined],
    ["a value that is not an object", "noldova-desktop"],
    ["no platform", { ...complete, platform: 1 }],
    ["no processor", { ...complete, processor: null }],
    ["no isManyWindows", { ...complete, isManyWindows: "true" }],
    ["no isTimingStartup", { ...complete, isTimingStartup: null }],
    ["no canBeTranslucent", { ...complete, canBeTranslucent: "true" }],
    ["no isElevated", { ...complete, isElevated: 1 }],
    ["no windowKey", { ...complete, windowKey: null }],
    ["no notifyReady", { ...complete, notifyReady: null }],
    ["no notifyAppearance", { ...complete, notifyAppearance: null }],
    ["no onCloseRequest", { ...complete, onCloseRequest: null }],
    ["no answerClose", { ...complete, answerClose: null }],
    ["no holdClose", { ...complete, holdClose: null }],
    ["no setUnsavedText", { ...complete, setUnsavedText: null }],
    ["no keepTexts", { ...complete, keepTexts: null }],
    ["no readKeptTexts", { ...complete, readKeptTexts: null }],
    ["no forgetKeptText", { ...complete, forgetKeptText: null }],
    ["no onUpdateSaveRequest", { ...complete, onUpdateSaveRequest: null }],
    ["no answerUpdateSave", { ...complete, answerUpdateSave: null }],
    ["no takeSwitchTurn", { ...complete, takeSwitchTurn: null }],
    ["no startTurnOff", { ...complete, startTurnOff: null }],
    ["no saveModules", { ...complete, saveModules: null }],
    ["no commitSwitch", { ...complete, commitSwitch: null }],
    ["no endSwitchTurn", { ...complete, endSwitchTurn: null }],
    ["no noteSwitchApplied", { ...complete, noteSwitchApplied: null }],
    ["no readInputHold", { ...complete, readInputHold: null }],
    ["no noteLateText", { ...complete, noteLateText: null }],
    ["no showTurnOff", { ...complete, showTurnOff: null }],
    ["no readStartup", { ...complete, readStartup: null }],
    ["no onStartup", { ...complete, onStartup: null }],
    ["no actOnStartup", { ...complete, actOnStartup: null }],
    ["no readLayout", { ...complete, readLayout: null }],
    ["no writeLayout", { ...complete, writeLayout: null }],
    ["no request", { ...complete, request: null }],
    ["no cancelRequest", { ...complete, cancelRequest: null }],
    ["no onEvent", { ...complete, onEvent: null }],
    ["no readBuild", { ...complete, readBuild: null }],
    ["no copyText", { ...complete, copyText: null }],
    ["no copyImage", { ...complete, copyImage: null }],
    ["no openLogFolder", { ...complete, openLogFolder: null }],
    ["no openBackupsFolder", { ...complete, openBackupsFolder: null }],
    ["no openLicenses", { ...complete, openLicenses: null }],
    ["no copyDetails", { ...complete, copyDetails: null }],
    ["no openLink", { ...complete, openLink: null }],
    ["no showInFolder", { ...complete, showInFolder: null }],
    ["no openFile", { ...complete, openFile: null }],
    ["no chooseFolder", { ...complete, chooseFolder: null }],
    ["no chooseFilePath", { ...complete, chooseFilePath: null }],
    ["no saveFile", { ...complete, saveFile: null }],
    ["no chooseFiles", { ...complete, chooseFiles: null }],
    ["no grantFiles", { ...complete, grantFiles: null }],
    ["no installCommand", { ...complete, installCommand: null }],
    ["no readUpdate", { ...complete, readUpdate: null }],
    ["no onUpdate", { ...complete, onUpdate: null }],
    ["no actOnUpdate", { ...complete, actOnUpdate: null }],
    ["no keepAppearance", { ...complete, keepAppearance: null }],
    ["no readSpelling", { ...complete, readSpelling: null }],
    ["no keepSpelling", { ...complete, keepSpelling: null }],
    ["no onFieldMenu", { ...complete, onFieldMenu: null }],
    ["no replaceMisspelling", { ...complete, replaceMisspelling: null }],
    ["no addToDictionary", { ...complete, addToDictionary: null }],
    ["no onBrowserLinksWaiting", { ...complete, onBrowserLinksWaiting: null }],
    ["no browserDefaults", { ...complete, browserDefaults: null }],
    ["no chooseBrowserFile", { ...complete, chooseBrowserFile: null }],
    ["no takeBrowserLinks", { ...complete, takeBrowserLinks: null }],
    ["no onCommandWaiting", { ...complete, onCommandWaiting: null }],
    ["no onFileDialogOpened", { ...complete, onFileDialogOpened: null }],
    ["no onHoldInput", { ...complete, onHoldInput: null }],
    ["no onApplySwitch", { ...complete, onApplySwitch: null }],
    ["no onQuitQuestion", { ...complete, onQuitQuestion: null }],
    ["no onUpdateFailure", { ...complete, onUpdateFailure: null }],
    ["no notifyQuitShown", { ...complete, notifyQuitShown: null }],
    ["no answerQuit", { ...complete, answerQuit: null }],
    ["no readTrayAvailable", { ...complete, readTrayAvailable: null }],
    ["no onTrayAvailable", { ...complete, onTrayAvailable: null }],
    ["no readNotificationsBlocked", { ...complete, readNotificationsBlocked: null }],
    ["no onNotificationsBlocked", { ...complete, onNotificationsBlocked: null }],
    ["no openNotificationSettings", { ...complete, openNotificationSettings: null }],
    ["no readFullScreen", { ...complete, readFullScreen: null }],
    ["no onFullScreen", { ...complete, onFullScreen: null }],
    ["no readMaximized", { ...complete, readMaximized: null }],
    ["no onMaximized", { ...complete, onMaximized: null }],
    ["no readInFront", { ...complete, readInFront: null }],
    ["no onInFront", { ...complete, onInFront: null }],
    ["no actOnWindow", { ...complete, actOnWindow: null }],
    ["no readOtherWindows", { ...complete, readOtherWindows: null }],
    ["no onOtherWindows", { ...complete, onOtherWindows: null }],
    ["no moveWindow", { ...complete, moveWindow: null }],
    ["no dragTabs", { ...complete, dragTabs: null }],
    ["no moveTabs", { ...complete, moveTabs: null }],
    ["no onTabsOver", { ...complete, onTabsOver: null }],
    ["no onTabsArrived", { ...complete, onTabsArrived: null }],
    ["no claimTabsArrived", { ...complete, claimTabsArrived: null }],
    ["no answerTabsArrived", { ...complete, answerTabsArrived: null }],
    ["no takeCommand", { ...complete, takeCommand: null }],
    ["no takeOpenPath", { ...complete, takeOpenPath: null }],
    ["no openWebView", { ...complete, openWebView: null }],
    ["no setWebViewDownloads", { ...complete, setWebViewDownloads: null }],
    ["no answerWebViewPermission", { ...complete, answerWebViewPermission: null }],
    ["no answerWebViewSecurityKey", { ...complete, answerWebViewSecurityKey: null }],
    ["no readWebViewPermissions", { ...complete, readWebViewPermissions: null }],
    ["no setWebViewPermission", { ...complete, setWebViewPermission: null }],
    ["no clearWebViewPermissions", { ...complete, clearWebViewPermissions: null }],
    ["no answerWebViewAppLink", { ...complete, answerWebViewAppLink: null }],
    ["no muteWebView", { ...complete, muteWebView: null }],
    ["no openUntrustedWebView", { ...complete, openUntrustedWebView: null }],
    ["no answerWebViewSignIn", { ...complete, answerWebViewSignIn: null }],
    ["no attachWebView", { ...complete, attachWebView: null }],
    ["no navigateWebView", { ...complete, navigateWebView: null }],
    ["no actOnWebView", { ...complete, actOnWebView: null }],
    ["no actOnWebViewMenu", { ...complete, actOnWebViewMenu: null }],
    ["no leaveWebViewMenu", { ...complete, leaveWebViewMenu: null }],
    ["no openDeveloperTools", { ...complete, openDeveloperTools: null }],
    ["no placeDeveloperTools", { ...complete, placeDeveloperTools: null }],
    ["no showDeveloperToolsPart", { ...complete, showDeveloperToolsPart: null }],
    ["no captureDeveloperTools", { ...complete, captureDeveloperTools: null }],
    ["no keepDeveloperToolsShare", { ...complete, keepDeveloperToolsShare: null }],
    ["no closeDeveloperTools", { ...complete, closeDeveloperTools: null }],
    ["no pasteIntoWebView", { ...complete, pasteIntoWebView: null }],
    ["no setDeveloperToolsLook", { ...complete, setDeveloperToolsLook: null }],
    ["no placeLayer", { ...complete, placeLayer: null }],
    ["no placeMicrophone", { ...complete, placeMicrophone: null }],
    ["no stopMicrophone", { ...complete, stopMicrophone: null }],
    ["no readMicrophone", { ...complete, readMicrophone: null }],
    ["no onMicrophoneState", { ...complete, onMicrophoneState: null }],
    ["no onMicrophoneLevel", { ...complete, onMicrophoneLevel: null }],
    ["no onCoveredAreas", { ...complete, onCoveredAreas: null }],
    ["no zoomWebView", { ...complete, zoomWebView: null }],
    ["no findInWebView", { ...complete, findInWebView: null }],
    ["no closeWebView", { ...complete, closeWebView: null }],
    ["no checkWebViewPage", { ...complete, checkWebViewPage: null }],
    ["no sleepWebView", { ...complete, sleepWebView: null }],
    ["no readWebViewMoveLosses", { ...complete, readWebViewMoveLosses: null }],
    ["no hasActiveDownloads", { ...complete, hasActiveDownloads: null }],
    ["no keepWebViewPanes", { ...complete, keepWebViewPanes: null }],
    ["no keepWebViews", { ...complete, keepWebViews: null }],
    ["no expectWebView", { ...complete, expectWebView: null }],
    ["no setWebViewShortcuts", { ...complete, setWebViewShortcuts: null }],
    ["no setAppShortcuts", { ...complete, setAppShortcuts: null }],
    ["no onWebViewEvent", { ...complete, onWebViewEvent: null }],
    ["no onWebViewShortcut", { ...complete, onWebViewShortcut: null }],
    ["no answerWebViewShortcut", { ...complete, answerWebViewShortcut: null }],
    ["no onWebViewInput", { ...complete, onWebViewInput: null }],
    ["no onHistoryPress", { ...complete, onHistoryPress: null }],
    ["no releaseWebViewFocus", { ...complete, releaseWebViewFocus: null }],
    ["no pressWebView", { ...complete, pressWebView: null }],
    ["no answerWebViewBox", { ...complete, answerWebViewBox: null }],
    ["no watchWebViewDismissal", { ...complete, watchWebViewDismissal: null }],
    ["no watchWebViewLink", { ...complete, watchWebViewLink: null }],
    ["no setWebViewShown", { ...complete, setWebViewShown: null }],
    ["no setWebViewSelected", { ...complete, setWebViewSelected: null }],
    ["no logModule", { ...complete, logModule: null }],
    ["no logError", { ...complete, logError: null }],
    ["no logError member at all", Object.fromEntries(Object.entries(complete).filter(([t]) => t !== "logError"))],
    ["no writeStartupPhase", { ...complete, writeStartupPhase: null }]
  ];

  for (const [name, value] of incomplete)
    it(`refuses a bridge with ${name}`, () => {
      PreloadBridgeFixture.installValue(value);

      expect(() => TestBed.inject(PreloadBridgeService)).toThrowError(PreloadBridgeException);
    });

  it("accepts a complete bridge", () => {
    PreloadBridgeFixture.installValue(complete);

    expect(TestBed.inject(PreloadBridgeService).isMac).toBe(false);
    expect(TestBed.inject(PreloadBridgeService).windowKey).toBe("window-5d1f0c2e");
    expect(TestBed.inject(PreloadBridgeService).canBeTranslucent).toBe(true);
    expect(TestBed.inject(PreloadBridgeService).isElevated).toBe(true);
  });

  it("knows when it runs on macOS", () => {
    PreloadBridgeFixture.install("darwin");

    expect(TestBed.inject(PreloadBridgeService).isMac).toBe(true);
  });

  it("reports the appearance as JSON", () => {
    const bridge = PreloadBridgeFixture.install();

    TestBed.inject(PreloadBridgeService).notifyReady(new WindowAppearance("rgb(1, 2, 3)", "rgb(4, 5, 6)", "rgb(7, 8, 9)", 35));

    expect(bridge.appearances).toEqual([{ background: "rgb(1, 2, 3)", titleBar: "rgb(4, 5, 6)", titleBarText: "rgb(7, 8, 9)", titleBarHeight: 35, translucent: false, blurred: true }]);
  });

  it("reports a change of the appearance as JSON, apart from the first report", () => {
    const bridge = PreloadBridgeFixture.install();

    TestBed.inject(PreloadBridgeService).notifyAppearance(new WindowAppearance("rgb(1, 2, 3)", "rgb(4, 5, 6)", "rgb(7, 8, 9)", 35));

    expect(bridge.changes).toEqual([{ background: "rgb(1, 2, 3)", titleBar: "rgb(4, 5, 6)", titleBarText: "rgb(7, 8, 9)", titleBarHeight: 35, translucent: false, blurred: true }]);
    expect(bridge.appearances).toEqual([]);
  });

  it("passes close requests on until unsubscribed and answers them", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const requests: string[] = [];

    const unsubscribe = service.onCloseRequest((t, u) => requests.push(`${t}:${u}`));
    bridge.requestClose("first");
    bridge.requestClose("quit", "Ask");
    unsubscribe();
    bridge.requestClose("second");

    expect(requests).toEqual(["first:Close", "quit:Ask"]);
    expect(await service.answerCloseAsync("first", false, [new SaveFailure("Notes couldn't save", "The disk is full.", false)])).toBe(true);
    expect(await service.holdCloseAsync("quit")).toBe(true);
    expect(await service.setUnsavedTextAsync(true, ["1 0"])).toBe(true);
    expect([bridge.answers, bridge.holds, bridge.saveFailures]).toEqual([["first:false"], ["quit"], [[{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]]]);
  });

  it("asks for modules' saves in the other windows and refuses an answer that is no list of windows", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    bridge.moduleSaveProblems = [{ title: "Plan", failures: [{ title: "Notes", text: "The disk is full.", isKept: false, isSaving: true }] }, { title: "Note", failures: [] }];

    expect(await service.saveModulesElsewhereAsync())
      .toEqual([new WindowSaveFailures("Plan", [new SaveFailure("Notes", "The disk is full.", false, true)]), new WindowSaveFailures("Note", [])]);
    bridge.moduleSaveProblems = null;
    await expect(service.saveModulesElsewhereAsync()).rejects.toBeInstanceOf(PreloadBridgeException);
    for (const failures of [null, [{ title: "Notes", text: "", isKept: false }]]) {
      bridge.moduleSaveProblems = [{ title: "Plan", failures }];
      await expect(service.saveModulesElsewhereAsync()).rejects.toThrow();
    }
    expect(bridge.turnOffCalls).toEqual(["save", "save", "save", "save"]);
  });

  it("starts, commits and ends a switch to off, and reads and hears which input is held, refusing an answer that is none", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: InputHold[] = [];
    bridge.turnOffAnswers.push(false);
    bridge.commitAnswers.push(false);

    const answers = [await service.takeSwitchTurnAsync(), await service.startTurnOffAsync(["notes", "tasks"]), await service.commitSwitchAsync(), await service.endSwitchTurnAsync(true)];
    service.noteSwitchApplied(2);
    service.noteLateText();
    service.showTurnOff();
    const stop = service.onHoldInput(t => heard.push(t));
    bridge.holdInput(true, ["notes"]);
    for (const wrong of [null, [1]])
      expect(() => bridge.holdInput(true, wrong)).toThrow();
    stop();
    bridge.holdInput(false);
    bridge.inputHold = Promise.resolve({ isHeld: true, moduleIds: ["clock"], turn: 3 });

    expect([answers, bridge.turnOffCalls]).toEqual([[true, false, false, true], ["turn", "start notes,tasks", "commit", "end true", "applied 2", "late text", "show"]]);
    expect([heard, await service.readInputHoldAsync()]).toEqual([[new InputHold(true, ["notes"])], new InputHold(true, ["clock"], 3)]);
    for (const wrong of [null, { isHeld: true, moduleIds: [1], turn: null }]) {
      bridge.inputHold = Promise.resolve(wrong);
      await expect(service.readInputHoldAsync()).rejects.toThrow();
    }
  });

  it("hands unsaved texts over, reads the kept ones and forgets one", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const kept = new KeptText("plan", "Your note “Plan”", "Ship it.", true);
    bridge.keptTexts = [kept.toJson()];

    expect(await service.keepTextsAsync([{ module: "notes" }], false, ["1 1"])).toBe(true);
    expect(await service.readKeptTextsAsync("notes")).toEqual([kept]);
    expect(await service.forgetKeptTextAsync("notes", "plan")).toBe(true);
    bridge.keptTexts = null;
    expect(await service.readKeptTextsAsync("clock")).toEqual([]);
    expect(bridge.textCalls).toEqual(["keep [{\"module\":\"notes\"}] false", "read notes", "forget notes plan", "read clock"]);
  });

  it("passes an update's save requests on until unsubscribed and answers them with what did not save", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const requests: string[] = [];

    const unsubscribe = service.onUpdateSaveRequest(t => requests.push(t));
    bridge.requestUpdateSave("first");
    unsubscribe();
    bridge.requestUpdateSave("second");

    expect(requests).toEqual(["first"]);
    expect(await service.answerUpdateSaveAsync("first", ["Notes couldn't save"])).toBe(true);
    expect(bridge.updateSaveAnswers).toEqual(["first:Notes couldn't save"]);
  });

  it("reads and follows the startup state until unsubscribed, and passes the person's choice on", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.startup = { kind: "PreShellData", details: ["/data/old"] };
    const service = TestBed.inject(PreloadBridgeService);
    const states: string[] = [];

    const initial = await service.readStartupAsync();
    const unsubscribe = service.onStartup(t => states.push(t.kind));
    bridge.publishStartup({ kind: "Connecting", details: [] });
    unsubscribe();
    bridge.publishStartup({ kind: "Ready", details: [] });

    expect([initial.kind, initial.details]).toEqual(["PreShellData", ["/data/old"]]);
    expect(states).toEqual(["Connecting"]);
    expect(await service.actOnStartupAsync("moveAside")).toBe(true);
    expect(bridge.actions).toEqual(["moveAside"]);
  });

  it("keeps the window's layout through the main process and reads none before it is kept", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const before = await service.readLayoutAsync();
    await service.writeLayoutAsync({ version: 1 });
    const after = await service.readLayoutAsync();
    const write = vi.spyOn(bridge, "writeLayout");
    await service.writeLayoutAsync({ version: 1 }, { version: 2 }, "move-1");

    expect(before).toBeNull();
    expect(after).toEqual({ version: 1 });
    expect(write.mock.calls).toEqual([[{ version: 1 }, { version: 2 }, "move-1"]]);
  });

  it("reads each scheme independently and discards malformed replies to browser requests", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    vi.spyOn(bridge, "browserDefaults").mockResolvedValueOnce(null).mockResolvedValueOnce([true]).mockResolvedValueOnce([1, "yes"]);
    expect(await service.browserDefaultsAsync("browser", false)).toBeNull();
    expect(await service.browserDefaultsAsync("browser", false)).toBeNull();
    expect(await service.browserDefaultsAsync("browser", false)).toEqual({ http: null, https: null });
    const link = { address: "https://example.test/", isStartup: true };
    const file = { address: "file:///page.html", isStartup: false, instance: crypto.randomUUID() };
    const choose = vi.spyOn(bridge, "chooseBrowserFile");
    for (const answer of [null, {}, { address: 1 }, link, { ...file, instance: 1 }]) {
      choose.mockResolvedValueOnce(answer);
      expect(await service.chooseBrowserFileAsync("browser", "3")).toBeNull();
    }
    choose.mockResolvedValueOnce(file);
    expect(await service.chooseBrowserFileAsync("browser", "3")).toEqual({ address: file.address, instance: file.instance });
    vi.spyOn(bridge, "takeBrowserLinks").mockResolvedValueOnce(null).mockResolvedValueOnce([
      false, {}, { address: false }, { address: link.address }, { address: link.address, isStartup: "yes" }, link, { ...file, instance: 1 }, file
    ]);
    expect(await service.takeBrowserLinksAsync("browser")).toEqual([]);
    expect(await service.takeBrowserLinksAsync("browser")).toEqual([link, file]);
  });

  it("rejects a layout the main process could not read or write with the runtime's failure", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    vi.spyOn(bridge, "readLayout").mockResolvedValue({ failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } });
    vi.spyOn(bridge, "writeLayout").mockResolvedValue({ failure: { code: "Unavailable", message: "The runtime did not answer desktop.writeLayout in time." } });

    await expect(service.readLayoutAsync()).rejects.toThrow(new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime."));
    await expect(service.writeLayoutAsync({ version: 1 })).rejects.toThrow(new RuntimeRequestException("Unavailable", "The runtime did not answer desktop.writeLayout in time."));
  });

  it("passes a request on and resolves the runtime's payload", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.answer = { payload: { title: "Notes" } };

    const payload = await TestBed.inject(PreloadBridgeService).requestAsync("notes.open", { path: "/notes/a.md" });

    expect(payload).toEqual({ title: "Notes" });
    expect(bridge.requests).toEqual([["notes.open", { path: "/notes/a.md" }]]);
  });

  it("rejects a failed request with the failure's code, message and details, and one whose connection ended as disconnected", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    bridge.answer = { failure: { code: "NotFound", message: "There is no such note.", details: { path: "/notes/a.md" } } };

    const failure = await service.requestAsync("notes.open", null).catch((error: unknown) => error);
    bridge.answer = { failure: { code: "Unavailable", message: "The runtime did not answer notes.open in time." } };
    const bare = await service.requestAsync("notes.open", null).catch((error: unknown) => error);
    bridge.answer = { failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } };
    const disconnected = await service.requestAsync("notes.open", null).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RuntimeRequestException);
    expect([FailureFixture.of(failure, RuntimeRequestException).code, FailureFixture.of(failure, RuntimeRequestException).message, FailureFixture.of(failure, RuntimeRequestException).details])
      .toEqual(["NotFound", "There is no such note.", { path: "/notes/a.md" }]);
    expect([FailureFixture.of(bare, RuntimeRequestException).code, FailureFixture.of(bare, RuntimeRequestException).details]).toEqual(["Unavailable", undefined]);
    expect(bare).not.toBeInstanceOf(RuntimeDisconnectedException);
    expect(disconnected).toBeInstanceOf(RuntimeDisconnectedException);
  });

  it("sends nothing for a request whose signal aborted before it", async () => {
    const bridge = PreloadBridgeFixture.install();

    const failure = await TestBed.inject(PreloadBridgeService).requestAsync("notes.open", null, AbortSignal.abort()).catch((error: unknown) => error);
    const cancelled = FailureFixture.of(failure, RuntimeRequestException);

    expect([cancelled.code, cancelled.message]).toEqual(["Cancelled", "The request was cancelled."]);
    expect([bridge.requests, bridge.cancelledIds]).toEqual([[], []]);
  });

  it("cancels a request by its number and rejects it at once when its signal aborts, dropping the late answer, and leaves the others", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const cancellation = new AbortController();
    let failLate: (error: Error) => void = () => undefined;
    bridge.responses.set("notes.read", new Promise<unknown>((_resolve, reject) => {
      failLate = reject;
    }));
    bridge.answer = { payload: 1 };

    const read = service.requestAsync("notes.read", null, cancellation.signal).catch((error: unknown) => error);
    const other = service.requestAsync("notes.open", null, new AbortController().signal);
    cancellation.abort();
    const failure = await read;
    failLate(new Error("The answer came too late."));

    expect(FailureFixture.of(failure, RuntimeRequestException).code).toBe("Cancelled");
    expect(await other).toBe(1);
    expect(new Set(bridge.requestIds).size).toBe(2);
    expect(bridge.cancelledIds).toEqual([bridge.requestIds[0]]);
  });

  it("rejects a request as cancelled when its signal aborts after the answer arrived and before the part has it", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const cancellation = new AbortController();
    let answer: (value: unknown) => void = () => undefined;
    bridge.responses.set("notes.read", new Promise<unknown>(resolve => {
      answer = resolve;
    }));

    const read = service.requestAsync("notes.read", null, cancellation.signal).catch((error: unknown) => error);
    answer({ payload: 1 });
    cancellation.abort();

    expect(FailureFixture.of(await read, RuntimeRequestException).code).toBe("Cancelled");
  });

  it("cancels nothing when the part aborts the signal as it gets the answer", async () => {
    const bridge = PreloadBridgeFixture.install();
    const cancellation = new AbortController();
    bridge.answer = { payload: 1 };

    const answer = await TestBed.inject(PreloadBridgeService).requestAsync("notes.open", null, cancellation.signal).finally(() => cancellation.abort());

    expect([answer, bridge.cancelledIds]).toEqual([1, []]);
  });

  it("stops listening to a request's signal once the request is answered or fails", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const cancellation = new AbortController();
    bridge.answer = { payload: 1 };

    const answered = await service.requestAsync("notes.open", null, cancellation.signal);
    bridge.answer = { failure: { code: "NotFound", message: "There is no such note." } };
    const failure = await service.requestAsync("notes.open", null, cancellation.signal).catch((error: unknown) => error);
    cancellation.abort();

    expect([answered, FailureFixture.of(failure, RuntimeRequestException).code]).toEqual([1, "NotFound"]);
    expect(bridge.cancelledIds).toEqual([]);
  });

  it("stops listening to a request's signal once it aborts, while the answer is still to come", async () => {
    const bridge = PreloadBridgeFixture.install();
    const cancellation = new AbortController();
    bridge.responses.set("notes.read", new Promise<unknown>(() => undefined));

    const read = TestBed.inject(PreloadBridgeService).requestAsync("notes.read", null, cancellation.signal).catch((error: unknown) => error);
    cancellation.abort();
    const failure = await read;
    cancellation.signal.dispatchEvent(new Event("abort"));

    expect(FailureFixture.of(failure, RuntimeRequestException).code).toBe("Cancelled");
    expect(bridge.cancelledIds).toEqual([bridge.requestIds[0]]);
  });

  it("refuses an answer that is not a JSON object, or has no payload", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    bridge.answer = "payload";
    const text = service.requestAsync("notes.open", null).catch((error: unknown) => error);
    bridge.answer = {};
    const empty = service.requestAsync("notes.open", null).catch((error: unknown) => error);

    expect([await text, await empty].map(t => t instanceof JsonException)).toEqual([true, true]);
  });

  it("resolves a JSON payload as it came, without a copy, and copies one holding what JSON can't", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const payload = { title: "Notes", tags: ["a"] };
    bridge.answer = { payload };
    const same = await service.requestAsync("notes.open", null);
    bridge.answer = { payload: { title: "Notes", gone: undefined } };
    const copied = await service.requestAsync("notes.open", null);
    bridge.answer = { payload: { count: Number.NaN } };

    expect(same).toBe(payload);
    expect(copied).toStrictEqual({ title: "Notes" });
    await expect(service.requestAsync("notes.open", null)).rejects.toThrow(JsonException);
  });

  it("passes the runtime's events on until unsubscribed", () => {
    const bridge = PreloadBridgeFixture.install();
    const events: [string, unknown][] = [];

    const unsubscribe = TestBed.inject(PreloadBridgeService).onEvent((name, payload) => events.push([name, payload]));
    bridge.publishEvent("notes.changed", { path: "/notes/a.md" });
    unsubscribe();
    bridge.publishEvent("notes.changed", null);

    expect(events).toEqual([["notes.changed", { path: "/notes/a.md" }]]);
  });

  it("listens to the preload once, converts each event once however many listen, and calls only the listeners of its name", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const conversions = vi.spyOn(JsonReader, "toJsonValue");
    const heard: unknown[] = [];
    const record = (listener: string): ((payload: JsonValue) => number) => t => heard.push([listener, t]);
    const stops = [
      service.onEvent((name, payload) => heard.push(["every", name, payload])),
      service.onEvent((name, payload) => heard.push(["every again", name, payload])),
      service.onNamedEvent("notes.changed", record("notes")),
      service.onNamedEvent("notes.changed", record("notes again")),
      service.onNamedEvent("tasks.changed", record("tasks"))
    ];
    const listening = bridge.eventListenerCount;

    bridge.publishEvent("notes.changed", { id: 1 });
    const converted = conversions.mock.calls.length;
    for (const stop of stops)
      stop();
    bridge.publishEvent("notes.changed", { id: 2 });
    conversions.mockRestore();

    expect([listening, converted, bridge.eventListenerCount]).toEqual([1, 1, 0]);
    expect(heard).toEqual([
      ["every", "notes.changed", { id: 1 }],
      ["every again", "notes.changed", { id: 1 }],
      ["notes", { id: 1 }],
      ["notes again", { id: 1 }]
    ]);
  });

  it("converts no event only listeners of other names wait for, and listens to the preload again once a listener comes after every one stopped", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const conversions = vi.spyOn(JsonReader, "toJsonValue");
    const heard: JsonValue[] = [];

    const stopFirst = service.onNamedEvent("tasks.changed", t => heard.push(t));
    bridge.publishEvent("notes.changed", 1);
    const convertedForOthers = conversions.mock.calls.length;
    stopFirst();
    stopFirst();
    const listeningAfterStop = bridge.eventListenerCount;
    const stopSecond = service.onNamedEvent("tasks.changed", t => heard.push(t));
    stopFirst();
    bridge.publishEvent("tasks.changed", 2);
    stopSecond();
    conversions.mockRestore();

    expect([convertedForOthers, listeningAfterStop, bridge.eventListenerCount]).toEqual([0, 0, 0]);
    expect(heard).toEqual([2]);
  });

  it("asks the main process to show a file in its folder, and gives its refusal, or a refusal of its own for an answer that is neither", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const answers = [await service.showInFolderAsync("/home/ada/report.pdf")];
    bridge.showRefusal = "the path isn't absolute.";
    answers.push(await service.showInFolderAsync("report.pdf"));
    bridge.showRefusal = true;
    answers.push(await service.showInFolderAsync("/home/ada"));

    expect(answers).toEqual([null, "the path isn't absolute.", "the main process gave no reason."]);
    expect(bridge.shownFiles).toEqual(["/home/ada/report.pdf", "report.pdf", "/home/ada"]);
  });

  it("asks the main process to open a file in its default app, and gives its refusal, or a refusal of its own for an answer that is neither", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const answers = [await service.openFileAsync("/home/ada/notes.md")];
    bridge.openRefusal = "the file is marked executable, so it never opens.";
    answers.push(await service.openFileAsync("/home/ada/notes.txt"));
    bridge.openRefusal = true;
    answers.push(await service.openFileAsync("/home/ada/run.sh"));

    expect(answers).toEqual([null, "the file is marked executable, so it never opens.", "the main process gave no reason."]);
    expect(bridge.openedFiles).toEqual(["/home/ada/notes.md", "/home/ada/notes.txt", "/home/ada/run.sh"]);
  });

  it("reads the build, copies text, opens the log folder, the backups folder, the licenses and links, and installs the command through the main process", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const build = await service.readBuildAsync();
    const isCopied = await service.writeTextAsync("clock: Failed");
    const isOpened = await service.openLogFolderAsync();
    const isBackupsFolderOpened = await service.openBackupsFolderAsync();
    bridge.licensesOpened = Promise.resolve(false);
    const areLicensesOpened = await service.openLicensesAsync();
    const isLinkOpened = await service.openLinkAsync("https://example.com/");
    bridge.isLinkOpened = false;
    const isRefusedLinkOpened = await service.openLinkAsync("file:///etc/passwd");
    const isInstalled = await service.installCommandAsync();

    expect([build.productVersion, build.fingerprint, isCopied, isOpened, areLicensesOpened, isLinkOpened, isRefusedLinkOpened, isInstalled]).toEqual(["1.2.3", "abc123", true, true, false, true, false, true]);
    expect([isBackupsFolderOpened, bridge.backupsFolderOpens]).toEqual([true, 1]);
    expect([bridge.copied, bridge.logFolderOpens, bridge.licensesOpens, bridge.links, bridge.commandInstalls]).toEqual([["clock: Failed"], 1, 1, ["https://example.com/", "file:///etc/passwd"], 1]);
  });

  it("copies details through the main process, apart from plain text", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const isCopied = await service.copyDetailsAsync("Platform: win32 x64");
    bridge.isCopyAccepted = false;
    const isRefused = await service.copyDetailsAsync("Platform: linux x64");

    expect([isCopied, isRefused, bridge.copiedDetails, bridge.copied]).toEqual([true, false, ["Platform: win32 x64"], []]);
  });

  it("says when the main process opens one of the system's file dialogs, and not when it only asks for one, until nobody listens", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    let opened = 0;
    const stop = service.onFileDialogOpened(() => opened++);

    await service.chooseFolderAsync({});
    const asked = opened;
    bridge.publishFileDialogOpened();
    stop();
    bridge.publishFileDialogOpened();

    expect([asked, opened]).toEqual([0, 1]);
  });

  it("asks the main process for a folder, and answers null for a cancel or a reply that is not a path", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    bridge.folder = "/home/person/project";
    const chosen = await service.chooseFolderAsync({ folder: "/home/person" });
    bridge.folder = null;
    const cancelled = await service.chooseFolderAsync({});
    bridge.folder = 5;
    const invalid = await service.chooseFolderAsync({});

    expect([chosen, cancelled, invalid, bridge.folderChoices]).toEqual(["/home/person/project", null, null, 3]);
    expect(bridge.folderOptions).toEqual([{ folder: "/home/person" }, {}, {}]);
  });

  it("asks the main process for a file's path with only the options given, and answers null for a cancel or a reply that is not a path", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    bridge.filePath = "/opt/tools/agent.exe";
    const chosen = await service.chooseFilePathAsync({ extensions: ["exe"], folder: "/opt/tools" });
    bridge.filePath = null;
    const cancelled = await service.chooseFilePathAsync({ extensions: ["exe"] });
    bridge.filePath = 5;
    const invalid = await service.chooseFilePathAsync({});

    expect([chosen, cancelled, invalid]).toEqual(["/opt/tools/agent.exe", null, null]);
    expect(bridge.filePathChoices).toEqual([{ extensions: ["exe"], folder: "/opt/tools" }, { extensions: ["exe"] }, {}]);
  });

  it("asks the main process to grant the files the person picks or offers, with only the options given, and reads no answer as none", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const file = new File(["notes"], "notes.txt", { type: "text/plain" });

    bridge.fileGrants = { granted: [{ grant: "a".repeat(32), name: "report.pdf", mediaType: "application/pdf", size: 1204 }], refused: ["pipe was not given to the module: it is not a regular file."] };
    const chosen = await service.chooseFilesAsync("notes", { lifetime: 60_000, multiple: true });
    const offered = await service.grantFilesAsync("notes", [file], {});
    bridge.fileGrants = null;
    const refused = await service.chooseFilesAsync("notes", {});

    expect([chosen.files.map(t => `${t.grant[0]} ${t.name} ${t.mediaType} ${t.size}`), chosen.refused, offered.files.length, refused]).toEqual([
      ["a report.pdf application/pdf 1204"], ["pipe was not given to the module: it is not a regular file."], 1, IssuedFileGrants.none
    ]);
    expect(bridge.fileRequests).toEqual([
      ["chooseFiles", "notes", { lifetime: 60_000, multiple: true }],
      ["grantFiles", "notes", ["notes.txt"], {}],
      ["chooseFiles", "notes", {}]
    ]);
  });

  it("discards file grants through the runtime, at most 256 in one request, and sends nothing for none", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const grants = Array.from({ length: 257 }, (_, t) => t.toString(16).padStart(32, "0"));

    await service.discardFileGrantsAsync(grants);
    await service.discardFileGrantsAsync([]);

    expect(bridge.requests.map(([method, payload]) => `${method} ${FileGrantsDiscard.fromJson(payload).grants.length}`)).toEqual([
      "desktop.discardFileGrants 256", "desktop.discardFileGrants 1"
    ]);
  });

  it("asks the main process to save a file and reads its outcome, taking a reply it does not know as a failure", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const outcomes: FileSaveOutcome[] = [];
    for (const reply of ["Saved", "Cancelled", "Failed", "Written", null]) {
      bridge.saveOutcome = reply;
      outcomes.push(await service.saveFileAsync("photo.png", new Uint8Array([1, 2])));
    }

    expect(outcomes).toEqual([FileSaveOutcome.Saved, FileSaveOutcome.Cancelled, FileSaveOutcome.Failed, FileSaveOutcome.Failed, FileSaveOutcome.Failed]);
    expect(bridge.saves).toEqual(Array.from({ length: 5 }, () => ["photo.png", [1, 2]]));
  });

  it("copies a PNG image through the main process, draws a GIF as PNG first, and sends nothing for bytes it refuses", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0];
    const gif = Uint8Array.from(atob("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="), t => t.charCodeAt(0));

    const copied = await service.writeImageAsync(new Uint8Array(png));
    const drawn = await service.writeImageAsync(gif);
    const refused = await service.writeImageAsync(new TextEncoder().encode("not an image"));
    bridge.isImageCopyAccepted = false;
    const refusedByMain = await service.writeImageAsync(new Uint8Array(png));

    expect([copied, drawn, refused, refusedByMain]).toEqual([true, true, false, false]);
    expect(bridge.copiedImages.map(t => t.slice(0, 8))).toEqual([png.slice(0, 8), png.slice(0, 8)]);
    expect(bridge.copiedImages[0]).toEqual(png);
  });

  it("refuses a second image while one is being copied, and copies again once it is done", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0]);
    let release = (): void => undefined;
    bridge.imageCopyHold = new Promise<void>(resolve => release = resolve);

    const first = service.writeImageAsync(png);
    await vi.waitFor(() => expect(bridge.copiedImages.length).toBe(1));
    const second = await service.writeImageAsync(png);
    release();
    const answers = [await first, second, await service.writeImageAsync(png)];

    expect(answers).toEqual([true, false, true]);
    expect(bridge.copiedImages.length).toBe(2);
  });

  it("reads the update's state, follows its changes and acts on it through the main process, and names the processor", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.processor = "arm64";
    bridge.update = { kind: "Ready", version: "1.3.0", progress: null, checkedAt: null, reason: null, mustMove: false };
    const service = TestBed.inject(PreloadBridgeService);
    const states: string[] = [];

    const state = await service.readUpdateAsync();
    const stop = service.onUpdate(t => states.push(t.kind));
    bridge.publishUpdate({ kind: "Checking", version: null, progress: null, checkedAt: null, reason: null, mustMove: false });
    stop();
    bridge.publishUpdate({ kind: "UpToDate", version: null, progress: null, checkedAt: null, reason: null, mustMove: false });
    const isDone = await service.actOnUpdateAsync(UpdateAction.Restart);

    expect([state.kind, state.version, states, isDone, bridge.updateActions, service.processor]).toEqual(["Ready", "1.3.0", ["Checking"], true, ["Restart"], "arm64"]);
  });

  it("passes on the device's last appearance and keeps the window's", () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.appearance = { "desktop.mode": "Dark" };
    const service = TestBed.inject(PreloadBridgeService);

    service.keepAppearance({ "desktop.mode": "Light" });

    expect(service.initialAppearance).toEqual({ "desktop.mode": "Dark" });
    expect(bridge.keptAppearances).toEqual([{ "desktop.mode": "Light" }]);
  });

  it("reads the spelling languages the main process offers and keeps the window's spelling preferences", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.spelling = Promise.resolve({ languages: ["en-US"], fallback: "en-US" });
    const service = TestBed.inject(PreloadBridgeService);

    const offer = await service.readSpellingAsync();
    service.keepSpelling(true, ["en-US"]);

    expect([offer.languages, offer.fallback]).toEqual([["en-US"], "en-US"]);
    expect(bridge.keptSpellings).toEqual([[true, ["en-US"]]]);
  });

  it("passes on the main process's field menus as requests, and replaces or adds a word through the main process", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const requests: FieldMenuRequest[] = [];

    const stop = service.onFieldMenu(t => requests.push(t));
    bridge.publishFieldMenu({ x: 10, y: 20, isKeyboard: false, word: "wrold", suggestions: ["world"] });
    stop();
    bridge.publishFieldMenu({ x: 1, y: 2, isKeyboard: true, word: String.empty, suggestions: [] });
    const answers = [await service.replaceMisspellingAsync("world"), await service.addToDictionaryAsync("Noldova Desktop Sample")];

    expect(requests.map(t => [t.x, t.y, t.isKeyboard, t.toContext()])).toEqual([[10, 20, false, { word: "wrold", suggestions: ["world"] }]]);
    expect(answers).toEqual([true, true]);
    expect([bridge.replacements, bridge.addedWords]).toEqual([["world"], ["Noldova Desktop Sample"]]);
  });

  it("passes on why an update failed and leaves out anything but text", () => {
    const bridge = PreloadBridgeFixture.install();
    const reasons: string[] = [];

    const stop = TestBed.inject(PreloadBridgeService).onUpdateFailure(t => reasons.push(t));
    bridge.tellUpdateFailure(null);
    bridge.tellUpdateFailure("Another update is under way.");
    stop();
    bridge.tellUpdateFailure("Another update is under way.");

    expect(reasons).toEqual(["Another update is under way."]);
  });

  it("passes on the question about work in progress or its end, answers it and writes a module's log lines through the main process", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const questions: (QuitQuestion | null)[] = [];

    const stop = service.onQuitQuestion(t => questions.push(t));
    bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false });
    bridge.askToQuit(null);
    stop();
    bridge.askToQuit(null);
    const isTaken = await service.answerQuitAsync(QuitChoice.Wait, 3);
    service.logModule("clock", "Ticked");
    service.logError("clock", "Error: It broke.");
    service.writeStartupPhase("parts activated", 412.5);

    expect(questions.map(t => Object.isNull(t) ? null : [t.descriptions, t.isWaiting])).toEqual([[["Indexing the project"], true], null]);
    expect([isTaken, bridge.quitAnswers, bridge.logged, bridge.errorsLogged, bridge.startupPhases]).toEqual([true, ["Wait"], ["clock: Ticked"], [["clock", "Error: It broke."]],
      [new WrittenStartupPhase("parts activated", 412.5)]]);
  });

  it("reads a module's downloads, none when the main process gives no list, and acts on one, answering what the main process did", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const id = "1";
    const download = new WebViewDownload(id, "1", "https://example.com/report.pdf", "report.pdf", "/downloads/report.pdf", "application/pdf", 1024, 2048, true,
      WebViewDownloadState.Progressing);

    bridge.webViewDownloads = [download.toJson()];
    const listed = await service.readWebViewDownloadsAsync("notes");
    bridge.webViewDownloads = null;
    const none = await service.readWebViewDownloadsAsync("notes");
    bridge.webViewDownloads = [{ id: "2" }];
    const malformed = await service.readWebViewDownloadsAsync("notes").catch((error: unknown) => error);
    const paused = await service.actOnWebViewDownloadAsync("notes", "1", WebViewDownloadAction.Pause);
    bridge.isDownloadActed = false;
    const refused = await service.actOnWebViewDownloadAsync("notes", "1", WebViewDownloadAction.Open);

    expect([listed, none, malformed instanceof Error]).toEqual([[download], [], true]);
    expect([paused, refused]).toEqual([true, false]);
    expect(bridge.webViewCalls).toEqual(["downloads notes", "downloads notes", "downloads notes", "download notes 1 Pause", "download notes 1 Open"]);
  });

  it("answers a page's question and reads, sets and clears what the person chose for sites, none when the main process gives no list", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const choice = new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Block);

    bridge.webViewPermissions = [choice.toJson()];
    const listed = await service.readWebViewPermissionsAsync("notes", "one");
    bridge.webViewPermissions = null;
    const none = await service.readWebViewPermissionsAsync("notes", "one");
    const done = [await service.answerWebViewPermissionAsync("notes", "1", "2", WebViewPermissionAnswer.AllowOnce), await service.setWebViewPermissionAsync("notes", "one", choice),
      await service.clearWebViewPermissionsAsync("notes", "one", null)];

    expect([listed, none, done]).toEqual([[choice], [], [true, true, true]]);
    expect(bridge.webViewCalls).toEqual(["permissions notes one", "permissions notes one", "permission notes 1 2 AllowOnce",
      `set-permission notes one ${JSON.stringify(choice.toJson())}`, "clear-permissions notes one null"]);
  });

  it("answers a site's question for a name and password", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const isTaken = await service.answerWebViewSignInAsync("notes", "1", "2", "ada", "word");

    expect(isTaken).toBe(true);
    expect(bridge.webViewCalls).toEqual(["sign-in notes 1 2 ada word"]);
  });

  it("mutes a view", async () => {
    const bridge = PreloadBridgeFixture.install();

    const isTaken = await TestBed.inject(PreloadBridgeService).muteWebViewAsync("notes", "1", true);

    expect([isTaken, bridge.webViewCalls]).toEqual([true, ["mute notes 1 true"]]);
  });

  it("answers a link's question", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const isTaken = await service.answerWebViewAppLinkAsync("notes", "1", "2", true);

    expect(isTaken).toBe(true);
    expect(bridge.webViewCalls).toEqual(["app-link notes 1 2 true"]);
  });

  it("opens a page whose certificate isn't trusted", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const isTaken = await service.openUntrustedWebViewAsync("notes", "1", "2");

    expect(isTaken).toBe(true);
    expect(bridge.webViewCalls).toEqual(["untrusted notes 1 2"]);
  });

  it("opens, attaches and drives web views through the main process, reading only its answers' and events' wire forms", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const pane = new WebViewPane(QualifiedName.parse("notes.note"), "plan");
    const events: string[] = [];

    const opened = await service.openWebViewAsync("notes", pane, "workspace-1", "Notes' browser", new WebViewDownloadRules(WebViewDownloads.Ask, true), new WebViewHistoryRules("tab-1", true, "7", true, true));
    bridge.openedViewKeys = ["Mod+L", "F6"];
    const withKeys = await service.openWebViewAsync("notes", pane, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules());
    bridge.openedViewKeys = undefined;
    bridge.webViewPartition = "";
    const blank = await service.openWebViewAsync("notes", pane, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules());
    bridge.webViewPartition = 7;
    const notText = await service.openWebViewAsync("notes", pane, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules()).catch((error: unknown) => error);
    bridge.isWebViewOpened = false;
    const refused = await service.openWebViewAsync("notes", pane, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules());
    const opens = bridge.webViewCalls.splice(0);
    const attached: boolean[] = [];
    for (const answer of [{ isAttached: true }, { isAttached: false }, { isAttached: "yes" }, {}, null]) {
      bridge.webViewAttached = Promise.resolve(answer);
      attached.push(await service.attachWebViewAsync("notes", "1", 7));
    }
    const navigation = await service.navigateWebViewAsync("notes", "1", "https://example.com/", false, true, false, false);
    bridge.webViewAnswer = null;
    const unknown = await Promise.all([service.actOnWebViewAsync("notes", "1", WebViewAction.Back), service.navigateWebViewAsync("notes", "1", "https://example.org/", false, false, false, true)]);
    service.setWebViewShortcuts([KeyChord.parse("Mod+K"), KeyChord.parse("Mod+Shift+P")]);
    const stop = service.onWebViewEvent(t => events.push(`${t.view} ${t.kind}`));
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Crashed" });
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Exploded" });
    stop();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Closed" });

    expect([opened?.view.id, opened?.view.module, opened?.view.pane.equals(pane), opened?.view.profileKey, opened?.partition]).toEqual(["1", "notes", true, "workspace-1", "persist:notes.workspace-1"]);
    expect([opened?.keys, withKeys?.keys.map(t => t.text)]).toEqual([[], ["Mod+L", "F6"]]);
    expect([blank, notText instanceof Error, refused]).toEqual([null, true, null]);
    expect(opens.filter(t => !t.startsWith("open"))).toEqual(["close notes 3 keeping its session"]);
    expect(opens.slice(0, 2)).toEqual(["open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1 as Notes' browser downloads Ask true false history tab-1 true 7 true true",
      "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1"]);
    expect(attached).toEqual([true, false, false, false, false]);
    expect([navigation?.kind, ...unknown]).toEqual([WebViewNavigationKind.Started, null, null]);
    expect(bridge.webViewKeys).toEqual([["Mod+K", "Mod+Shift+P"]]);
    expect(events).toEqual(["1 Crashed"]);
    expect(bridge.webViewCalls).toEqual([...Array.from({ length: 5 }, () => "attach notes 1 7"),
      "navigate notes 1 https://example.com/ pressed", "act notes 1 Back", "navigate notes 1 https://example.org/ local"]);
  });

  it("passes a link press without a referrer and returns the network site that needs approval", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const origin = "https://office.example.com";
    bridge.webViewAnswer = { kind: "Refused", origin, isUnreachable: true, isOnNetwork: true };

    const answer = await service.navigateWebViewAsync("notes", "1", origin + "/report", false, true, false, false, null, undefined, false, "press-1");

    expect(bridge.webViewCalls).toEqual(["navigate notes 1 https://office.example.com/report pressed of null link press-1"]);
    expect([answer?.kind, answer?.origin, answer?.isOnNetwork]).toEqual([WebViewNavigationKind.Refused, origin, true]);
  });

  it("zooms and finds in a web view through the main process, reading only a finite factor, whole counts and a timed-out search", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const zoom = async (answer: unknown): Promise<number | null> => {
      bridge.webViewZoom = answer;
      return service.zoomWebViewAsync("notes", "1", "in");
    };
    const find = async (answer: unknown): Promise<unknown> => {
      bridge.webViewFound = Promise.resolve(answer);
      return service.findInWebViewAsync("notes", "1", { text: "plan", matchCase: true });
    };

    const factors = [await zoom(1.25), await zoom(Number.NaN), await zoom("1"), await zoom(null)];
    const found = [await find({ matches: 3, active: 2 }), await find(null), await find([3, 2]), await find({ matches: 1.5, active: 0 }), await find({ matches: 3, active: "2" }), await find({ isTimedOut: true }), await find({ matches: 3, active: 2, isTimedOut: false }), await find({ isTimedOut: false }), await find({ isTimedOut: "yes" }), await find({ isEnded: true }), await find({ matches: 3, active: 2, isEnded: false }), await find({ isEnded: false }), await find({ isEnded: "yes" })];
    await service.findInWebViewAsync("notes", "1", "next");

    expect(factors).toEqual([1.25, null, null, null]);
    expect(found).toEqual([{ matches: 3, active: 2, isTimedOut: false, isEnded: false }, null, null, null, null, { matches: 0, active: 0, isTimedOut: true, isEnded: false }, { matches: 3, active: 2, isTimedOut: false, isEnded: false }, null, null, { matches: 0, active: 0, isTimedOut: false, isEnded: true }, { matches: 3, active: 2, isTimedOut: false, isEnded: false }, null, null]);
    expect(bridge.webViewCalls.slice(0, 2)).toEqual(["zoom notes 1 in", "zoom notes 1 in"]);
    expect(bridge.webViewCalls.slice(4, 5)).toEqual(["find notes 1 {\"text\":\"plan\",\"matchCase\":true}"]);
    expect(bridge.webViewCalls.at(-1)).toBe("find notes 1 \"next\"");
  });

  it("reads only an answer it knows when a web view is asked to sleep", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const answers: unknown[] = [];

    for (const answer of ["Asleep", "TypedText", "Gone", null, 1]) {
      bridge.webViewSleep = Promise.resolve(answer);
      answers.push(await service.sleepWebViewAsync("notes", "1", false));
    }

    expect(answers).toEqual(["Asleep", "TypedText", null, null, null]);
  });

  it("reads everything a web view would lose in a move, an answer it doesn't know as unclear", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const answers: unknown[] = [];

    for (const answer of [["Sending", "TypedText"], ["Gone"], [], null]) {
      bridge.moveLosses = answer;
      answers.push(await service.readWebViewMoveLossesAsync("notes", "1"));
    }

    expect(answers).toEqual([["Sending", "TypedText"], ["Unclear"], [], []]);
    expect(bridge.moveLossReads).toEqual(["notes/1", "notes/1", "notes/1", "notes/1"]);
  });

  it("protects a prefix in a page and from agent input without treating it as Close tab", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const pair = KeyChord.parseDefault("Mod+E W");

    service.setAppShortcuts([[pair, "desktop.closeTab"]]);
    service.setWebViewShortcuts([pair]);

    expect(bridge.appShortcuts).toEqual([{ shortcuts: [{ key: "Mod+E", command: null, isGlobal: false }] }]);
    expect(bridge.webViewKeys).toEqual([["Mod+E W"]]);
  });

  it("gives the main process the window's keys with their commands as an app shortcut list", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    service.setAppShortcuts([[KeyChord.parse("Mod+B"), "desktop.toggleLeftDock"], [KeyChord.parse("F6"), "notes.newNote"]]);

    expect(bridge.appShortcuts).toEqual([{ shortcuts: [
      { key: "Mod+B", command: "desktop.toggleLeftDock", isGlobal: false },
      { key: "F6", command: "notes.newNote", isGlobal: false }
    ] }]);
  });

  it("passes on a shortcut pressed in a web view as a cancelable key press and answers each one, declined for one that isn't a whole key stroke", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const presses: string[] = [];
    const stroke = { key: "k", code: "KeyK", ctrlKey: true, altKey: false, shiftKey: true, metaKey: false, press: 1 };

    const stop = service.onWebViewShortcut((t, isInPopUp) => presses.push(`${t.type} ${t.key} ${t.code} ${t.ctrlKey} ${t.altKey} ${t.shiftKey} ${t.metaKey} ${t.cancelable} ${isInPopUp}`) > 0);
    bridge.publishWebViewShortcut(null);
    bridge.publishWebViewShortcut(stroke);
    bridge.publishWebViewShortcut({ ...stroke, press: 8, isInPopUp: true });
    for (const value of [{}, "k", { ...stroke, key: 1, press: 2 }, { ...stroke, code: null, press: 3 }, { ...stroke, ctrlKey: 1, press: 4 }, { ...stroke, altKey: null, press: 5 },
      { ...stroke, shiftKey: "yes", press: 6 }, { ...stroke, metaKey: "no", press: 7 }])
      bridge.publishWebViewShortcut(value);
    stop();
    bridge.publishWebViewShortcut(stroke);

    expect(presses).toEqual(["keydown k KeyK true false true false true false", "keydown k KeyK true false true false true true"]);
    expect(bridge.shortcutAnswers).toEqual([[1, true], [8, true], [null, false], [null, false], [2, false], [3, false], [4, false], [5, false], [6, false], [7, false]]);
  });

  it("answers both presses of a pair while the page remains in full screen", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const fullScreen = new FullScreenFixture();
    try {
      service.onWebViewShortcut(t => t.ctrlKey ? "waiting" : true);
      const first = { key: "e", code: "KeyE", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, press: 1, isPairPress: true };
      bridge.publishWebViewShortcut(first);
      bridge.publishWebViewShortcut({ ...first, key: "x", code: "KeyX", ctrlKey: false, press: 2 });

      expect(bridge.shortcutAnswers).toEqual([[1, "waiting"], [2, true]]);
      expect(fullScreen.exits.mock.calls).toHaveLength(0);
    }
    finally {
      fullScreen.clear();
    }
  });

  it("cancels the wait from a view without answering a press or leaving full screen", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const fullScreen = new FullScreenFixture();
    const heard: string[] = [];
    try {
      const stop = service.onWebViewShortcut(t => heard.push(t.key) > 0, () => heard.push("cancel"));
      bridge.publishWebViewShortcut(null);
      stop();
      bridge.publishWebViewShortcut(null);

      expect(heard).toEqual(["cancel"]);
      expect(bridge.shortcutAnswers).toEqual([]);
      expect(fullScreen.exits.mock.calls).toHaveLength(0);
    }
    finally {
      fullScreen.clear();
    }
  });

  it("delivers shortcuts, close requests, quit questions and failed updates in order once the document has left full screen", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];
    const fullScreen = new FullScreenFixture();
    try {
      service.onWebViewShortcut(t => heard.push(`shortcut ${t.key}`) > 0);
      service.onCloseRequest((t, u) => heard.push(`${u} ${t}`));
      service.onQuitQuestion(t => heard.push(`quit ${t?.descriptions.join() ?? "ended"}`));
      service.onUpdateFailure(t => heard.push(`failed ${t}`));

      bridge.publishWebViewShortcut({ key: "k", code: "KeyK", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, press: 1 });
      bridge.requestClose("1");
      bridge.requestClose("2", "Ask");
      bridge.askToQuit({ descriptions: ["Indexing"], isWaiting: false, isUpdate: false });
      bridge.askToQuit(null);
      bridge.tellUpdateFailure("No connection");
      const during = [heard.length, bridge.shortcutAnswers.length, fullScreen.exits.mock.calls.length];
      await fullScreen.endAsync();

      expect(during).toEqual([0, 0, 1]);
      expect(heard).toEqual(["shortcut k", "Close 1", "Ask 2", "quit Indexing", "quit ended", "failed No connection"]);
      expect(bridge.shortcutAnswers).toEqual([[1, true]]);
    }
    finally {
      fullScreen.clear();
    }
  });

  it.each(["Save", "Keep"])("hears %s of a quit that goes on by itself at once, and leaves full screen meanwhile", kind => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];
    const fullScreen = new FullScreenFixture();
    try {
      service.onCloseRequest((t, u) => heard.push(`${u} ${t}`));

      bridge.requestClose("1", kind);

      expect(heard).toEqual([`${kind} 1`]);
      expect(fullScreen.exits).toHaveBeenCalledTimes(1);
    }
    finally {
      fullScreen.clear();
    }
  });

  it("answers a web view's shortcut as declined when the window doesn't run it, or when running it throws", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const stroke = { key: "t", code: "KeyT", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };
    const fault = new TypeError("A bug in the command.");
    let thrown: unknown = null;

    const stopDeclining = service.onWebViewShortcut(() => false);
    bridge.publishWebViewShortcut({ ...stroke, press: 1 });
    stopDeclining();
    const stopThrowing = service.onWebViewShortcut(() => {
      throw fault;
    });
    try {
      bridge.publishWebViewShortcut({ ...stroke, press: 2 });
    }
    catch (error) {
      thrown = error;
    }
    stopThrowing();

    expect([thrown, bridge.shortcutAnswers]).toEqual([fault, [[1, false], [2, false]]]);
  });

  it("passes on each notice of a web view's agent input, skipping one that isn't whole or names no kind it knows, releases a view's focus and passes on a press on a view through the bridge", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const inputs: string[] = [];
    const input = { module: "browser", view: "3", kind: "Start" };

    const stop = service.onWebViewInput(t => inputs.push(`${t.module} ${t.view} ${t.kind}`));
    bridge.publishWebViewInput(input);
    bridge.publishWebViewInput({ ...input, kind: "Press" });
    for (const value of [null, "3", { ...input, module: 1 }, { ...input, view: null }, { ...input, kind: "start" }, { ...input, kind: true }])
      bridge.publishWebViewInput(value);
    stop();
    bridge.publishWebViewInput(input);
    service.releaseWebViewFocus("browser", "3");
    service.pressWebView("browser", "3", { kind: "mouseDown" });

    expect(inputs).toEqual(["browser 3 Start", "browser 3 Press"]);
    expect(bridge.webViewCalls).toEqual(["release browser 3", "press browser 3 {\"kind\":\"mouseDown\"}"]);
  });

  it("passes on each press back or forward with its place in the window, skipping one that isn't whole or asks for something else", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];

    const stop = service.onHistoryPress(t => heard.push(`${t.action} ${t.x} ${t.y}`));
    for (const value of [{ action: "Back", x: 0.5, y: 0.25 }, { action: "Forward", x: 0, y: 1 }, null, { action: "Reload", x: 0, y: 0 }, { action: "Back", x: "0", y: 0 }, { action: "Back", x: 0 }])
      bridge.publishHistoryPress(value);
    stop();
    bridge.publishHistoryPress({ action: "Back", x: 0, y: 0 });

    expect(heard).toEqual(["Back 0.5 0.25", "Forward 0 1"]);
  });

  it("passes on that a view's site is held, with whether a Debian package helps, skipping one that doesn't say it, and that the view left it", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];
    const input = { module: "browser", view: "3", kind: "SitesHeld" };

    service.onWebViewInput(t => heard.push(`${t.kind} ${t.offersDebianPackage}`));
    for (const offersDebianPackage of [true, false, undefined, null, "true"])
      bridge.publishWebViewInput({ ...input, offersDebianPackage });
    bridge.publishWebViewInput({ ...input, kind: "SitesLeft" });

    expect(heard).toEqual(["SitesHeld true", "SitesHeld false", "SitesLeft undefined"]);
  });

  it("passes on a swipe's way and its end, skipping one that says neither", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];

    service.onWebViewInput(t => heard.push(`${t.kind} ${t.action}`));
    for (const action of ["Back", "Forward", null, "Reload", 1, undefined])
      bridge.publishWebViewInput({ module: "browser", view: "3", kind: "Swipe", action });

    expect(heard).toEqual(["Swipe Back", "Swipe Forward", "Swipe null"]);
  });

  it("passes on a page's box and its end, skipping one that isn't whole, and gives its answer through the bridge", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];
    const input = { module: "browser", view: "3", kind: "Box" };
    const box = { id: 2, kind: "Prompt", host: "example.com", text: "Name?", preset: "Untitled", offersStop: false };

    service.onWebViewInput(t => heard.push(`${t.kind} ${t.box?.id ?? String.empty} ${t.box?.title ?? String.empty} ${t.id ?? String.empty}`));
    for (const sent of [box, undefined, null, {}, { ...box, id: "2" }, { ...box, kind: "Other" }, { ...box, host: 1 }, { ...box, text: null }, { ...box, preset: null }, { ...box, offersStop: 0 }])
      bridge.publishWebViewInput({ ...input, box: sent });
    for (const id of [2, "2", undefined])
      bridge.publishWebViewInput({ ...input, kind: "BoxEnded", id });
    service.answerWebViewBox("browser", "3", { id: 2, outcome: "Shown" });

    expect(heard).toEqual(["Box 2 example.com asks ", "BoxEnded   2"]);
    expect(bridge.webViewCalls).toEqual(["box browser 3 {\"id\":2,\"outcome\":\"Shown\"}"]);
  });

  it("passes on what ended a wait for the person's click or Escape in a view with the wait's number, skipping one that isn't whole, and starts and ends a wait through the bridge", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: string[] = [];
    const input = { module: "browser", view: "3", kind: "Dismissed", dismissal: { watch: 2, reason: "Escape" } };

    service.onWebViewInput(t => heard.push(`${t.kind} ${t.dismissal?.watch ?? String.empty} ${t.dismissal?.reason ?? String.empty}`));
    bridge.publishWebViewInput(input);
    for (const dismissal of [undefined, null, {}, { watch: 2 }, { watch: "2", reason: "Click" }, { watch: 2, reason: "Key" }])
      bridge.publishWebViewInput({ ...input, dismissal });
    bridge.publishWebViewInput({ ...input, kind: "Press" });
    service.watchWebViewDismissal("browser", "3", 2);
    service.watchWebViewDismissal("browser", "3", null);

    expect(heard).toEqual(["Dismissed 2 Escape", "Press  "]);
    expect(bridge.webViewCalls).toEqual(["dismissal browser 3 2", "dismissal browser 3 null"]);
  });

  it("passes on the address of the link the person points at in a view, or null, skipping anything else, and starts and ends telling it through the bridge", () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const heard: unknown[] = [];
    const input = { module: "browser", view: "3", kind: "Link" };
    const address = "https://example.com/a";

    service.onWebViewInput(t => heard.push(t.link));
    for (const link of [{ address, pointer: { x: 4, y: 5.5 } }, { address, pointer: null }, null, undefined, 1, {}, address, { address }, { address, pointer: { x: 4 } }])
      bridge.publishWebViewInput({ ...input, link });
    service.watchWebViewLink("browser", "3", true);
    service.watchWebViewLink("browser", "3", false);

    expect(heard).toEqual([{ address, pointer: { x: 4, y: 5.5 } }, { address, pointer: null }, null]);
    expect(bridge.webViewCalls).toEqual(["link browser 3 true", "link browser 3 false"]);
  });

  it("reads whether the window is in full screen, counting anything but a yes as no, and passes on each yes or no it reports", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const reports: boolean[] = [];
    const reads: boolean[] = [];

    for (const value of [true, null])
      reads.push(await service.readFullScreenAsync().finally(() => bridge.fullScreen = Promise.resolve(value)));
    reads.push(await service.readFullScreenAsync());
    const stop = service.onFullScreen(t => reports.push(t));
    bridge.changeFullScreen(true);
    bridge.changeFullScreen("yes");
    bridge.changeFullScreen(false);
    stop();
    bridge.changeFullScreen(true);

    expect(reads).toEqual([false, true, false]);
    expect(reports).toEqual([true, false]);
  });

  it("reads whether the window is maximized, counting anything but a yes as no, and passes on each yes or no it reports", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const reports: boolean[] = [];
    const reads: boolean[] = [];

    for (const value of [true, null])
      reads.push(await service.readMaximizedAsync().finally(() => bridge.maximized = Promise.resolve(value)));
    reads.push(await service.readMaximizedAsync());
    const stop = service.onMaximized(t => reports.push(t));
    bridge.changeMaximized(true);
    bridge.changeMaximized("yes");
    bridge.changeMaximized(false);
    stop();
    bridge.changeMaximized(true);

    expect(reads).toEqual([false, true, false]);
    expect(reports).toEqual([true, false]);
  });

  it("reads whether the window is in front, counting anything but a yes as no, and passes on each yes or no it reports", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const reports: boolean[] = [];
    const reads: boolean[] = [];

    for (const value of [false, null])
      reads.push(await service.readInFrontAsync().finally(() => bridge.inFront = Promise.resolve(value)));
    reads.push(await service.readInFrontAsync());
    const stop = service.onInFront(t => reports.push(t));
    bridge.changeInFront(true);
    bridge.changeInFront("yes");
    bridge.changeInFront(false);
    stop();
    bridge.changeInFront(true);

    expect(reads).toEqual([true, false, false]);
    expect(reports).toEqual([true, false]);
  });

  it("passes the microphone's button and its end on, and takes only a state it knows and a loudness that is a number", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const states: MicrophoneState[] = [];
    const levels: number[] = [];

    const unknown = await service.readMicrophoneAsync();
    bridge.microphone = Promise.resolve("Listening");
    const known = await service.readMicrophoneAsync();
    const stopStates = service.onMicrophoneState(t => states.push(t));
    const stopLevels = service.onMicrophoneLevel(t => levels.push(t));
    for (const state of ["Starting", "Recording", null])
      bridge.changeMicrophone(state);
    for (const level of [0.25, "loud", null])
      bridge.hearMicrophone(level);
    stopStates();
    stopLevels();
    bridge.changeMicrophone("Off");
    bridge.hearMicrophone(0.5);
    service.placeMicrophone({ x: 1, y: 2, width: 3, height: 4 });
    service.placeMicrophone(null);
    service.stopMicrophone();

    expect([unknown, known]).toEqual([MicrophoneState.Unavailable, MicrophoneState.Listening]);
    expect(states).toEqual([MicrophoneState.Starting, MicrophoneState.Unavailable, MicrophoneState.Unavailable]);
    expect(levels).toEqual([0.25]);
    expect(bridge.microphonePlaces).toEqual([{ x: 1, y: 2, width: 3, height: 4 }, null]);
    expect(bridge.microphoneStops).toBe(1);
  });

  it("asks the main process to act on the window, counting anything but a yes as refused", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    const done = await service.actOnWindowAsync(WindowAction.Minimize);
    bridge.windowAnswer = null;
    const refused = await service.actOnWindowAsync(WindowAction.Close);

    expect([done, refused]).toEqual([true, false]);
    expect(bridge.windowActions).toEqual(["Minimize", "Close"]);
  });

  it("reads and follows the app's other windows, and moves tabs and the window through the main process", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const windows: string[][] = [];
    const move = { x: 4, y: 5 };
    bridge.otherWindows = Promise.resolve([{ key: "second", title: "Second" }]);

    const read = await service.readOtherWindowsAsync();
    const stop = service.onOtherWindows(t => windows.push(t.map(({ key, title }) => `${key} ${title}`)));
    bridge.changeOtherWindows([{ key: "third", title: "Third" }]);
    stop();
    bridge.changeOtherWindows([]);
    const answers = [
      await service.moveWindowAsync(12, 34), await service.dragTabsAsync(new WindowPoint(1.4, 2.6), true), await service.dragTabsAsync(null), await service.moveTabsAsync(move),
      await service.hasActiveDownloadsAsync()
    ];

    expect(read.map(({ key, title }) => [key, title])).toEqual([["second", "Second"]]);
    expect(windows).toEqual([["third Third"]]);
    expect(answers).toEqual([true, false, false, true, false]);
    expect(bridge.windowMoves).toEqual([[12, 34]]);
    expect(bridge.tabPoints).toEqual([{ x: 1, y: 3, isSet: true }, null]);
    expect(bridge.tabMoves).toEqual([move]);
  });

  it("passes on where tabs of another window are held over this one, and answers for the tabs that arrive", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const points: (readonly [WindowPoint | null, boolean])[] = [];
    const taken: string[] = [];
    const released: string[] = [];
    const decided: boolean[] = [];
    const stops = [service.onTabsOver((t, isSet) => points.push([t, isSet])), service.onTabsArrived(t => t.readBoolean("isWanted") ? () => void released.push(t.readString("id")) : null, async (t, answerAsync) => {
      taken.push(t.readString("id"));
      decided.push(await answerAsync(t.readString("id") === "first" ? { version: 3 } : null));
    })];

    bridge.dragTabsOver({ x: 7, y: 8, isSet: true });
    bridge.dragTabsOver(null);
    bridge.bringTabs({ id: "first", isWanted: true });
    bridge.bringTabs({ id: "second", isWanted: false });
    bridge.bringTabs({ id: "failing", isWanted: true });
    for (const stop of stops)
      stop();
    bridge.dragTabsOver({ x: 9, y: 9, isSet: false });
    bridge.bringTabs({ id: "third", isWanted: true });
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(3));

    expect(points).toEqual([[new WindowPoint(7, 8), true], [null, false]]);
    expect([bridge.tabClaims, taken]).toEqual([["first", "failing"], ["first", "failing"]]);
    await vi.waitFor(() => expect(decided).toEqual([true, false]));
    await vi.waitFor(() => expect(released).toEqual(["first", "failing"]));
    expect(bridge.tabAnswers.toSorted(([t], [u]) => t.localeCompare(u))).toEqual([["failing", false], ["first", true], ["second", false]]);
    expect(bridge.arrivedLayouts).toEqual([{ version: 3 }]);
  });

  it("takes no tabs whose window stopped waiting for this one", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const taken = vi.fn(async (_: JsonReader, answerAsync: (layout: JsonObject | null) => Promise<boolean>) => void await answerAsync({ version: 3 }));
    const release = vi.fn();
    service.onTabsArrived(() => release, taken);
    const claim = vi.spyOn(bridge, "claimTabsArrived");

    bridge.isStillWaiting = false;
    bridge.bringTabs({ id: "late" });
    await Promise.all(claim.mock.results.map(t => t.value as Promise<boolean>));
    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
    bridge.isStillWaiting = true;
    bridge.bringTabs({ id: "next" });
    await vi.waitFor(() => expect(bridge.tabAnswers).toEqual([["next", true]]));

    expect(taken).toHaveBeenCalledTimes(1);
  });

  it("takes the path the window was opened with, counting anything but a path as none", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);

    bridge.openPath = "/home/person/notes";
    const taken = await service.takeOpenPathAsync(true);
    bridge.openPath = " ";
    const blank = await service.takeOpenPathAsync(false);
    bridge.openPath = 5;
    const number = await service.takeOpenPathAsync(true);

    expect([taken, blank, number]).toEqual(["/home/person/notes", null, null]);
    expect(bridge.openPathTakes).toEqual([true, false, true]);
  });

  it("reads whether the main process can show its tray icon, counting anything but a no as yes, and passes on each yes or no it reports", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const reports: boolean[] = [];
    const reads: boolean[] = [];

    for (const value of [false, true, null])
      reads.push(await service.readTrayAvailableAsync().finally(() => bridge.trayAvailable = Promise.resolve(value)));
    reads.push(await service.readTrayAvailableAsync());
    const stop = service.onTrayAvailable(t => reports.push(t));
    bridge.changeTrayAvailable(false);
    bridge.changeTrayAvailable("no");
    bridge.changeTrayAvailable(true);
    stop();
    bridge.changeTrayAvailable(false);

    expect(reads).toEqual([true, false, true, true]);
    expect(reports).toEqual([false, true]);
  });

  it("reads whether the system blocks the app's notifications, counting anything but a yes as no, passes on each yes or no and opens the system's settings", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(PreloadBridgeService);
    const [reports, reads]: [boolean[], boolean[]] = [[], []];

    for (const value of [true, false, null]) {
      bridge.notificationsBlocked = Promise.resolve(value);
      reads.push(await service.readNotificationsBlockedAsync());
    }
    const stop = service.onNotificationsBlocked(t => reports.push(t));
    for (const value of [true, "no", false])
      bridge.changeNotificationsBlocked(value);
    stop();
    bridge.changeNotificationsBlocked(true);
    const opened = await service.openNotificationSettingsAsync();

    expect([reads, reports, opened, bridge.notificationSettingsOpened]).toEqual([[true, false, false], [true, false], true, 1]);
  });

  it("refuses a kept layout that is not a JSON object", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.layout = [1, 2];

    await expect(TestBed.inject(PreloadBridgeService).readLayoutAsync()).rejects.toThrow(JsonException);
  });
});
