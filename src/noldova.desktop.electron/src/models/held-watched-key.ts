/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewWatchedKey } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";

export class HeldWatchedKey {
  public readonly key: WebViewWatchedKey;
  public readonly guest: IWebViewContents;
  public isTold: boolean = false;

  public constructor(key: WebViewWatchedKey, guest: IWebViewContents) {
    this.key = key;
    this.guest = guest;
  }
}
