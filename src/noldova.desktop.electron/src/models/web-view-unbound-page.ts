/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";

export class WebViewUnboundPage {
  public readonly contents: IWebViewContents;
  private wasReady: boolean = false;

  public constructor(contents: IWebViewContents) {
    this.contents = contents;
  }

  public checkOverdue(): boolean {
    const isReady = !String.isNullOrEmpty(this.contents.getURL()) && !this.contents.isLoading();
    const isOverdue = isReady && this.wasReady;
    this.wasReady = isReady;
    return isOverdue;
  }
}
