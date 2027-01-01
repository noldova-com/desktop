/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPermission } from "@noldova/desktop.protocol";

import type { ScrollPhase } from "../enums/scroll-phase.js";
import type { IDeveloperToolsOptions } from "./i-developer-tools-options.js";
import type { IDeveloperToolsWindow } from "./i-developer-tools-window.js";
import type { IWebViewAppHost } from "./i-web-view-app-host.js";
import type { IWebViewContents } from "./i-web-view-contents.js";
import type { IWebViewGuest } from "./i-web-view-guest.js";
import type { IWebViewSession } from "./i-web-view-session.js";

export interface IWebViewEngine {
  readonly engineVersion: string;
  readonly userAgent: string;
  readonly cacheSize: number;
  readonly takesLogins?: boolean;
  readSession(partition: string): IWebViewSession;
  setFallbackUserAgent(userAgent: string): void;
  findGuest(contentsId: number): IWebViewGuest | null;
  watchAttach(isAllowed: (windowId: number, partition: string) => boolean, log: (text: string) => void,
    claim?: (windowId: number, partition: string, view: string) => boolean, attached?: (windowId: number, contents: IWebViewContents) => void,
    startsSound?: (windowId: number, partition: string, view: string) => boolean): void;
  askSystemAsync?(permission: WebViewPermission): Promise<boolean>;
  readonly apps?: IWebViewAppHost;
  swipesHistory?(): boolean;
  watchScrollPhases?(hear: (phase: ScrollPhase) => void, log: (text: string) => void): void;
  openDeveloperToolsAsync?(contentsId: number, options: IDeveloperToolsOptions): Promise<IDeveloperToolsWindow | null>;
  now(): number;
  waitAsync(milliseconds: number, signal: AbortSignal): Promise<void>;
}
