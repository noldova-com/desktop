/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";

export class WebViewUnusedPage {
  public readonly contents: IWebViewContents;
  public readonly address: string;
  public readonly isTold: boolean;

  public constructor(contents: IWebViewContents, address: string, isTold: boolean) {
    this.contents = contents;
    this.address = address;
    this.isTold = isTold;
  }
}
