/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { PreloadSettings } from "../src/models/preload-settings.js";
import { FakePreloadElectron } from "./fixtures/fake-preload-electron.fixture.js";
import { FakeStorage } from "./fixtures/fake-storage.fixture.js";

@TestClass
export class PreloadTests {
  @TestMethod
  @TestData(false)
  @TestData(true)
  public async asksForTheBrowserOnlyWithAnActivePress(active: boolean): Promise<void> {
    const electron = FakePreloadElectron.load();
    const api = electron.api("desktop");
    const original = Object.getOwnPropertyDescriptor(navigator, "userActivation");
    try {
      Object.defineProperty(navigator, "userActivation", { configurable: true, value: { isActive: active } });
      await PreloadTests.invoke(api["browserDefaults"], "browser", true);
      Assert.areEqual(JSON.stringify(["desktop:browserDefaults", "browser", active]), JSON.stringify(electron.invoked.at(-1)));
    }
    finally {
      if (Object.isUndefined(original))
        Reflect.deleteProperty(navigator, "userActivation");
      else
        Object.defineProperty(navigator, "userActivation", original);
    }
  }

  @TestMethod
  public exposesExactlyItsMembersWithItsPlatformAndTheAppearanceItsWindowWasOpenedWith(): void {
    const api = FakePreloadElectron.load(new PreloadSettings({ background: "#181818" }, true, "window-5d1f0c2e", true, true, true).toArgument()).api("desktop");

    Assert.areEqual([
      "platform", "processor", "appearance", "isManyWindows", "isTimingStartup", "windowKey", "canBeTranslucent", "isElevated", "notifyReady", "notifyAppearance", "onCloseRequest", "answerClose", "holdClose", "setUnsavedText", "keepTexts", "readKeptTexts", "forgetKeptText", "onUpdateSaveRequest", "answerUpdateSave", "takeSwitchTurn", "startTurnOff", "saveModules", "commitSwitch", "endSwitchTurn", "noteSwitchApplied", "readInputHold", "noteLateText", "showTurnOff", "readStartup", "onStartup", "actOnStartup",
      "readLayout", "writeLayout", "request", "cancelRequest", "onEvent", "readBuild", "copyText", "copyImage", "openLogFolder", "openBackupsFolder", "openLicenses", "copyDetails", "openLink", "showInFolder", "openFile", "chooseFolder", "chooseFilePath", "saveFile", "chooseFiles", "grantFiles", "installCommand", "readUpdate", "onUpdate", "actOnUpdate",
      "keepAppearance", "readSpelling", "keepSpelling", "onFieldMenu", "replaceMisspelling", "addToDictionary", "edit", "setMenuBar", "onMenuCommand", "onBrowserLinksWaiting", "onCommandWaiting", "onFileDialogOpened", "onHoldInput", "onApplySwitch", "onQuitQuestion", "onUpdateFailure",
      "notifyQuitShown", "answerQuit", "readTrayAvailable", "onTrayAvailable", "readNotificationsBlocked", "onNotificationsBlocked", "openNotificationSettings", "readFullScreen", "onFullScreen", "readMaximized", "onMaximized", "readInFront", "onInFront", "actOnWindow", "browserDefaults", "chooseBrowserFile", "takeBrowserLinks", "readOtherWindows", "onOtherWindows", "moveWindow", "dragTabs", "moveTabs", "onTabsOver", "onTabsArrived", "claimTabsArrived", "answerTabsArrived", "takeCommand", "takeOpenPath", "openWebView", "listWebViewDownloads", "actOnWebViewDownload", "setWebViewDownloads", "answerWebViewPermission", "answerWebViewSecurityKey", "readWebViewPermissions", "setWebViewPermission", "clearWebViewPermissions", "answerWebViewAppLink", "muteWebView", "openUntrustedWebView", "answerWebViewSignIn", "attachWebView",
      "navigateWebView", "actOnWebView", "actOnWebViewMenu", "leaveWebViewMenu", "openDeveloperTools", "closeDeveloperTools", "pasteIntoWebView", "placeDeveloperTools", "showDeveloperToolsPart", "captureDeveloperTools", "keepDeveloperToolsShare", "setDeveloperToolsLook", "placeLayer", "placeMicrophone", "stopMicrophone", "readMicrophone", "onMicrophoneState", "onMicrophoneLevel", "onCoveredAreas", "zoomWebView", "findInWebView", "closeWebView", "checkWebViewPage", "sleepWebView", "readWebViewMoveLosses", "hasActiveDownloads", "keepWebViewPanes", "keepWebViews", "expectWebView", "setWebViewShortcuts", "setAppShortcuts", "onWebViewEvent", "onWebViewShortcut", "answerWebViewShortcut", "onWebViewInput", "onHistoryPress",
      "releaseWebViewFocus", "pressWebView", "answerWebViewBox", "watchWebViewDismissal", "watchWebViewLink", "setWebViewShown", "setWebViewSelected", "logModule", "logError", "writeStartupPhase"
    ].join(","), Object.keys(api).join(","));
    Assert.areEqual(process.platform, api["platform"]);
    Assert.areEqual(process.arch, api["processor"]);
    Assert.areEqual("{\"background\":\"#181818\"}", JSON.stringify(api["appearance"]));
    Assert.areEqual(true, api["isManyWindows"]);
    Assert.areEqual(true, api["isTimingStartup"]);
    Assert.areEqual("window-5d1f0c2e", api["windowKey"]);
    Assert.areEqual(true, api["canBeTranslucent"]);
    Assert.areEqual(true, api["isElevated"]);
  }

