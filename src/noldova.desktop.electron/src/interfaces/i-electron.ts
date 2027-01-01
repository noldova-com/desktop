/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BrowserWindowConstructorOptions } from "electron";

import type { IApplicationHost } from "./i-application-host.js";
import type { IBrowserHost } from "./i-browser-host.js";
import type { IClipboardHost } from "./i-clipboard-host.js";
import type { IMainProcessWindow } from "./i-main-process-window.js";
import type { IDialogHost } from "./i-dialog-host.js";
import type { IDisplayHost } from "./i-display-host.js";
import type { IEngineComponents } from "./i-engine-components.js";
import type { IIpcHost } from "./i-ipc-host.js";
import type { IMenuHost } from "./i-menu-host.js";
import type { IMicrophoneHost } from "./i-microphone-host.js";
import type { INativeUpdater } from "./i-native-updater.js";
import type { INotificationHost } from "./i-notification-host.js";
import type { IPowerMonitorHost } from "./i-power-monitor-host.js";
import type { IPowerSaveHost } from "./i-power-save-host.js";
import type { ISchemeRegistry } from "./i-scheme-registry.js";
import type { ISecretStorageHost } from "./i-secret-storage-host.js";
import type { ISessionHost } from "./i-session-host.js";
import type { IShellHost } from "./i-shell-host.js";
import type { IShortcutHost } from "./i-shortcut-host.js";
import type { IThemeHost } from "./i-theme-host.js";
import type { ITrayHost } from "./i-tray-host.js";
import type { IWebViewEngine } from "./i-web-view-engine.js";
import type { IWindowCover } from "./i-window-cover.js";
import type { IWindowLayer } from "./i-window-layer.js";

export interface IElectron {
  readonly browser?: IBrowserHost;

  readonly microphone?: IMicrophoneHost;

  readonly engineVersion?: string | undefined;

  readonly components?: IEngineComponents | undefined;

  readonly app: IApplicationHost;
  readonly ipcMain: IIpcHost;
  readonly session: ISessionHost;
  readonly protocol: ISchemeRegistry;
  readonly screen: IDisplayHost;
  readonly menu: IMenuHost;
  readonly clipboard: IClipboardHost;
  readonly shell: IShellHost;
  readonly dialog: IDialogHost;
  readonly notifications: INotificationHost;
  readonly theme: IThemeHost;
  readonly tray: ITrayHost;
  readonly shortcuts: IShortcutHost;
  readonly nativeUpdater: INativeUpdater;
  readonly webViews: IWebViewEngine;
  readonly safeStorage: ISecretStorageHost;
  readonly powerSaveBlocker: IPowerSaveHost;
  readonly powerMonitor: IPowerMonitorHost;

  createWindow(options: BrowserWindowConstructorOptions): IMainProcessWindow;
  createLayer(window: IMainProcessWindow): IWindowLayer;
  createCover(window: IMainProcessWindow): IWindowCover;
}
