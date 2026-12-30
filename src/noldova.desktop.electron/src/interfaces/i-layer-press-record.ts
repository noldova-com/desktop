/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewInput } from "./i-web-view-input.js";
import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";

export interface ILayerPressRecord {
  now(): number;
  keysOf(windowId: number): IWebViewMouseEvent["modifiers"];
  noteWindowKey(windowId: number, input: IWebViewInput): void;
  notePassedPress(windowId: number, event: IWebViewMouseEvent): void;
}
