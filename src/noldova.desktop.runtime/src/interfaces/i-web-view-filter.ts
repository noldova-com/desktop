/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDocument, WebViewInjection, WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

export interface IWebViewFilter {
  judge(request: WebViewRequest): WebViewVerdict | Promise<WebViewVerdict>;

  injectAsync?(document: WebViewDocument): Promise<WebViewInjection | null>;
}
