/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WebViewUnusedPage } from "../models/web-view-unused-page.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewSound {
  private readonly usedHosts: string[] = [];

  public notePage(page: WebViewUnusedPage): void {
    page.contents.setAudioMuted(!this.isUsed(WebViewSite.hostOf(page.address)));
  }

  public noteUse(page: WebViewUnusedPage): void {
    const host = WebViewSite.hostOf(page.address);
    if (!String.isNullOrWhitespace(host) && !this.isUsed(host))
      this.usedHosts.push(host);
    page.contents.setAudioMuted(false);
  }

  private isUsed(host: string): boolean {
    return this.usedHosts.some(t => WebViewSite.isSameHost(t, host));
  }
}
