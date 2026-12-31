/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";
import { WebViewPermission } from "@noldova/desktop.protocol";
import { app, session, systemPreferences, webContents, type Session } from "electron";

import type { ScrollPhase } from "../enums/scroll-phase.js";
import type { IDeveloperToolsOptions } from "../interfaces/i-developer-tools-options.js";
import type { IDeveloperToolsWindow } from "../interfaces/i-developer-tools-window.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewEngine } from "../interfaces/i-web-view-engine.js";
import type { IWebViewGuest } from "../interfaces/i-web-view-guest.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import { Resources } from "../resources.js";
import { ElectronDeveloperToolsWindow } from "./electron-developer-tools-window.js";
import { ElectronWebViewContents } from "./electron-web-view-contents.js";
import { ElectronWebViewSession } from "./electron-web-view-session.js";
import { MacScrollPhases } from "./mac-scroll-phases.js";
import { WebViewAttachGuard } from "./web-view-attach-guard.js";
import { WebViewCacheGuard } from "./web-view-cache-guard.js";
import { WebViewLogins } from "./web-view-logins.js";

export class ElectronWebViewEngine implements IWebViewEngine {
  public readonly engineVersion: string = process.versions.chrome;

  public readonly cacheSize: number;

  private readonly partitions: WeakMap<Session, string> = new WeakMap();
  private readonly logins: WeakMap<Session, WebViewLogins> = new WeakMap();
  private readonly takesLogins: boolean;
  private ownUserAgent: string | null = null;

  public constructor(cacheSize: number, takesLogins: boolean) {
    this.cacheSize = cacheSize;
    this.takesLogins = takesLogins;
  }

  public get userAgent(): string {
    this.ownUserAgent ??= app.userAgentFallback;
    return this.ownUserAgent;
  }

  public readSession(partition: string): IWebViewSession {
    const profile = session.fromPartition(partition, {
      cache: WebViewCacheGuard.isKept(app.commandLine.getSwitchValue(Resources.enableFeaturesSwitch), app.commandLine.getSwitchValue(Resources.disableFeaturesSwitch))
    });
    this.partitions.set(profile, partition);
    return new ElectronWebViewSession(profile, this.readLogins(profile));
  }

  public setFallbackUserAgent(userAgent: string): void {
    session.defaultSession.setUserAgent(this.userAgent);
    app.userAgentFallback = userAgent;
  }

  public findGuest(contentsId: number): IWebViewGuest | null {
    const guest = webContents.fromId(contentsId);
    if (Object.isUndefined(guest) || guest.isDestroyed() || guest.getType() !== Resources.webViewContentsType)
      return null;
    return { contents: new ElectronWebViewContents(guest, this.readLogins(guest.session)), hostId: guest.hostWebContents?.id ?? null, partition: this.partitions.get(guest.session) ?? null };
  }

  public watchAttach(isAllowed: (windowId: number, partition: string) => boolean, log: (text: string) => void,
    claim: (windowId: number, partition: string, view: string) => boolean = () => false, attached: (windowId: number, contents: IWebViewContents) => void = () => undefined): void {
    const guard = new WebViewAttachGuard(isAllowed, claim, log);
    app.on(Resources.webContentsCreatedEvent, (_event, contents) => {
      contents.on(Resources.willAttachWebviewEvent, (event, preferences, params) =>
        guard.judge(contents.id, contents.getType() === Resources.webViewContentsType, event, preferences, params));
      contents.on(Resources.didAttachWebviewEvent, (_event, guest) => attached(contents.id, new ElectronWebViewContents(guest, this.readLogins(guest.session))));
    });
  }

  public askSystemAsync(permission: WebViewPermission): Promise<boolean> {
    if (permission === WebViewPermission.ClipboardRead)
      return Promise.resolve(true);
    const device = permission === WebViewPermission.Camera ? "camera" : "microphone";
    if (process.platform === Resources.macPlatform)
      return systemPreferences.askForMediaAccess(device);
    return Promise.resolve(process.platform !== Resources.windowsPlatform || systemPreferences.getMediaAccessStatus(device) !== "denied");
  }

  public swipesHistory(): boolean {
    return !Resources.swipeSettingOff.includes(systemPreferences.getUserDefault(Resources.swipeSetting, "string"));
  }

  public watchScrollPhases(hear: (phase: ScrollPhase) => void, log: (text: string) => void): void {
    MacScrollPhases.open(process.platform, hear, log);
  }

  public async openDeveloperToolsAsync(contentsId: number, options: IDeveloperToolsOptions): Promise<IDeveloperToolsWindow | null> {
    const guest = webContents.fromId(contentsId);
    return Object.isUndefined(guest) || guest.isDestroyed() ? null : await ElectronDeveloperToolsWindow.openAsync(guest, options);
  }

  public now(): number {
    return performance.now();
  }

  public waitAsync(milliseconds: number, signal: AbortSignal): Promise<void> {
    return delay(milliseconds, undefined, { signal });
  }

  private readLogins(profile: Session): WebViewLogins {
    const logins = this.logins.get(profile) ?? new WebViewLogins(this.takesLogins);
    this.logins.set(profile, logins);
    return logins;
  }
}
