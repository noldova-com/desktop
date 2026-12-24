/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MouseInputEvent } from "electron";

export interface IWebViewMouseEvent {
  readonly type: "mouseDown" | "mouseUp" | "mouseMove";
  readonly x: number;
  readonly y: number;
  readonly globalX?: number;
  readonly globalY?: number;
  readonly button: NonNullable<MouseInputEvent["button"]>;
  readonly clickCount: number;
  readonly modifiers: readonly NonNullable<MouseInputEvent["modifiers"]>[number][];
}
