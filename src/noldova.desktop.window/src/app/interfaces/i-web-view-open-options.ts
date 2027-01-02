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
  readonly downloadsWait?: boolean;
  readonly downloadsNeedPermit?: boolean;
  readonly sessionKey?: string;
  readonly keepsFormText?: boolean;
  readonly historyOf?: string;
  readonly startsFresh?: boolean;
  readonly keepsClosedHistory?: boolean;
  readonly startAddress?: string;
  readonly startsMuted?: boolean;
  readonly developerTools?: boolean;
}