  @TestMethod
  public takesEachKeyItsPageKeptUnderFileThatItsOriginLacksKeepsTheOnesItHasAndMarksItDoneBeforeItsPageStarts(): void {
    const storage = new FakeStorage([["theme", "light"]]);
    const electron = FakePreloadElectron.prepare(values => values[0] === "desktop:fileOriginStorage" ? [{ key: "git.recentRepositories", value: "[\"/a\"]" }, { key: "theme", value: "dark" }] : true);

    electron.loadWith(storage);

    Assert.areEqual(JSON.stringify([["desktop:fileOriginStorage"]]), JSON.stringify(electron.waited.slice(1)));
    Assert.areEqual(JSON.stringify([["theme", "light"], ["git.recentRepositories", "[\"/a\"]"], ["desktop.fileOriginStorageMoved", "true"]]), JSON.stringify([...storage.items]));
    Assert.areEqual("desktop:page", electron.waited[0]?.[0]);
    Assert.areEqual(JSON.stringify([["desktop:windowStorageKept"]]), JSON.stringify(electron.sent));
  }

  @TestMethod
  public waitsForTheMainProcessToKnowItsPageBeforeItFirstTouchesItsStorage(): void {
    const electron = FakePreloadElectron.load();

    Assert.areEqual(JSON.stringify([["desktop:page", [1]]]), JSON.stringify(electron.waited.map(t => [t[0], electron.storageUses])));
  }

  @TestMethod
  public startsItsPageWhenTheMainProcessDoesNotKnowIt(): void {
    const electron = FakePreloadElectron.prepare(() => false);

    electron.loadWith(FakeStorage.moved());

    Assert.areEqual("main", electron.api("desktop")["windowKey"]);
    Assert.areEqual(JSON.stringify([["desktop:windowStorageKept"]]), JSON.stringify(electron.sent));
  }

  @TestMethod
  public asksNothingOnceItsPageHasTakenTheKeys(): void {
    const storage = FakeStorage.moved();
    const electron = FakePreloadElectron.prepare(() => []);

    electron.loadWith(storage);

    Assert.areEqual(JSON.stringify([[], 1]), JSON.stringify([electron.waited.slice(1), storage.items.size]));
    Assert.areEqual(JSON.stringify([["desktop:windowStorageKept"]]), JSON.stringify(electron.sent));
  }

  @TestMethod
  public leavesOutWhatIsNotAKeyAndItsText(): void {
    const storage = new FakeStorage();
    const electron = FakePreloadElectron.prepare(() => [null, "text", { key: "number", value: 2 }, { key: 3, value: "key" }, { value: "no key" }, { key: "no value" }, { key: "kept", value: "1" }]);

    electron.loadWith(storage);

    Assert.areEqual(JSON.stringify([["kept", "1"], ["desktop.fileOriginStorageMoved", "true"]]), JSON.stringify([...storage.items]));
  }

  @TestMethod
  public leavesItForTheNextStartWhenTheMainProcessCouldNotReadTheKeys(): void {
    const storage = new FakeStorage();
    const electron = FakePreloadElectron.prepare(() => null);

    electron.loadWith(storage);

    Assert.areEqual(JSON.stringify([2, 0, 0]), JSON.stringify([electron.waited.length, storage.items.size, electron.sent.length]));
  }

  @TestMethod
  public logsAndLeavesItForTheNextStartWhenItsStorageRefusesAKeyAndStillStartsItsPage(): void {
    const storage = new FakeStorage();
    storage.failure = new Error("The quota has been exceeded.");
    const electron = FakePreloadElectron.prepare(() => [{ key: "kept", value: "1" }]);

    electron.loadWith(storage);

    Assert.areEqual(JSON.stringify([["desktop:windowError", null, "The window's localStorage under file:// couldn't be copied: Error: The quota has been exceeded."]]), JSON.stringify(electron.sent));
    Assert.areEqual(JSON.stringify([0, true]), JSON.stringify([storage.items.size, Object.isObject(electron.api("desktop"))]));
  }

  @TestMethod
  public startsWithoutAnAppearanceWhenItsWindowWasOpenedWithNone(): void {
    Assert.isNull(FakePreloadElectron.load().api("desktop")["appearance"]);
  }

