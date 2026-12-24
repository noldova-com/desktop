/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class WebViewPageWait {
  private readonly guest: Element;
  private readonly checkPageAsync: (isLast: boolean) => Promise<boolean>;
  private timer: ReturnType<typeof setTimeout> | undefined = undefined;
  private wait: number = 0;
  private checks: number = 0;

  public constructor(guest: Element, checkPageAsync: (isLast: boolean) => Promise<boolean>) {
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
    const isWithoutPage = this.guest.isConnected && await this.checkPageAsync(this.checks + 1 >= Resources.webViewPageCheckLimit);
    if (wait !== this.wait)
      return;
    this.checks = isWithoutPage ? this.checks + 1 : 0;
    this.schedule(wait);
  }
}
