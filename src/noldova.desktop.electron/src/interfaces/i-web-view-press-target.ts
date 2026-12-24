/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "./i-web-view-mouse-event.js";
import type { IWebViewSentInput } from "./i-web-view-sent-input.js";

export interface IWebViewPressTarget {
  readonly contentsId: number | null;

  sendMouseAsync(event: IWebViewMouseEvent, source: IWebViewSentInput | null): Promise<void>;
}
