/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewHeldMouse } from "../models/web-view-held-mouse.js";
import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";

export interface IWebViewPressTarget {
  readonly contentsId: number | null;

  sendMouse(event: IWebViewMouseEvent, held: WebViewHeldMouse | null): void;
}