  @TestMethod
  public keepsOneOpaqueWindowWithNoStartupTimingsWhenItsSettingsSayNothingOfThem(): void {
    const electron = FakePreloadElectron.load(`--desktop-preload=${JSON.stringify({ bridge: "desktop", pastedByteLimit: 1, appearance: null, windowKey: "main", channels: new PreloadSettings(null, false, "main", false, false).channels })}`);

    Assert.areEqual(false, electron.api("desktop")["isManyWindows"]);
    Assert.areEqual(false, electron.api("desktop")["canBeTranslucent"]);
    Assert.areEqual(false, electron.api("desktop")["isElevated"]);
    Assert.areEqual(false, electron.api("desktop")["isTimingStartup"]);
    Assert.areEqual("main", electron.api("desktop")["windowKey"]);
  }

  @TestMethod
  public exposesItsBridgeUnderTheNameAndChannelsItsSettingsGive(): void {
    const electron = FakePreloadElectron.load(`--desktop-preload=${JSON.stringify({ bridge: "other", pastedByteLimit: 1, appearance: null, windowKey: "main", channels: { page: "other:page", ready: "other:ready", windowStorageKept: "other:windowStorageKept" } })}`);

    PreloadTests.invoke(electron.api("other")["notifyReady"], "ready");

    Assert.areEqual(JSON.stringify([["other:windowStorageKept"], ["other:ready", "ready"]]), JSON.stringify(electron.sent));
    Assert.areEqual("other:page", electron.waited[0]?.[0]);
    Assert.throws(() => PreloadTests.invoke(electron.api("other")["notifyAppearance"], "appearance"), TypeError);
  }

  @TestMethod
  @TestData(null, Error)
  @TestData("--desktop-preload={not json", SyntaxError)
  @TestData("--desktop-preload=[]", TypeError)
  @TestData("--desktop-preload={\"bridge\":\"\",\"pastedByteLimit\":1,\"channels\":{}}", TypeError)
  @TestData("--desktop-preload={\"bridge\":\"desktop\",\"pastedByteLimit\":-1,\"channels\":{}}", TypeError)
  @TestData("--desktop-preload={\"bridge\":\"desktop\",\"pastedByteLimit\":1,\"channels\":null}", TypeError)
  public refusesToStartWithoutValidSettings(argument: string | null, failure: typeof Error): void {
    Assert.throws(() => FakePreloadElectron.load(argument), failure);
  }

  @TestMethod
  @TestData(null)
  @TestData("")
  @TestData(3)
  public refusesToStartWithoutItsWindowsKey(windowKey: unknown): void {
    const settings = { bridge: "desktop", pastedByteLimit: 1, appearance: null, ...Object.isNull(windowKey) ? {} : { windowKey }, channels: new PreloadSettings(null, false, "main", false, false).channels };

    const failure = Assert.throws(() => FakePreloadElectron.load(`--desktop-preload=${JSON.stringify(settings)}`), TypeError);

    Assert.areEqual("The window's preload settings have no valid windowKey", failure.message);
  }

  @TestMethod
  public async refusesAnAnswerOtherThanTrueOrFalseToAYesOrNoQuestion(): Promise<void> {
    const electron = FakePreloadElectron.load();
    electron.answer = (): unknown => "yes";

    const failure = await Assert.throwsAsync(async () => await PreloadTests.invoke(electron.api("desktop")["copyText"], "text"), TypeError);

    Assert.areEqual("The main process answered with something other than true or false on desktop:copyText", failure.message);
  }

