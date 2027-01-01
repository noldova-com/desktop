/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IDeveloperToolsOptions, IWebViewAppHost, IWebViewContents, IWebViewEngine } from "@noldova/desktop.electron";
import type { WebViewPermission } from "@noldova/desktop.protocol";

import { FakeSessionMissingException } from "../exceptions/fake-session-missing.exception.js";
import { FakeClock } from "./fake-clock.fixture.js";
import { FakeDeveloperToolsWindow } from "./fake-developer-tools-window.fixture.js";
import { FakeWebView } from "./fake-web-view.fixture.js";
import { FakeWebViewSession } from "./fake-web-view-session.fixture.js";

export class FakeWebViewEngine implements IWebViewEngine {
  public readonly engineVersion: string = "156.0.8078.159";
  public readonly userAgent: string = "Sample/1.2.3 Chrome/156.0.8078.159 Electron/45.8.2";
  public readonly fallbackUserAgents: string[] = [];
  public readonly sessions: Map<string, FakeWebViewSession> = new Map();
  public readonly views: FakeWebView[] = [];
  public prepare: (view: FakeWebView) => void = () => undefined;
  public isAllowed: (windowId: number, partition: string) => boolean = () => false;
  public logRefusal: (text: string) => void = () => undefined;
  public claim: (windowId: number, partition: string, view: string) => boolean = () => false;
  public attached: (windowId: number, contents: IWebViewContents) => void = () => undefined;
  public startsSound: (windowId: number, partition: string, view: string) => boolean = () => false;
  public readonly openedApps: string[] = [];
  public appName: string = String.empty;
  public appPath: string = "/Applications/Example Meetings.app";
  public readonly apps?: IWebViewAppHost;
  public readonly systemAsks: WebViewPermission[] = [];
  public answerSystem: () => Promise<boolean> = () => Promise.resolve(true);
  public time: number = 1000;
  public cacheSize: number = 100;
  public takesLogins?: boolean;
  public readonly toolsWindows: FakeDeveloperToolsWindow[] = [];
  public readonly toolsOptions: IDeveloperToolsOptions[] = [];
  public openTools: () => Promise<boolean> = () => Promise.resolve(true);
  public readonly clock: FakeClock = new FakeClock();

  public constructor(hasApps: boolean = true) {
    if (hasApps)
      this.apps = {
        programs: ["/Applications/Desktop.app/Contents/MacOS/Desktop", "desktop.desktop"],
        readName: () => this.appName,
        readPathAsync: () => Promise.resolve(this.appPath),
        isOwn: () => false,
        openAsync: t => {
          this.openedApps.push(t);
          return Promise.resolve();
        }
      };
  }

  public readSession(partition: string): FakeWebViewSession {
    const session = this.sessions.get(partition) ?? new FakeWebViewSession();
    this.sessions.set(partition, session);
    return session;
  }

  public setFallbackUserAgent(userAgent: string): void {
    this.fallbackUserAgents.push(userAgent);
  }

  public createGuest(hostId: number | null, partition: string | null): FakeWebView {
    const view = new FakeWebView(500 + this.views.length, hostId, partition);
    this.views.push(view);
    this.prepare(view);
    return view;
  }

  public findGuest(contentsId: number): FakeWebView | null {
    const view = this.views.find(t => t.contents.id === contentsId);
    return Object.isUndefined(view) || view.contents.destroyed ? null : view;
  }

  public watchAttach(isAllowed: (windowId: number, partition: string) => boolean, log: (text: string) => void,
    claim: (windowId: number, partition: string, view: string) => boolean = () => false, attached: (windowId: number, contents: IWebViewContents) => void = () => undefined,
    startsSound: (windowId: number, partition: string, view: string) => boolean = () => false): void {
    this.isAllowed = isAllowed;
    this.logRefusal = log;
    this.claim = claim;
    this.attached = attached;
    this.startsSound = startsSound;
  }

  public askSystemAsync(permission: WebViewPermission): Promise<boolean> {
    this.systemAsks.push(permission);
    return this.answerSystem();
  }

  public async openDeveloperToolsAsync(_contentsId: number, options: IDeveloperToolsOptions): Promise<FakeDeveloperToolsWindow | null> {
    this.toolsOptions.push(options);
    if (!await this.openTools())
      return null;
    const window = new FakeDeveloperToolsWindow();
    this.toolsWindows.push(window);
    return window;
  }

  public now(): number {
    return this.time;
  }

  public waitAsync(milliseconds: number, signal: AbortSignal): Promise<void> {
    return this.clock.waitAsync(milliseconds, signal);
  }

  public session(partition: string): FakeWebViewSession {
    const session = this.sessions.get(partition);
    if (Object.isUndefined(session))
      throw new FakeSessionMissingException(partition);
    return session;
  }
}
