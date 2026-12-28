/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { MainProcessSettings } from "../../src/models/main-process-settings.js";
import { ScreenArea } from "../../src/models/screen-area.js";
import { TaskbarIdentity } from "../../src/models/taskbar-identity.js";
import { WindowState } from "../../src/models/window-state.js";
import { AppIcons } from "../../src/services/app-icons.js";
import { SenderPolicy } from "../../src/services/sender-policy.js";
import { WindowFactory } from "../../src/services/window-factory.js";
import { WindowPageServer } from "../../src/services/window-page-server.js";
import { ClosedWhileLoadingElectron } from "../fixtures/closed-while-loading-electron.fixture.js";
import { ClosedWhileLoadingWindow } from "../fixtures/closed-while-loading-window.fixture.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FailingLoadElectron } from "../fixtures/failing-load-electron.fixture.js";
import { FailingLoadWindow } from "../fixtures/failing-load-window.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { PreloadArgumentFixture } from "../fixtures/preload-argument.fixture.js";

@TestClass
export class WindowFactoryTests {
  @TestMethod
  public async describesItsWindowsToTheWindowsTaskbarAsThisBuild(): Promise<void> {
    const data = resolve("data");
    const packaged = new FakeElectron(true, true);
    await MainProcessStartFixture.startAsync(packaged, new FakeMainProcessEnvironment("win32", [`--data-dir=${data}`]));
    const development = new FakeElectron();
    await MainProcessStartFixture.startAsync(development, new FakeMainProcessEnvironment("win32"));
    const linux = new FakeElectron();
    await MainProcessStartFixture.startAsync(linux, new FakeMainProcessEnvironment("linux"));
    await Promise.all([MainProcessStartFixture.openAsync(packaged), MainProcessStartFixture.openAsync(development), MainProcessStartFixture.openAsync(linux)]);
    const developmentPackage = join(resolve(dirname(fileURLToPath(MainProcessStartFixture.MODULE_URL)), "..", "..", ".."), "_build", "development-package");

    Assert.areEqual(`"/electron/electron" "--data-dir=${data}"`, MainProcessStartFixture.firstWindow(packaged).appDetails?.relaunchCommand);
    Assert.areEqual("com.noldova.desktop", MainProcessStartFixture.firstWindow(packaged).appDetails?.appId);
    Assert.areEqual(`"/electron/electron" "${developmentPackage}"`, MainProcessStartFixture.firstWindow(development).appDetails?.relaunchCommand);
    Assert.areEqual(MainProcessStartFixture.DEVELOPMENT_APP_ID, MainProcessStartFixture.firstWindow(development).appDetails?.appId);
    Assert.isNull(MainProcessStartFixture.firstWindow(linux).appDetails);
  }

  @TestMethod
  public opensAHiddenSecureWindowWithTheTitleBarOverlayOnWindows(): Promise<void> {
    return WindowFactoryTests.verifyWindowAsync("win32", window => {
      Assert.isTrue(window.options.titleBarOverlay === true);
      Assert.isUndefined(window.options.trafficLightPosition);
      Assert.isUndefined(window.options.visualEffectState);
    });
  }

  @TestMethod
  public opensAHiddenSecureWindowWithoutTheTitleBarOverlayOnLinuxSoThePageDrawsItsOwnControls(): Promise<void> {
    return WindowFactoryTests.verifyWindowAsync("linux", window => {
      Assert.isUndefined(window.options.titleBarOverlay);
      Assert.isUndefined(window.options.trafficLightPosition);
      Assert.isUndefined(window.options.visualEffectState);
    });
  }

  @TestMethod
  public opensAHiddenSecureWindowWithTrafficLightsOnMacOS(): Promise<void> {
    return WindowFactoryTests.verifyWindowAsync("darwin", window => {
      Assert.isUndefined(window.options.titleBarOverlay);
      Assert.areEqual(JSON.stringify({ x: 12, y: 9 }), JSON.stringify(window.options.trafficLightPosition));
      Assert.areEqual("active", window.options.visualEffectState);
      Assert.isUndefined(window.options.transparent);
    });
  }

