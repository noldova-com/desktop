/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewInputEvent } from "./i-web-view-input-event.js";

export interface IWebViewPointerEvent extends IWebViewInputEvent {
  readonly x: number;
  readonly y: number;
  readonly button?: string;
  readonly clickCount?: number;
  readonly modifiers?: readonly string[];
}
