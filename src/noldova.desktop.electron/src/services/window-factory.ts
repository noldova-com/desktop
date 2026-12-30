/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BrowserWindowConstructorOptions } from "electron";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { ShellSettings } from "@noldova/desktop.runtime";

import { WindowMaterial } from "../enums/window-material.js";
import type { ILayerPressRecord } from "../interfaces/i-layer-press-record.js";
import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import type { IElectron } from "../interfaces/i-electron.js";
import type { MainProcessSettings } from "../models/main-process-settings.js";
import { PreloadSettings } from "../models/preload-settings.js";
import type { TaskbarIdentity } from "../models/taskbar-identity.js";
import type { WindowAppearance } from "../models/window-appearance.js";
import type { WindowState } from "../models/window-state.js";
import { Resources } from "../resources.js";
import type { AppIcons } from "./app-icons.js";
import type { SenderPolicy } from "./sender-policy.js";
import { WindowGround } from "./window-ground.js";
import { WindowLayers } from "./window-layers.js";
import type { WindowPageServer } from "./window-page-server.js";

export class WindowFactory {
  private readonly settings: MainProcessSettings;
  private readonly policy: SenderPolicy;
  private readonly electron: IElectron;
  private readonly taskbar: TaskbarIdentity;
  private readonly icons: AppIcons;
  private readonly pages: WindowPageServer;
  private readonly presses: () => ILayerPressRecord;
  private readonly log: (text: string) => void;
  private readonly isTimingStartup: boolean;
  private readonly fixedSettings: JsonObject;
  private readonly materials: WeakMap<IMainProcessWindow, WindowMaterial> = new WeakMap<IMainProcessWindow, WindowMaterial>();
  private readonly grounds: WeakMap<IMainProcessWindow, WindowGround> = new WeakMap<IMainProcessWindow, WindowGround>();
  private readonly layers: WeakMap<IMainProcessWindow, WindowLayers> = new WeakMap<IMainProcessWindow, WindowLayers>();

  public constructor(settings: MainProcessSettings, policy: SenderPolicy, electron: IElectron, taskbar: TaskbarIdentity, icons: AppIcons, pages: WindowPageServer,
    presses: () => ILayerPressRecord, log: (text: string) => void, isTimingStartup: boolean, fixedSettings: JsonObject) {
    this.settings = settings;
    this.policy = policy;
    this.electron = electron;
    this.taskbar = taskbar;
    this.icons = icons;
    this.pages = pages;
    this.presses = presses;
    this.log = log;
    this.isTimingStartup = isTimingStartup;
    this.fixedSettings = fixedSettings;
  }

