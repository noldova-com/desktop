/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewPressTarget } from "./i-web-view-press-target.js";

export interface IWebViewHeldPress {
  drop(view: IWebViewPressTarget): void;
  isDroppedIn(view: IWebViewPressTarget): boolean;
  isWithPage(view: IWebViewPressTarget): boolean;
}
