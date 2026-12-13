/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDocument, WebViewInjection, WebViewRequest } from "@noldova/desktop.protocol";

export interface IWebViewFilterCaller {
  allowsAsync(request: WebViewRequest): Promise<boolean>;
  readInjectionAsync(document: WebViewDocument): Promise<WebViewInjection | null>;
}
