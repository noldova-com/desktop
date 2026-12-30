/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";

export interface ILayerPressTarget {
  focus(): void;
  sendMouse(event: IWebViewMouseEvent): void;
}
