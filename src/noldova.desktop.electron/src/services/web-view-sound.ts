/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewUnusedPage } from "../models/web-view-unused-page.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewSound {
  private readonly used: string[] = [];

  public notePage(page: WebViewUnusedPage): void {
    page.contents.setAudioMuted(!this.isUsed(page.address));
  }

  public noteUse(page: WebViewUnusedPage): void {
    if (!this.isUsed(page.address))
      this.used.push(page.address);
    page.contents.setAudioMuted(false);
  }

  private isUsed(address: string): boolean {
    return this.used.some(t => WebViewSite.isSame(t, address));
  }
}
