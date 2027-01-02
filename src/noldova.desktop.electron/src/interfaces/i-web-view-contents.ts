/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RenderProcessGoneDetails } from "electron";

import type { IFindInPageOptions } from "./i-find-in-page-options.js";
import type { IFoundInPageResult } from "./i-found-in-page-result.js";
import type { IFrameNavigation } from "./i-frame-navigation.js";
import type { IIsolatedScript } from "./i-isolated-script.js";
import type { ILoginDetails } from "./i-login-details.js";
import type { IPreventableEvent } from "./i-preventable-event.js";
import type { IWebViewBoxRequest } from "./i-web-view-box-request.js";
import type { IWebViewConsoleMessage } from "./i-web-view-console-message.js";
import type { IWebViewDebugger } from "./i-web-view-debugger.js";
import type { IWebViewInput } from "./i-web-view-input.js";
import type { IWebViewInputEvent } from "./i-web-view-input-event.js";
import type { IWebViewKeyEvent } from "./i-web-view-key-event.js";
import type { IWebViewMenuFrame } from "./i-web-view-menu-frame.js";
import type { IWebViewMenuParams } from "./i-web-view-menu-params.js";
import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "./i-web-view-pointer-event.js";
import type { IWindowNavigation } from "./i-window-navigation.js";
import type { IWindowOpenDetails } from "./i-window-open-details.js";
import type { WebViewHistory } from "../models/web-view-history.js";
import type { WebViewSentForm } from "../models/web-view-sent-form.js";
import type { WindowOpenAnswer } from "../models/window-open-answer.js";

export interface IWebViewContents {
  readonly id: number;
  readonly debugger: IWebViewDebugger;

  loadURL(url: string, form?: WebViewSentForm | null): Promise<void>;
  startProcess(): void;
  getURL(): string;
  getTitle(): string;
  isLoading(): boolean;
  isLoadingMainFrame(): boolean;
  isDestroyed(): boolean;
  isCurrentlyAudible(): boolean;
  isDevToolsOpened(): boolean;
  closeUnlessRefusedAsync(): Promise<boolean>;
  canGoBack(): boolean;
  canGoForward(): boolean;
  readHistoryEntry(offset: number): string | null;
  removeHistoryEntry(offset: number): void;
  readHistory(): WebViewHistory;
  readFrameId(processId: number, routingId: number): number | null;
  readFrameIds(): readonly number[];
  readFrameOrigins(): readonly string[];
  restoreHistoryAsync(history: WebViewHistory): Promise<void>;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stop(): void;
  takeDialogs(run: (request: IWebViewBoxRequest, answer: (isAccepted: boolean, text: string) => void) => void, cancel: () => void): void;
  sharesProcess(other?: number): boolean;
  endProcess(): void;
  setWindowOpenHandler(handler: (details: IWindowOpenDetails) => WindowOpenAnswer): void;
  setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void;
  getZoomFactor(): number;
  setZoomFactor(factor: number): void;
  allowMagnify(maximum: number): void;
  setAudioMuted(isMuted: boolean): void;
  findInPage(text: string, options: IFindInPageOptions): number;
  stopFindInPage(action: "clearSelection"): void;
  sendInputEvent(event: IWebViewKeyEvent): void;
  sendMouseEvent(event: IWebViewMouseEvent, scale?: number): Promise<boolean>;
  readOrigin(): string;
  isKeyboardOnHost(): boolean;
  readFocusedFrame(): IWebViewMenuFrame | null;
  isEditableFocusedAsync(): Promise<boolean>;
  hasLinkAsync(address: string, isFocusCounted: boolean, sessions: readonly string[]): Promise<boolean>;
  insertText(text: string): Promise<void>;
  undo(): void;
  redo(): void;
  cut(): void;
  copy(): void;
  paste(): void;
  pasteAndMatchStyle(): void;
  delete(): void;
  selectAll(): void;
  replaceMisspelling(text: string): void;
  copyImageAt(x: number, y: number): void;
  downloadURL(url: string, referrer: string | null): void;
  insertUserStylesAsync(styles: string): Promise<void>;
  executeJavaScriptInIsolatedWorld(worldId: number, scripts: IIsolatedScript[]): Promise<unknown>;
  executeJavaScriptInMainFrame(code: string): Promise<unknown>;
  executeJavaScriptInFrame(url: string, code: string): Promise<unknown>;
  executeJavaScriptInNamedWorld(worldName: string, code: string, isPress?: boolean): Promise<unknown>;
  on(event: "enter-html-full-screen" | "leave-html-full-screen", listener: () => void): unknown;
  on(event: "will-prevent-unload", listener: (event: IPreventableEvent) => void): unknown;
  on(event: "will-frame-navigate", listener: (navigation: IFrameNavigation) => void): unknown;
  on(event: "did-start-navigation" | "did-redirect-navigation", listener: (navigation: IWindowNavigation) => void): unknown;
  on(event: "audio-state-changed", listener: () => void): unknown;
  on(event: "will-attach-webview", listener: (event: IPreventableEvent) => void): unknown;
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;
  on(event: "did-frame-finish-load", listener: (event: unknown, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;
  on(event: "did-frame-navigate", listener: (event: unknown, url: string, code: number, status: string, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;
  on(event: "did-navigate-in-page", listener: (event: unknown, url: string, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;
  on(event: "did-start-loading" | "did-stop-loading" | "dom-ready" | "did-navigate" | "did-navigate-in-page" | "page-title-updated" | "destroyed" | "blur", listener: () => void): unknown;
  on(event: "did-navigate", listener: (event: unknown, url?: string) => void): unknown;
  on(event: "did-fail-load", listener: (event: unknown, code: number, description: string, url: string, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;
  on(event: "render-process-gone", listener: (event: unknown, details: RenderProcessGoneDetails) => void): unknown;
  on(event: "certificate-error", listener: (event: IPreventableEvent, url: string, error: string, certificate: unknown, callback: (isTrusted: boolean) => void, isMainFrame?: boolean) => void): unknown;
  on(event: "select-client-certificate", listener: (event: IPreventableEvent, url: string, list: unknown, callback: () => void) => void): unknown;
  on(event: "input-event", listener: (event: unknown, input: IWebViewInputEvent) => void): unknown;
  on(event: "before-mouse-event", listener: (event: IPreventableEvent, input: IWebViewPointerEvent) => void): unknown;
  on(event: "login", listener: (event: IPreventableEvent, details: ILoginDetails, info: unknown, callback: (name?: string, password?: string) => void) => void): unknown;
  on(event: "found-in-page", listener: (event: unknown, result: IFoundInPageResult) => void): unknown;
  on(event: "zoom-changed", listener: (event: unknown, direction: string) => void): unknown;
  on(event: "context-menu", listener: (event: unknown, params: IWebViewMenuParams) => void): unknown;
  on(event: "console-message", listener: (event: IWebViewConsoleMessage) => void): unknown;
  on(event: "page-favicon-updated", listener: (event: unknown, favicons: string[]) => void): unknown;
  on(event: "update-target-url", listener: (event: unknown, url: string) => void): unknown;
  removeListener(event: "update-target-url", listener: (event: unknown, url: string) => void): unknown;
}