  public create(state: WindowState, kept: JsonObject | null, key: string): IMainProcessWindow {
    const appearance = this.offeredOf(kept);
    const options: BrowserWindowConstructorOptions = {
      width: state.width,
      height: state.height,
      minWidth: Resources.windowMinimumWidth,
      minHeight: Resources.windowMinimumHeight,
      show: false,
      title: Resources.applicationName,
      titleBarStyle: Resources.hiddenTitleBarStyle,
      webPreferences: {
        preload: this.settings.preloadPath,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        nodeIntegrationInWorker: false,
        webviewTag: true,
        disableHtmlFullscreenWindowResize: true,
        webSecurity: true,
        spellcheck: true,
        additionalArguments: [new PreloadSettings(appearance, this.settings.isManyWindows, key, this.settings.canBeTranslucent,
          this.isTimingStartup, this.settings.isElevated).toArgument()]
      }
    };
    if (this.settings.isMac) {
      options.trafficLightPosition = { ...Resources.trafficLightPosition };
      options.visualEffectState = Resources.keptVibrancyState;
    }
    else
      options.icon = this.icons.themedWindow;
    if (this.isWindows)
      options.titleBarOverlay = true;
    if (this.settings.canBeTranslucent && !this.isWindows && !this.settings.isMac)
      options.transparent = true;
    const canTurnTranslucent = this.settings.isMac && this.settings.canBeTranslucent && this.settings.offersWindowOpacity;
    if (canTurnTranslucent)
      options.vibrancy = Resources.windowVibrancy;
    const window = this.electron.createWindow(options);
    if (canTurnTranslucent)
      window.setVibrancy(null);
    this.grounds.set(window, new WindowGround(window, this.settings.isMac));
    if (this.isWindows)
      window.setAppDetails(this.taskbar.toAppDetails());
    if (!this.settings.isMac)
      this.followTheme(window);
    const contents = window.webContents;
    contents.on(Resources.willNavigateEvent, (event, url) => {
      if (!this.policy.isWindowUrl(url))
        event.preventDefault();
    });
    contents.on(Resources.willRedirectEvent, (event, url) => {
      if (!this.policy.isWindowUrl(url))
        event.preventDefault();
    });
    contents.on(Resources.willFrameNavigateEvent, navigation => {
      if (!this.policy.isWindowUrl(navigation.url))
        navigation.preventDefault();
    });
    this.layers.set(window, new WindowLayers(this.electron, window, this.policy, this.presses, this.log));
    contents.setWebRTCIPHandlingPolicy(Resources.webViewRtcPolicy);
    const address = this.settings.windowUrl;
    this.pages.serveOn(contents.session);
    window.loadURL(address).catch((error: unknown) => {
      if (!contents.isDestroyed())
        this.log(Resources.formatWindowPageNotLoaded(address, String(error)));
    });
    return window;
  }

  public paint(window: IMainProcessWindow, appearance: WindowAppearance): void {
    const isClear = appearance.isTranslucent && this.settings.canBeTranslucent;
    const material = !isClear ? WindowMaterial.Solid : appearance.isBlurred ? WindowMaterial.Blurred : WindowMaterial.Clear;
    if (material !== (this.materials.get(window) ?? WindowMaterial.Solid))
      this.changeMaterial(window, material);
    this.grounds.get(window)?.paint(appearance.background, isClear);
    if (this.settings.isMac)
      window.setWindowButtonPosition?.({ x: Resources.trafficLightPosition.x, y: Math.round((appearance.titleBarHeight - Resources.trafficLightHeight) / 2) });
    if (this.isWindows)
      window.setTitleBarOverlay({ color: appearance.titleBar, symbolColor: appearance.titleBarText, height: appearance.titleBarHeight });
  }

  public placeLayer(window: IMainProcessWindow, name: unknown, place: unknown): void {
    this.layers.get(window)?.place(name, place);
  }

  private offeredOf(appearance: JsonObject | null): JsonObject | null {
    if (Object.isNull(appearance))
      return null;
    const unoffered: readonly string[] = this.settings.offersWindowOpacity ? [] : [ShellSettings.windowOpacity.text, ShellSettings.windowBlur.text];
    return Object.fromEntries(Object.entries(appearance).filter(([name]) => !unoffered.includes(name)).map(([name, value]) => [name, this.fixedSettings[name] ?? value]));
  }

  private changeMaterial(window: IMainProcessWindow, material: WindowMaterial): void {
    this.materials.set(window, material);
    const isBlurred = material === WindowMaterial.Blurred;
    if (this.isWindows)
      window.setBackgroundMaterial(isBlurred ? Resources.acrylicMaterial : Resources.noMaterial);
    else if (this.settings.isMac) {
      window.setVibrancy(isBlurred ? Resources.windowVibrancy : null);
      window.setHasShadow(material !== WindowMaterial.Clear);
    }
  }

  private get isWindows(): boolean {
    return this.settings.platform === Resources.windowsPlatform;
  }

  private followTheme(window: IMainProcessWindow): void {
    const theme = this.icons.theme;
    const update = (): void => window.setIcon(this.icons.themedWindow);
    theme.on(Resources.themeUpdatedEvent, update);
    window.once(Resources.closedEvent, () => theme.off(Resources.themeUpdatedEvent, update));
  }
}