  @TestMethod
  public sendsEachNoticeOnItsOwnChannel(): void {
    const electron = FakePreloadElectron.load();
    const api = electron.api("desktop");

    PreloadTests.invoke(api["notifyReady"], "ready");
    PreloadTests.invoke(api["notifyAppearance"], "appearance");
    PreloadTests.invoke(api["notifyQuitShown"]);
    PreloadTests.invoke(api["noteSwitchApplied"], 3);
    PreloadTests.invoke(api["noteLateText"]);
    PreloadTests.invoke(api["showTurnOff"]);
    PreloadTests.invoke(api["keepAppearance"], "preferences");
    PreloadTests.invoke(api["keepSpelling"], true, ["en-US"]);
    PreloadTests.invoke(api["setMenuBar"], "menus");
    PreloadTests.invoke(api["closeWebView"], "browser", "1", true);
    PreloadTests.invoke(api["keepWebViewPanes"], [{ name: "browser.pane" }]);
    PreloadTests.invoke(api["keepDeveloperToolsShare"], "Right", 0.4);
    PreloadTests.invoke(api["setDeveloperToolsLook"], { font: "serif" });
    PreloadTests.invoke(api["placeLayer"], "desktop-menus", null);
    PreloadTests.invoke(api["placeMicrophone"], { x: 1, y: 2, width: 3, height: 4 });
    PreloadTests.invoke(api["stopMicrophone"]);
    PreloadTests.invoke(api["setWebViewShortcuts"], ["Mod+K"]);
    PreloadTests.invoke(api["setAppShortcuts"], "shortcuts");
    PreloadTests.invoke(api["answerWebViewShortcut"], 3, false);
    PreloadTests.invoke(api["releaseWebViewFocus"], "browser", "1");
    PreloadTests.invoke(api["pressWebView"], "browser", "1", "press");
    PreloadTests.invoke(api["answerWebViewBox"], "browser", "1", "answer");
    PreloadTests.invoke(api["watchWebViewDismissal"], "browser", "1", 2);
    PreloadTests.invoke(api["watchWebViewLink"], "browser", "1", true);
    PreloadTests.invoke(api["setWebViewShown"], "browser", "1", true);
    PreloadTests.invoke(api["setWebViewSelected"], "browser", "1", true);
    PreloadTests.invoke(api["logModule"], "clock", "line");
    PreloadTests.invoke(api["logError"], null, "error");
    PreloadTests.invoke(api["writeStartupPhase"], "parts activated", 412.5);

    Assert.areEqual(JSON.stringify([
      ["desktop:ready", "ready"],
      ["desktop:appearance", "appearance"],
      ["desktop:quitShown"],
      ["desktop:noteSwitchApplied", 3],
      ["desktop:noteLateText"],
      ["desktop:showTurnOff"],
      ["desktop:keepAppearance", "preferences"],
      ["desktop:spelling", true, ["en-US"]],
      ["desktop:menuBar", "menus"],
      ["desktop:webViewClose", "browser", "1", true],
      ["desktop:webViewPanes", [{ name: "browser.pane" }]],
      ["desktop:developerToolsShare", "Right", 0.4],
      ["desktop:developerToolsLook", { font: "serif" }],
      ["desktop:layerPlace", "desktop-menus", null],
      ["desktop:microphonePlace", { x: 1, y: 2, width: 3, height: 4 }],
      ["desktop:microphoneStop"],
      ["desktop:webViewShortcuts", ["Mod+K"]],
      ["desktop:appShortcuts", "shortcuts"],
      ["desktop:webViewShortcutAnswer", 3, false],
      ["desktop:webViewFocusRelease", "browser", "1"],
      ["desktop:webViewPress", "browser", "1", "press"],
      ["desktop:webViewBox", "browser", "1", "answer"],
      ["desktop:webViewDismissal", "browser", "1", 2],
      ["desktop:webViewLink", "browser", "1", true],
      ["desktop:webViewShown", "browser", "1", true],
      ["desktop:webViewSelected", "browser", "1", true],
      ["desktop:moduleLog", "clock", "line"],
      ["desktop:windowError", null, "error"],
      ["desktop:startupPhase", "parts activated", 412.5]
    ]), JSON.stringify(electron.sent.slice(1)));
  }

  @TestMethod
  public waitsForTheMainProcessToKeepAWebViewsPageBeforeItMovesAndToExpectItBeforeItComesBack(): void {
    const electron = FakePreloadElectron.load();
    electron.answer = (): unknown => true;

    const answers = [PreloadTests.invoke(electron.api("desktop")["keepWebViews"], [["browser", "1"], ["browser", "2"]]), PreloadTests.invoke(electron.api("desktop")["expectWebView"], "browser", "1")];

    Assert.areEqual(JSON.stringify([["desktop:webViewKeep", [["browser", "1"], ["browser", "2"]]], ["desktop:webViewExpect", "browser", "1"]]), JSON.stringify(electron.waited.slice(1)));
    Assert.areEqual(JSON.stringify([]), JSON.stringify(electron.sent.slice(1)));
    Assert.areEqual("true,true", answers.join(","));
  }

  @TestMethod
  public async namesItsPageOnceAsItLoadsAndSendsThatNameWithEachRequest(): Promise<void> {
    const first = FakePreloadElectron.load();
    const second = FakePreloadElectron.load();
    const page = first.waited[0]?.[1];

    await PreloadTests.invoke(first.api("desktop")["request"], "notes.open", null, 1);
    await PreloadTests.invoke(first.api("desktop")["request"], "notes.close", null, 2);

    Assert.areEqual(JSON.stringify([["desktop:page", page]]), JSON.stringify(first.waited));
    Assert.isTrue(Object.isString(page) && page.length > 0);
    Assert.areNotEqual(page, second.waited[0]?.[1]);
    Assert.areEqual(JSON.stringify([["desktop:request", "notes.open", null, page, 1], ["desktop:request", "notes.close", null, page, 2]]), JSON.stringify(first.invoked));
  }

  @TestMethod
  public cancelsARequestByItsNumberAndItsPagesName(): void {
    const electron = FakePreloadElectron.load();

    PreloadTests.invoke(electron.api("desktop")["cancelRequest"], 4);

    Assert.areEqual(JSON.stringify([["desktop:cancelRequest", electron.waited[0]?.[1], 4]]), JSON.stringify(electron.sent.slice(1)));
  }

