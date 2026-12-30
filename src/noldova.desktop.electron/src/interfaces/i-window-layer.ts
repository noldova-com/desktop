/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle, WindowOpenHandlerResponse } from "electron";

import type { ILayerPressTarget } from "./i-layer-press-target.js";
import type { IWebViewInput } from "./i-web-view-input.js";
import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "./i-web-view-pointer-event.js";

export interface IWindowLayer {
  readonly opening: WindowOpenHandlerResponse;
  readonly secondPressTime: number;

  onMouse(listener: (input: IWebViewPointerEvent) => void): void;
  onKey(listener: (input: IWebViewInput) => void): void;
  onReleased(listener: () => void): void;
  readPressAsync(press: IWebViewMouseEvent): Promise<unknown>;
  forgetPresses(): void;
  findUnder(x: number, y: number): ILayerPressTarget | null;
  show(bounds: Rectangle): void;
  hide(): void;
  focus(): void;
  close(): void;
}
