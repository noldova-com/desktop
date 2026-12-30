/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";

export interface ILayerPressTarget {
  readonly isPage: boolean;

  isSameAs(other: ILayerPressTarget): boolean;
  focus(): void;
  sendMouse(event: IWebViewMouseEvent): void;
}
