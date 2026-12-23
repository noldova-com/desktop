/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDismissal } from "../enums/web-view-dismissal.js";

export interface IWebViewDismissed {
  readonly watch: number;
  readonly reason: WebViewDismissal;
}
