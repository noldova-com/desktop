/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewCutAddress, WebViewDocument, WebViewInjection, WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

export interface IWebViewFilter {
  judge(request: WebViewRequest): WebViewVerdict | WebViewCutAddress | Promise<WebViewVerdict | WebViewCutAddress>;

  injectAsync?(document: WebViewDocument): Promise<WebViewInjection | null>;
}
