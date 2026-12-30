/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle, WindowOpenHandlerResponse } from "electron";

import type { ILayerPressTarget } from "./i-layer-press-target.js";
import type { IWebViewPointerEvent } from "./i-web-view-pointer-event.js";

export interface IWindowLayer {
  readonly opening: WindowOpenHandlerResponse;
  readonly secondPressTime: number;

  onMouse(listener: (input: IWebViewPointerEvent) => void): void;
  onReleased(listener: () => void): void;
  findUnder(x: number, y: number): ILayerPressTarget | null;
  show(bounds: Rectangle): void;
  hide(): void;
  focus(): void;
  close(): void;
}