  @TestMethod
  public async keepsTheWindowOnItsOwnPage(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const contents = MainProcessStartFixture.firstWindow(electron).webContents;
    const windowUrl = MainProcessStartFixture.settings("linux").windowUrl;

    Assert.isTrue(contents.navigate("will-navigate", "https://example.com/"));
    Assert.isFalse(contents.navigate("will-navigate", `${windowUrl}#settings`));
    Assert.isTrue(contents.navigate("will-redirect", "https://example.com/"));
    Assert.isFalse(contents.navigate("will-redirect", windowUrl));
    Assert.isTrue(contents.navigateFrame("https://example.com/"));
    Assert.isTrue(contents.navigateFrame("desktop-file://8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21/"));
    Assert.isFalse(contents.navigateFrame(`${windowUrl}#settings`));
    Assert.isFalse(contents.navigate("will-attach-webview"));
    Assert.areEqual(JSON.stringify({ action: "deny" }), JSON.stringify(contents.openWindow()));
    Assert.areEqual("disable_non_proxied_udp", contents.rtcPolicies.join(","));
  }

  @TestMethod
  public async placesALayerForThePageThatOpenedItOnly(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux");
    const window = MainProcessStartFixture.firstWindow(electron);
    window.webContents.openWindow("about:blank", "desktop-menus");
    const place = { x: 1, y: 2, width: 3, height: 4, hasKeyboard: false };

    electron.ipcMain.send("desktop:layerPlace", { sender: { id: 1 }, senderFrame: { url: "https://example.com/", parent: null } }, "desktop-menus", place);
    const refused = electron.layers[0]?.calls.length;
    electron.ipcMain.send("desktop:layerPlace", MainProcessStartFixture.trustedEvent("linux"), "desktop-menus", place);

    Assert.areEqual(0, refused);
    Assert.areEqual("show 1 2 3 4", electron.layers[0]?.calls.join(","));
  }

