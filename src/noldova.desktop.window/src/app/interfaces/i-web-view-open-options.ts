/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDownloads } from "@noldova/desktop.protocol";

export interface IWebViewOpenOptions {
  readonly name?: string;
  readonly downloads?: WebViewDownloads;
  readonly sessionKey?: string;
}
