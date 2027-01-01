/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BrowserWindowConstructorOptions } from "electron";

import type { IElectron, ISessionHost } from "@noldova/desktop.electron";

import { FakeApplicationHost } from "./fake-application-host.fixture.js";
import { FakeClipboardHost } from "./fake-clipboard-host.fixture.js";
import { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";
import { FakeDialogHost } from "./fake-dialog-host.fixture.js";
import { FakeDisplayHost } from "./fake-display-host.fixture.js";
import { FakeIpcHost } from "./fake-ipc-host.fixture.js";
import { FakeMenuHost } from "./fake-menu-host.fixture.js";
import { FakeNativeUpdater } from "./fake-native-updater.fixture.js";
import { FakeNotificationHost } from "./fake-notification-host.fixture.js";
import { FakePowerMonitorHost } from "./fake-power-monitor-host.fixture.js";
import { FakePowerSaveHost } from "./fake-power-save-host.fixture.js";
import { FakeSchemeRegistry } from "./fake-scheme-registry.fixture.js";
import { FakeSecretStorageHost } from "./fake-secret-storage-host.fixture.js";
import { FakeSession } from "./fake-session.fixture.js";
import { FakeShellHost } from "./fake-shell-host.fixture.js";
import { FakeShortcutHost } from "./fake-shortcut-host.fixture.js";
import { FakeThemeHost } from "./fake-theme-host.fixture.js";
import { FakeTrayHost } from "./fake-tray-host.fixture.js";
import { FakeWebViewEngine } from "./fake-web-view-engine.fixture.js";
import { FakeWindowCover } from "./fake-window-cover.fixture.js";
import { FakeWindowLayer } from "./fake-window-layer.fixture.js";
import { FakeWindowSession } from "./fake-window-session.fixture.js";

export class FakeElectron implements IElectron {
  public browser?: NonNullable<IElectron["browser"]>;
  public microphone?: NonNullable<IElectron["microphone"]>;
  public engineVersion?: string;
  public components?: NonNullable<IElectron["components"]>;
  public readonly app: FakeApplicationHost;
  public readonly ipcMain: FakeIpcHost = new FakeIpcHost();
  public readonly defaultSession: FakeSession = new FakeSession();
  public readonly session: ISessionHost = { defaultSession: this.defaultSession };
  public readonly protocol: FakeSchemeRegistry = new FakeSchemeRegistry(t => this.app.refuseAfterReady(t));
  public readonly windowSession: FakeWindowSession = new FakeWindowSession();
  public readonly menu: FakeMenuHost = new FakeMenuHost();
  public readonly screen: FakeDisplayHost = new FakeDisplayHost();
  public readonly clipboard: FakeClipboardHost = new FakeClipboardHost();
  public readonly shell: FakeShellHost = new FakeShellHost();
  public readonly dialog: FakeDialogHost = new FakeDialogHost();
  public readonly notifications: FakeNotificationHost = new FakeNotificationHost();
  public readonly theme: FakeThemeHost = new FakeThemeHost();
  public readonly tray: FakeTrayHost = new FakeTrayHost();
  public readonly shortcuts: FakeShortcutHost = new FakeShortcutHost();
  public readonly nativeUpdater: FakeNativeUpdater = new FakeNativeUpdater();
  public readonly webViews: FakeWebViewEngine;
  public readonly safeStorage: FakeSecretStorageHost = new FakeSecretStorageHost();
  public readonly powerSaveBlocker: FakePowerSaveHost = new FakePowerSaveHost();
  public readonly powerMonitor: FakePowerMonitorHost = new FakePowerMonitorHost();
  public readonly windows: FakeMainProcessWindow[] = [];
  public readonly layers: FakeWindowLayer[] = [];
  public readonly covers: FakeWindowCover[] = [];
  public windowIdOffset: number = 0;
  public answersCloseAsks: boolean = true;
  public readonly silentKeeps: Set<FakeMainProcessWindow> = new Set();

  public constructor(hasLock: boolean = true, isPackaged: boolean = false, webViews: FakeWebViewEngine = new FakeWebViewEngine()) {
    this.webViews = webViews;
    this.app = new FakeApplicationHost(hasLock, isPackaged);
    this.dialog.isAppReady = () => this.app.isReady;
    this.nativeUpdater.onInstall = () => {
      for (const window of this.windows)
        window.close();
      if (this.windows.every(t => t.isDestroyed()))
        this.app.quitFully();
    };
  }

  public createLayer(): FakeWindowLayer {
    const layer = new FakeWindowLayer();
    this.layers.push(layer);
    return layer;
  }

  public createCover(): FakeWindowCover {
    const cover = new FakeWindowCover();
    this.covers.push(cover);
    return cover;
  }

  public createWindow(options: BrowserWindowConstructorOptions): FakeMainProcessWindow {
    const window = new FakeMainProcessWindow(options, this.windows.length + 1, this.windowSession, this.windows.length + 1 + this.windowIdOffset);
    this.windows.push(window);
    window.webContents.onSent = (channel, values) => {
      if (channel === "desktop:closeRequest" && (this.answersCloseAsks && values[1] === "Ask" || !this.silentKeeps.has(window) && values[1] === "Keep"))
        queueMicrotask(() => {
          this.ipcMain.invoke("desktop:closeAnswer", { sender: { id: window.webContents.id }, senderFrame: { url: window.webContents.url, parent: null } }, values[0], true);
        });
    };
    return window;
  }
}
