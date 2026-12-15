/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewHandle } from "./i-web-view-handle.js";

export interface IOwnedWebView extends IWebViewHandle {
  withdraw(): void;
}