  @TestMethod
  @TestData("linux", "null")
  @TestData("win32", "{\"color\":\"#FFFFFF\",\"symbolColor\":\"#111111\",\"height\":35}")
  @TestData("darwin", "null")
  public async paintsTheWindowAgainWhenItsPageReportsAChangedAppearanceWithoutShowingItAgain(platform: string, overlay: string): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync(platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:ready", MainProcessStartFixture.trustedEvent(platform), MainProcessStartFixture.APPEARANCE);
    await Condition.waitAsync(() => window.isShown);

    electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform),
      { background: "#FFFFFF", titleBar: "#FFFFFF", titleBarText: "#111111", titleBarHeight: 35 });

    Assert.areEqual("#FFFFFF", window.backgroundColor);
    Assert.areEqual(overlay, JSON.stringify(window.overlay));
    Assert.areEqual(JSON.stringify(["show"]), JSON.stringify(window.calls));
  }

  @TestMethod
  @TestData("win32", "[\"acrylic\",\"none\"]", "[]")
  @TestData("darwin", "[]", "[\"hud\",null]")
  public async clearsTheWindowOverItsSystemMaterialWhileItsPageAsksForTranslucencyAndPaintsItAgainOnceItStops(platform: string, materials: string, vibrancies: string): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync(platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, platform, window);

    electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform), { ...MainProcessStartFixture.APPEARANCE, translucent: true });
    const translucent = window.backgroundColor;
    electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform), { ...MainProcessStartFixture.APPEARANCE, translucent: false });

    Assert.areEqual("#00000000", translucent);
    Assert.areEqual("#181818", window.backgroundColor);
    Assert.areEqual(materials, JSON.stringify(window.materials));
    Assert.areEqual(vibrancies, JSON.stringify(window.vibrancies));
    Assert.isUndefined(window.options.transparent);
  }

  @TestMethod
  @TestData("win32", "[\"acrylic\",\"none\",\"acrylic\",\"none\"]", "[]")
  @TestData("darwin", "[]", "[\"hud\",null,\"hud\",null]")
  @TestData("linux", "[]", "[]")
  public async takesTheMaterialAwayAndGivesItBackOnAnOpenTranslucentWindowAsItsPageTurnsTheBlurOffAndOn(platform: string, materials: string, vibrancies: string): Promise<void> {
    const electron = await WindowFactoryTests.startOfferingAsync(platform, true, WindowFactoryTests.keeping(60), WindowFactoryTests.wayland(platform));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, platform, window);

    const backgrounds = [true, false, false, true, false].map(blurred => {
      electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform), { ...MainProcessStartFixture.APPEARANCE, translucent: true, blurred });
      return window.backgroundColor;
    });

    Assert.areEqual(JSON.stringify(backgrounds.map(() => "#00000000")), JSON.stringify(backgrounds));
    Assert.areEqual(materials, JSON.stringify(window.materials));
    Assert.areEqual(vibrancies, JSON.stringify(window.vibrancies));
  }

  @TestMethod
  @TestData("darwin", 95, true)
  @TestData("darwin", 0, true)
  @TestData("darwin", 100, false)
  @TestData("darwin", null, false)
  @TestData("darwin", "60", false)
  @TestData("win32", 60, false)
  public async opensATransparentWindowOnMacOSOnlyWhileTheDeviceKeepsAnOpacityBelowTheFullOne(platform: string, opacity: number | string | null, isTransparent: boolean): Promise<void> {
    const electron = await WindowFactoryTests.startOfferingAsync(platform, true, WindowFactoryTests.keeping(opacity));

    const options = MainProcessStartFixture.firstWindow(electron).options;
    Assert.areEqual(isTransparent, options.transparent === true);
    Assert.areEqual(platform !== "darwin" || isTransparent, PreloadArgumentFixture.read(options.webPreferences?.additionalArguments).readBoolean("canShowClear"));
  }

  @TestMethod
  @TestData("darwin", true, 100, "hud", "[null]")
  @TestData("darwin", true, 60, null, "[]")
  @TestData("darwin", false, 100, null, "[]")
  @TestData("darwin", undefined, 100, null, "[]")
  @TestData("win32", true, 100, null, "[]")
  @TestData("linux", true, 100, null, "[]")
  public async createsAMacOSWindowAtTheFullOpacityWithItsMaterialAndTakesItAwayOnlyForAnAppThatOffersWindowOpacity(platform: string, offered: boolean | undefined, opacity: number,
    created: string | null, vibrancies: string): Promise<void> {
    const electron = await WindowFactoryTests.startOfferingAsync(platform, offered, WindowFactoryTests.keeping(opacity));

    const window = MainProcessStartFixture.firstWindow(electron);
    Assert.areEqual(created, window.options.vibrancy ?? null);
    Assert.areEqual(vibrancies, JSON.stringify(window.vibrancies));
  }

  @TestMethod
  @TestData("darwin", false)
  @TestData("darwin", undefined)
  @TestData("win32", false)
  @TestData("linux", false)
  public async forgetsAKeptOpacityAndBlurInAnAppThatDoesNotOfferThemAndStillLetsAPartAskForTranslucency(platform: string, offered: boolean | undefined): Promise<void> {
    const files = new FakeDeviceFiles();
    files.appearance.kept = { "desktop.theme": "noldova", "desktop.windowOpacity": 60, "desktop.windowBlur": false };
    const electron = await WindowFactoryTests.startOfferingAsync(platform, offered, files, WindowFactoryTests.wayland(platform));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, platform, window);
    electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform), { ...MainProcessStartFixture.APPEARANCE, translucent: true });

    Assert.areEqual("{\"desktop.theme\":\"noldova\"}", PreloadArgumentFixture.readAppearance(window.options.webPreferences?.additionalArguments));
    Assert.areEqual(platform === "linux", window.options.transparent === true);
    Assert.isUndefined(window.options.vibrancy);
    Assert.areEqual("#00000000", window.backgroundColor);
    Assert.areEqual(platform === "darwin" ? "[\"hud\"]" : "[]", JSON.stringify(window.vibrancies));
  }

  @TestMethod
  @TestData("darwin", 60, "[false,true,false,true]")
  @TestData("darwin", 100, "[]")
  @TestData("win32", 60, "[]")
  @TestData("linux", 60, "[]")
  public async takesTheShadowAwayWhileATransparentMacOSWindowShowsClearOnly(platform: string, opacity: number, shadows: string): Promise<void> {
    const electron = await WindowFactoryTests.startOfferingAsync(platform, true, WindowFactoryTests.keeping(opacity), WindowFactoryTests.wayland(platform));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, platform, window);

    for (const [translucent, blurred] of [[true, false], [true, false], [true, true], [true, false], [false, true]])
      electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform), { ...MainProcessStartFixture.APPEARANCE, translucent, blurred });

    Assert.areEqual(shadows, JSON.stringify(window.shadows));
  }

  @TestMethod
  public async keepsTheMaterialOfAMacOSWindowThatOpenedAtTheFullOpacityWhenItsPageTurnsTheBlurOff(): Promise<void> {
    const electron = await WindowFactoryTests.startOfferingAsync("darwin", true);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);

    for (const appearance of [{ translucent: true, blurred: true }, { translucent: true, blurred: false }, { translucent: false, blurred: false }])
      electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent("darwin"), { ...MainProcessStartFixture.APPEARANCE, ...appearance });

    Assert.areEqual("[null,\"hud\",null]", JSON.stringify(window.vibrancies));
  }

  @TestMethod
  public async opensATransparentWindowOnALinuxDesktopThatComposesWindowsAndClearsItWhileItsPageAsksForTranslucency(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("linux", undefined, undefined, undefined, new FakeMainProcessEnvironment("linux", [], { XDG_SESSION_TYPE: "wayland" }));
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    const opaque = window.backgroundColor;

    electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent("linux"), { ...MainProcessStartFixture.APPEARANCE, translucent: true });

    Assert.isTrue(window.options.transparent === true);
    Assert.areEqual("#181818", opaque);
    Assert.areEqual("#00000000", window.backgroundColor);
    Assert.isTrue(PreloadArgumentFixture.read(window.options.webPreferences?.additionalArguments).readBoolean("canBeTranslucent"));
  }

  @TestMethod
  @TestData("linux", "6.8.0")
  @TestData("win32", "10.0.19045")
  public async keepsTheWindowOpaqueWhereTheSystemCannotDrawItTranslucent(platform: string, systemVersion: string): Promise<void> {
    const environment = new FakeMainProcessEnvironment(platform, [], { XDG_SESSION_TYPE: "x11" });
    environment.systemVersion = systemVersion;
    const electron = await MainProcessStartFixture.startReadyAsync(platform, undefined, undefined, undefined, environment);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, platform, window);

    electron.ipcMain.send("desktop:appearance", MainProcessStartFixture.trustedEvent(platform), { ...MainProcessStartFixture.APPEARANCE, translucent: true });

    Assert.areEqual("#181818", window.backgroundColor);
    Assert.areEqual(0, window.materials.length);
    Assert.isUndefined(window.options.transparent);
    Assert.isFalse(PreloadArgumentFixture.read(window.options.webPreferences?.additionalArguments).readBoolean("canBeTranslucent"));
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async logsAWindowPageThatFailsToLoad(platform: string): Promise<void> {
    const electron = new FailingLoadElectron();
    const settings = MainProcessSettings.fromModule(resolve("module"), platform);
    const line = Promise.withResolvers<string>();
    const factory = new WindowFactory(settings, new SenderPolicy(settings.windowUrl), electron, new TaskbarIdentity("app", "app.ico", "app"),
      new AppIcons(resolve("icons"), platform, electron.theme, new Set()), new WindowPageServer(settings.windowFolder, () => undefined), t => line.resolve(t), false);

    const window = factory.create(WindowState.createDefault(ScreenArea.of({ x: 0, y: 0, width: 1920, height: 1080 })), null, "main");

    Assert.areEqual(`The window's page ${settings.windowUrl} didn't load: Error: ${FailingLoadWindow.message}`, await line.promise);
    Assert.areEqual(1, electron.windows.length);
    Assert.isTrue(electron.windows[0] === window, "the factory returns the window it loaded");
  }

  @TestMethod
  @TestData("win32")
  @TestData("linux")
  @TestData("darwin")
  public async logsNothingForAWindowClosedWhileItsPageLoads(platform: string): Promise<void> {
    const electron = new ClosedWhileLoadingElectron();
    const settings = MainProcessSettings.fromModule(resolve("module"), platform);
    const lines: string[] = [];
    const factory = new WindowFactory(settings, new SenderPolicy(settings.windowUrl), electron, new TaskbarIdentity("app", "app.ico", "app"),
      new AppIcons(resolve("icons"), platform, electron.theme, new Set()), new WindowPageServer(settings.windowFolder, () => undefined), t => lines.push(t), false);

    const window = factory.create(WindowState.createDefault(ScreenArea.of({ x: 0, y: 0, width: 1920, height: 1080 })), null, "main");
    const loads = await Promise.allSettled(electron.loads);

    Assert.areEqual(JSON.stringify([`rejected Error: ${ClosedWhileLoadingWindow.message}`]), JSON.stringify(loads.map(t => t.status === "rejected" ? `${t.status} ${String(t.reason)}` : t.status)));
    Assert.isTrue(window.webContents.isDestroyed() && !window.isDestroyed(), "the page went as its window closed, before the window did");
    Assert.areEqual(JSON.stringify([]), JSON.stringify(lines));
  }

  private static startOfferingAsync(platform: string, offersWindowOpacity: boolean | undefined, files: FakeDeviceFiles = new FakeDeviceFiles(),
    process: FakeMainProcessEnvironment = new FakeMainProcessEnvironment(platform)): Promise<FakeElectron> {
    return MainProcessStartFixture.startReadyAsync(platform, undefined, undefined, undefined, process, files, undefined, undefined, undefined, undefined, undefined, offersWindowOpacity);
  }

  private static wayland(platform: string): FakeMainProcessEnvironment {
    return new FakeMainProcessEnvironment(platform, [], { XDG_SESSION_TYPE: "wayland" });
  }

  private static keeping(opacity: number | string | null): FakeDeviceFiles {
    const files = new FakeDeviceFiles();
    files.appearance.kept = { "desktop.windowOpacity": opacity };
    return files;
  }

  private static async verifyWindowAsync(platform: string, verifyTitleBar: (window: FakeMainProcessWindow) => void): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync(platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    const settings = MainProcessStartFixture.settings(platform);

    Assert.areEqual(1, electron.windows.length);
    Assert.areEqual(JSON.stringify({
      width: 1280,
      height: 800,
      minWidth: 640,
      minHeight: 480,
      show: false,
      title: "Noldova Desktop Sample",
      titleBarStyle: "hidden",
      webPreferences: {
        preload: settings.preloadPath,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        nodeIntegrationInWorker: false,
        webviewTag: true,
        disableHtmlFullscreenWindowResize: true,
        webSecurity: true,
        spellcheck: true
      }
    }), JSON.stringify({ ...window.options, titleBarOverlay: undefined, trafficLightPosition: undefined, transparent: undefined, vibrancy: undefined, visualEffectState: undefined, icon: undefined, webPreferences: { ...window.options.webPreferences, additionalArguments: undefined } }));
    const preload = PreloadArgumentFixture.read(window.options.webPreferences?.additionalArguments);
    Assert.areEqual("desktop|67108864|null", `${preload.readString("bridge")}|${preload.readInteger("pastedByteLimit")}|${JSON.stringify(preload.readValue("appearance"))}`);
    Assert.areEqual("desktop:ready|desktop:windowError", `${preload.readObject("channels").readString("ready")}|${preload.readObject("channels").readString("windowError")}`);
    Assert.areEqual("desktop-window://app/index.html", window.loadedUrl);
    Assert.isTrue(window.servedAtLoad.includes("desktop-window"), window.servedAtLoad.join(","));
    Assert.isFalse(window.isShown);
    verifyTitleBar(window);
  }
}
