/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import type { IPreventableEvent } from "./i-preventable-event.js";
import type { IWebViewInput } from "./i-web-view-input.js";

export interface IDeveloperToolsWindow {
  show(): void;
  close(): void;
  setTitle(title: string): void;
  setStyles(styles: string): void;
  inspect(x: number, y: number): void;
  getNormalBounds(): Rectangle;
  isMaximized(): boolean;
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;
  on(event: "closing" | "closed", listener: () => void): unknown;
}
