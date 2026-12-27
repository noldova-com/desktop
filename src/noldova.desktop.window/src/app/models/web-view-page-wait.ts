/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import type { IWebViewGuest } from "../interfaces/i-web-view-guest.js";
import type { WebViewPageCheck } from "./web-view-page-check.js";

export class WebViewPageWait {
  private readonly guest: IWebViewGuest;
  private readonly checkPageAsync: (isLast: boolean) => Promise<WebViewPageCheck>;
  private timer: ReturnType<typeof setTimeout> | undefined = undefined;
  private wait: number = 0;
  private checks: number = 0;

  public constructor(guest: IWebViewGuest, checkPageAsync: (isLast: boolean) => Promise<WebViewPageCheck>) {
    this.guest = guest;
    this.checkPageAsync = checkPageAsync;
  }

  public start(): void {
    this.stop();
    this.checks = 0;
    this.schedule(this.wait);
  }

  public stop(): void {
    clearTimeout(this.timer);
    this.wait++;
  }

  private schedule(wait: number): void {
    this.timer = setTimeout(() => void this.checkAsync(wait), Resources.webViewPageCheckInterval);
  }

  private async checkAsync(wait: number): Promise<void> {
    const check = this.guest.isConnected ? await this.checkPageAsync(this.checks + 1 >= Resources.webViewPageCheckLimit) : null;
    if (wait !== this.wait || !Object.isNull(check) && this.isConnectedPage(check.connectedPage))
      return;
    this.checks = check?.isWithoutPage === true ? this.checks + 1 : 0;
    this.schedule(wait);
  }

  private isConnectedPage(contentsId: number | null): boolean {
    if (Object.isNull(contentsId))
      return false;
    try {
      return this.guest.getWebContentsId() === contentsId;
    }
    catch {
      return false;
    }
  }
}
