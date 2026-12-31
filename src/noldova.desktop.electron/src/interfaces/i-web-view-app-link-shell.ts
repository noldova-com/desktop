/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewApp } from "../models/web-view-app.js";

export interface IWebViewAppLinkShell {
  findAppAsync(address: string): Promise<WebViewApp | null>;
  openAsync(address: string): Promise<boolean>;
}
