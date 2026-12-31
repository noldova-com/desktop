/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import type { WebViewToolsDock } from "@noldova/desktop.protocol";

import type { IPreventableEvent } from "./i-preventable-event.js";
import type { IWebViewInput } from "./i-web-view-input.js";

export interface IDeveloperToolsWindow {
  show(): void;
  close(): void;
  moveTo(dock: WebViewToolsDock, bounds: Rectangle, isMaximized: boolean): void;
  place(bounds: Rectangle | null, isAway: boolean, hasKeyboard: boolean): void;
  showPartAsync(part: Rectangle | null): Promise<void>;
  captureAsync(): Promise<string>;
  setTitle(title: string): void;
  setStyles(styles: string): void;
  inspect(x: number, y: number): void;
  getNormalBounds(): Rectangle;
  isMaximized(): boolean;
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;
  on(event: "dock-chosen", listener: (dock: WebViewToolsDock) => void): unknown;
  on(event: "closing" | "closed" | "pressed", listener: () => void): unknown;
}