  @TestMethod
  public async asksEachQuestionOnItsOwnChannelAndAnswersWithTheReply(): Promise<void> {
    const electron = FakePreloadElectron.load();
    const api = electron.api("desktop");

    const replies = await Promise.all([
      PreloadTests.invoke(api["answerClose"], "request", true, [{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]),
      PreloadTests.invoke(api["holdClose"], "request"),
      PreloadTests.invoke(api["setUnsavedText"], true, ["1 0"]),
      PreloadTests.invoke(api["keepTexts"], ["text"], true, ["1 0"]),
      PreloadTests.invoke(api["readKeptTexts"], "notes"),
      PreloadTests.invoke(api["forgetKeptText"], "notes", "plan"),
      PreloadTests.invoke(api["answerUpdateSave"], "request", ["Notes couldn't save"]),
      PreloadTests.invoke(api["takeSwitchTurn"]),
      PreloadTests.invoke(api["startTurnOff"], ["notes"]),
      PreloadTests.invoke(api["saveModules"]),
      PreloadTests.invoke(api["commitSwitch"]),
      PreloadTests.invoke(api["endSwitchTurn"], true),
      PreloadTests.invoke(api["readInputHold"]),
      PreloadTests.invoke(api["readStartup"]),
      PreloadTests.invoke(api["actOnStartup"], "retry"),
      PreloadTests.invoke(api["readLayout"]),
      PreloadTests.invoke(api["writeLayout"], "layout"),
      PreloadTests.invoke(api["writeLayout"], "layout", "otherwise", "move"),
      PreloadTests.invoke(api["request"], "notes.open", "payload", 3),
      PreloadTests.invoke(api["readBuild"]),
      PreloadTests.invoke(api["copyText"], "text"),
      PreloadTests.invoke(api["copyImage"], "bytes"),
      PreloadTests.invoke(api["openLogFolder"]),
      PreloadTests.invoke(api["openBackupsFolder"]),
      PreloadTests.invoke(api["openLicenses"]),
      PreloadTests.invoke(api["copyDetails"], "details"),
      PreloadTests.invoke(api["openLink"], "https://example.com/"),
      PreloadTests.invoke(api["showInFolder"], "/home/ada/report.pdf"),
      PreloadTests.invoke(api["openFile"], "/home/ada/notes.md"),
      PreloadTests.invoke(api["chooseFolder"], "options"),
      PreloadTests.invoke(api["chooseFilePath"], "options"),
      PreloadTests.invoke(api["saveFile"], "photo.png", "bytes"),
      PreloadTests.invoke(api["chooseFiles"], "notes", "options"),
      PreloadTests.invoke(api["installCommand"]),
      PreloadTests.invoke(api["readUpdate"]),
      PreloadTests.invoke(api["actOnUpdate"], "Check"),
      PreloadTests.invoke(api["readSpelling"]),
      PreloadTests.invoke(api["replaceMisspelling"], "world"),
      PreloadTests.invoke(api["addToDictionary"], "Noldova Desktop Sample"),
      PreloadTests.invoke(api["edit"], "Copy"),
      PreloadTests.invoke(api["answerQuit"], "wait", 3),
      PreloadTests.invoke(api["readTrayAvailable"]),
      PreloadTests.invoke(api["readNotificationsBlocked"]),
      PreloadTests.invoke(api["openNotificationSettings"]),
      PreloadTests.invoke(api["readFullScreen"]),
      PreloadTests.invoke(api["readMaximized"]),
      PreloadTests.invoke(api["readInFront"]),
      PreloadTests.invoke(api["readMicrophone"]),
      PreloadTests.invoke(api["actOnWindow"], "Minimize"),
      PreloadTests.invoke(api["browserDefaults"], "browser", false),
      PreloadTests.invoke(api["chooseBrowserFile"], "browser", "3"),
      PreloadTests.invoke(api["takeBrowserLinks"], "browser"),
      PreloadTests.invoke(api["readOtherWindows"]),
      PreloadTests.invoke(api["moveWindow"], 1, 2),
      PreloadTests.invoke(api["dragTabs"], null),
      PreloadTests.invoke(api["moveTabs"], { x: 1 }),
      PreloadTests.invoke(api["claimTabsArrived"], "1"),
      PreloadTests.invoke(api["answerTabsArrived"], "1", true),
      PreloadTests.invoke(api["takeCommand"]),
      PreloadTests.invoke(api["takeOpenPath"], true),
      PreloadTests.invoke(api["openWebView"], "browser", "pane", "workspace-1", "Web browser", "rules", "tab-1", true),
      PreloadTests.invoke(api["setWebViewDownloads"], "browser", "1", "Ask"),
      PreloadTests.invoke(api["answerWebViewPermission"], "browser", "1", "2", "Allow"),
      PreloadTests.invoke(api["answerWebViewSecurityKey"], "browser", "1", "2", null),
      PreloadTests.invoke(api["readWebViewPermissions"], "browser", "one"),
      PreloadTests.invoke(api["setWebViewPermission"], "browser", "one", { origin: "https://example.com", permission: "Camera", setting: "Ask" }),
      PreloadTests.invoke(api["clearWebViewPermissions"], "browser", "one", null),
      PreloadTests.invoke(api["answerWebViewAppLink"], "browser", "1", "2", true),
      PreloadTests.invoke(api["muteWebView"], "browser", "1", true),
      PreloadTests.invoke(api["openUntrustedWebView"], "browser", "1", "2"),
      PreloadTests.invoke(api["answerWebViewSignIn"], "browser", "1", "2", "ada", "word"),
      PreloadTests.invoke(api["listWebViewDownloads"], "browser"),
      PreloadTests.invoke(api["actOnWebViewDownload"], "browser", "1", "Pause"),
      PreloadTests.invoke(api["attachWebView"], "browser", "1", 7),
      PreloadTests.invoke(api["checkWebViewPage"], "browser", "1", true),
      PreloadTests.invoke(api["sleepWebView"], "browser", "1", true),
      PreloadTests.invoke(api["readWebViewMoveLosses"], "browser", "1"),
      PreloadTests.invoke(api["hasActiveDownloads"]),
      PreloadTests.invoke(api["navigateWebView"], "browser", "1", "https://example.com/", true, true, true, true, null, "1", true, "link"),
      PreloadTests.invoke(api["actOnWebView"], "browser", "1", "back"),
      PreloadTests.invoke(api["actOnWebViewMenu"], "browser", "1", 3, "ReplaceMisspelling", "world"),
      PreloadTests.invoke(api["leaveWebViewMenu"], "browser", "1", 3),
      PreloadTests.invoke(api["openDeveloperTools"], "browser", "1", "Right"),
      PreloadTests.invoke(api["closeDeveloperTools"], "browser", "1"),
      PreloadTests.invoke(api["placeDeveloperTools"], "browser", "1", { x: 1, y: 2, width: 3, height: 4 }, true),
      PreloadTests.invoke(api["showDeveloperToolsPart"], "browser", "1", null),
      PreloadTests.invoke(api["captureDeveloperTools"], "browser", "1"),
      PreloadTests.invoke(api["pasteIntoWebView"], "browser", "1"),
      PreloadTests.invoke(api["zoomWebView"], "browser", "1", "in"),
      PreloadTests.invoke(api["findInWebView"], "browser", "1", "next")
    ]);

    Assert.areEqual(JSON.stringify([
      ["desktop:closeAnswer", "request", true, [{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]],
      ["desktop:closeHold", "request"],
      ["desktop:setUnsavedText", true, ["1 0"]],
      ["desktop:keepTexts", ["text"], true, ["1 0"]],
      ["desktop:readKeptTexts", "notes"],
      ["desktop:forgetKeptText", "notes", "plan"],
      ["desktop:updateSaveAnswer", "request", ["Notes couldn't save"]],
      ["desktop:takeSwitchTurn"],
      ["desktop:startTurnOff", ["notes"]],
      ["desktop:saveModules"],
      ["desktop:commitSwitch"],
      ["desktop:endSwitchTurn", true],
      ["desktop:readInputHold"],
      ["desktop:readStartup"],
      ["desktop:startupAction", "retry"],
      ["desktop:readLayout"],
      ["desktop:writeLayout", "layout"],
      ["desktop:writeLayout", "layout", "otherwise", "move"],
      ["desktop:request", "notes.open", "payload", electron.waited[0]?.[1], 3],
      ["desktop:readBuild"],
      ["desktop:copyText", "text"],
      ["desktop:copyImage", "bytes"],
      ["desktop:openLogFolder"],
      ["desktop:openBackupsFolder"],
      ["desktop:openLicenses"],
      ["desktop:copyDetails", "details"],
      ["desktop:openLink", "https://example.com/"],
      ["desktop:showInFolder", "/home/ada/report.pdf"],
      ["desktop:openFile", "/home/ada/notes.md"],
      ["desktop:chooseFolder", "options"],
      ["desktop:chooseFilePath", "options"],
      ["desktop:saveFile", "photo.png", "bytes"],
      ["desktop:chooseFiles", "notes", "options", electron.waited[0]?.[1]],
      ["desktop:installCommand"],
      ["desktop:readUpdate"],
      ["desktop:updateAction", "Check"],
      ["desktop:readSpelling"],
      ["desktop:replaceMisspelling", "world"],
      ["desktop:addToDictionary", "Noldova Desktop Sample"],
      ["desktop:edit", "Copy"],
      ["desktop:quitAnswer", "wait", 3],
      ["desktop:readTrayAvailable"],
      ["desktop:readNotificationsBlocked"],
      ["desktop:openNotificationSettings"],
      ["desktop:readFullScreen"],
      ["desktop:readMaximized"],
      ["desktop:readInFront"],
      ["desktop:readMicrophone"],
      ["desktop:windowAction", "Minimize"],
      ["desktop:browserDefaults", "browser", false],
      ["desktop:chooseBrowserFile", "browser", "3"],
      ["desktop:takeBrowserLinks", "browser"],
      ["desktop:readOtherWindows"],
      ["desktop:moveWindow", 1, 2],
      ["desktop:dragTabs", null],
      ["desktop:moveTabs", { x: 1 }],
      ["desktop:tabsArrivedClaim", "1"],
      ["desktop:tabsArrivedAnswer", "1", true],
      ["desktop:takeCommand"],
      ["desktop:takeOpenPath", true],
      ["desktop:webViewOpen", "browser", "pane", "workspace-1", "Web browser", "rules", "tab-1", true],
      ["desktop:webViewDownloadsSet", "browser", "1", "Ask"],
      ["desktop:webViewPermissionAnswer", "browser", "1", "2", "Allow"],
      ["desktop:webViewSecurityKeyAnswer", "browser", "1", "2", null],
      ["desktop:webViewPermissions", "browser", "one"],
      ["desktop:webViewPermissionSet", "browser", "one", { origin: "https://example.com", permission: "Camera", setting: "Ask" }],
      ["desktop:webViewPermissionsClear", "browser", "one", null],
      ["desktop:webViewAppLinkAnswer", "browser", "1", "2", true],
      ["desktop:webViewMute", "browser", "1", true],
      ["desktop:webViewUntrustedOpen", "browser", "1", "2"],
      ["desktop:webViewSignInAnswer", "browser", "1", "2", "ada", "word"],
      ["desktop:webViewDownloads", "browser"],
      ["desktop:webViewDownloadAct", "browser", "1", "Pause"],
      ["desktop:webViewAttach", "browser", "1", 7],
      ["desktop:webViewPageCheck", "browser", "1", true],
      ["desktop:webViewSleep", "browser", "1", true],
      ["desktop:webViewMoveLosses", "browser", "1"],
      ["desktop:activeDownloads"],
      ["desktop:webViewNavigate", "browser", "1", "https://example.com/", true, true, true, true, null, "1", true, "link"],
      ["desktop:webViewAct", "browser", "1", "back"],
      ["desktop:webViewMenuAct", "browser", "1", 3, "ReplaceMisspelling", "world"],
      ["desktop:webViewMenuLeave", "browser", "1", 3],
      ["desktop:developerToolsOpen", "browser", "1", "Right"],
      ["desktop:developerToolsClose", "browser", "1"],
      ["desktop:developerToolsPlace", "browser", "1", { x: 1, y: 2, width: 3, height: 4 }, true],
      ["desktop:developerToolsPart", "browser", "1", null],
      ["desktop:developerToolsPicture", "browser", "1"],
      ["desktop:webViewPaste", "browser", "1"],
      ["desktop:webViewZoom", "browser", "1", "in"],
      ["desktop:webViewFind", "browser", "1", "next"]
    ]), JSON.stringify(electron.invoked));
    Assert.areEqual(JSON.stringify(electron.invoked.map(t => t.length % 2 === 0)), JSON.stringify(replies));
  }

  @TestMethod
  public async offersADroppedFileByItsPathAPastedOneByItsBytesAndAnOversizedPasteByItsSizeAlone(): Promise<void> {
    const electron = FakePreloadElectron.load();
    const file = (name: string, type: string, size: number, bytes: number[] = []): object =>
      ({ name, type, size, arrayBuffer: () => Promise.resolve(new Uint8Array(bytes).buffer) });
    const dropped = file("report.pdf", "application/pdf", 1204);
    electron.paths.set(dropped, "/home/ada/report.pdf");

    const reply = await PreloadTests.invoke(electron.api("desktop")["grantFiles"], "notes",
      [dropped, file("image.png", "image/png", 3, [1, 2, 3]), file("clip.bin", String.empty, 64 * 1024 * 1024 + 1)], "options");
    const refused = await PreloadTests.invoke(electron.api("desktop")["grantFiles"], "notes", ["not a file"], "options");

    const [channel, module, offered, options, page] = electron.invoked[0] ?? [];
    Assert.areEqual("desktop:grantFiles|notes|options|true", `${channel}|${module}|${options}|${page === electron.waited[0]?.[1]}`);
    Assert.areEqual(JSON.stringify([
      { name: "report.pdf", type: "application/pdf", path: "/home/ada/report.pdf", size: 1204 },
      { name: "image.png", type: "image/png", bytes: [1, 2, 3], size: 3 },
      { name: "clip.bin", type: String.empty, size: 64 * 1024 * 1024 + 1 }
    ]), JSON.stringify(offered, (_key, value: unknown) => value instanceof Uint8Array ? Array.from(value) : value));
    Assert.areEqual("[null]", JSON.stringify(electron.invoked[1]?.[2]));
    Assert.areEqual("false|false", `${reply}|${refused}`);
    Assert.areEqual(JSON.stringify(["desktop:windowError", null, "A file could not be offered, because its path could not be read: Not a file."]), JSON.stringify(electron.sent[1]));
  }

  @TestMethod
  public async passesOnAFailureOtherThanAnUnreadablePathWhileOfferingAFile(): Promise<void> {
    const electron = FakePreloadElectron.load();
    const file = { name: "report.pdf", type: "application/pdf", size: 1204, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };
    const failure = new RangeError("The file was taken away.");
    electron.failures.set(file, failure);

    const thrown = await Assert.throwsAsync(async () => await PreloadTests.invoke(electron.api("desktop")["grantFiles"], "notes", [file], "options"), RangeError);

    Assert.areEqual(failure, thrown);
    Assert.areEqual(0, electron.invoked.length);
    Assert.areEqual(1, electron.sent.length);
  }

  @TestMethod
  public async offersByTheirSizeAloneThePastesThatWouldTakeOneCallPast64MiB(): Promise<void> {
    const electron = FakePreloadElectron.load();
    const file = (name: string, size: number): object => ({ name, type: String.empty, size, arrayBuffer: () => Promise.resolve(new Uint8Array([1]).buffer) });

    await PreloadTests.invoke(electron.api("desktop")["grantFiles"], "notes", [file("a.bin", 40 * 1024 * 1024), file("b.bin", 30 * 1024 * 1024), file("c.bin", 24 * 1024 * 1024)], "options");

    Assert.areEqual(JSON.stringify([
      { name: "a.bin", type: String.empty, bytes: [1], size: 40 * 1024 * 1024 },
      { name: "b.bin", type: String.empty, size: 30 * 1024 * 1024 },
      { name: "c.bin", type: String.empty, bytes: [1], size: 24 * 1024 * 1024 }
    ]), JSON.stringify(electron.invoked[0]?.[2], (_key, value: unknown) => value instanceof Uint8Array ? Array.from(value) : value));
  }

  @TestMethod
  @TestData("onCloseRequest", "desktop:closeRequest", 2)
  @TestData("onUpdateSaveRequest", "desktop:updateSaveRequest", 2)
  @TestData("onStartup", "desktop:startupState", 1)
  @TestData("onEvent", "desktop:runtimeEvent", 2)
  @TestData("onMenuCommand", "desktop:menuCommand", 1)
  @TestData("onFieldMenu", "desktop:fieldMenu", 1)
  @TestData("onBrowserLinksWaiting", "desktop:browserLinksWaiting", 0)
  @TestData("onCommandWaiting", "desktop:commandWaiting", 0)
  @TestData("onFileDialogOpened", "desktop:fileDialogOpened", 0)
  @TestData("onHoldInput", "desktop:holdInput", 2)
  @TestData("onApplySwitch", "desktop:applySwitch", 1)
  @TestData("onQuitQuestion", "desktop:quitQuestion", 1)
  @TestData("onUpdateFailure", "desktop:updateFailure", 1)
  @TestData("onUpdate", "desktop:updateState", 1)
  @TestData("onTrayAvailable", "desktop:trayAvailable", 1)
  @TestData("onNotificationsBlocked", "desktop:notificationsBlocked", 1)
  @TestData("onFullScreen", "desktop:fullScreen", 1)
  @TestData("onMaximized", "desktop:maximized", 1)
  @TestData("onInFront", "desktop:inFront", 1)
  @TestData("onWebViewEvent", "desktop:webViewEvent", 1)
  @TestData("onWebViewShortcut", "desktop:webViewShortcut", 1)
  @TestData("onWebViewInput", "desktop:webViewInput", 1)
  @TestData("onCoveredAreas", "desktop:coveredAreas", 1)
  @TestData("onMicrophoneState", "desktop:microphoneState", 1)
  @TestData("onMicrophoneLevel", "desktop:microphoneLevel", 1)
  @TestData("onHistoryPress", "desktop:historyPress", 1)
  @TestData("onOtherWindows", "desktop:otherWindows", 1)
  @TestData("onTabsOver", "desktop:tabsOver", 1)
  @TestData("onTabsArrived", "desktop:tabsArrived", 1)
  public passesEachEventToItsListenerUntilTheListenerIsRemoved(member: string, channel: string, valueCount: number): void {
    const electron = FakePreloadElectron.load();
    const heard: unknown[][] = [];
    const values = ["first", "second", "third"].slice(0, valueCount);

    const remove = PreloadTests.invoke(electron.api("desktop")[member], (...received: unknown[]) => heard.push(received));
    electron.emit(channel, ...values);
    PreloadTests.invoke(remove);
    electron.emit(channel, ...values);

    Assert.areEqual(JSON.stringify([values]), JSON.stringify(heard));
    Assert.areEqual(0, electron.count(channel));
  }

  @TestMethod
  public letsTheWebViewElementMoveInPlaceAndLeavesEveryOtherElementAsItIs(): void {
    const defined: string[] = [];
    class Registry {
      public define(name: string, type: { readonly prototype: object }, options?: object): void {
        defined.push([name, "connectedMoveCallback" in type.prototype, JSON.stringify(options)].join(" "));
      }
    }
    const { define } = Registry.prototype;
    const [script] = FakePreloadElectron.load().ran;
    Assert.isDefined(script);
    Object.defineProperty(globalThis, "CustomElementRegistry", { configurable: true, value: Registry });
    try {
      script.func(...script.args);
      const registry = new Registry();
      registry.define("nol-other", class {}, { extends: "p" });
      const isWaiting = Registry.prototype.define !== define;
      class Page {}
      registry.define("webview", Page);

      Assert.areEqual("nol-other false {\"extends\":\"p\"},webview true ", defined.join(","));
      Assert.isTrue(isWaiting);
      Assert.isTrue(Registry.prototype.define === define);
      Assert.isUndefined(Reflect.apply(Reflect.get(Page.prototype, "connectedMoveCallback"), new Page(), []));
    }
    finally {
      Reflect.deleteProperty(globalThis, "CustomElementRegistry");
    }
  }

  private static invoke(method: unknown, ...values: unknown[]): unknown {
    if (!(method instanceof Function))
      throw new TypeError(String(method));
    const result: unknown = method(...values);
    return result;
  }
}
