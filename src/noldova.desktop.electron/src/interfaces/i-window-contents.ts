/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RenderProcessGoneDetails, WindowOpenHandlerResponse } from "electron";

import type { IContextMenuParams } from "./i-context-menu-params.js";
import type { IFrameNavigation } from "./i-frame-navigation.js";
import type { IPreventableEvent } from "./i-preventable-event.js";
import type { IWebViewInput } from "./i-web-view-input.js";
import type { IWebViewInputEvent } from "./i-web-view-input-event.js";
import type { IWebViewPointerEvent } from "./i-web-view-pointer-event.js";
import type { IWindowLayerRequest } from "./i-window-layer-request.js";
import type { IWindowNavigation } from "./i-window-navigation.js";
import type { IWindowSession } from "./i-window-session.js";

export interface IWindowContents {
  readonly id: number;
  readonly session: IWindowSession;

  on(event: "will-navigate", listener: (event: IPreventableEvent, url: string) => void): unknown;
  on(event: "will-redirect", listener: (event: IPreventableEvent, url: string) => void): unknown;
  on(event: "will-frame-navigate", listener: (navigation: IFrameNavigation) => void): unknown;
  on(event: "render-process-gone", listener: (event: unknown, details: RenderProcessGoneDetails) => void): unknown;
  on(event: "did-start-navigation", listener: (navigation: IWindowNavigation) => void): unknown;
  on(event: "did-stop-loading", listener: () => void): unknown;
  on(event: "did-navigate", listener: (event: unknown, url: string) => void): unknown;
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;
  on(event: "before-mouse-event", listener: (event: IPreventableEvent, input: IWebViewPointerEvent) => void): unknown;
  on(event: "input-event", listener: (event: unknown, input: IWebViewInputEvent) => void): unknown;
  on(event: "context-menu", listener: (event: unknown, params: IContextMenuParams) => void): unknown;
  setWindowOpenHandler(handler: (request: IWindowLayerRequest) => WindowOpenHandlerResponse): void;
  setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void;
  send(channel: string, ...values: unknown[]): void;
  isLoading(): boolean;
  isCrashed(): boolean;
  isDestroyed(): boolean;
  focus(): void;
  reload(): void;
  forcefullyCrashRenderer(): void;
  undo(): void;
  redo(): void;
  cut(): void;
  copy(): void;
  paste(): void;
  selectAll(): void;
  replaceMisspelling(text: string): void;
  getOSProcessId(): number;
  getZoomFactor(): number;
  setZoomFactor(factor: number): void;
  executeJavaScript(code: string): Promise<unknown>;
}
