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
  private readonly giveUp: () => void;
  private timer: ReturnType<typeof setInterval> | undefined = undefined;
  private checks: number = 0;

  public constructor(guest: Element, giveUp: () => void) {
    this.guest = guest;
    this.giveUp = giveUp;
  }

  public start(): void {
    this.stop();
    this.checks = 0;
    this.timer = setInterval(() => this.check(), Resources.webViewPageCheckInterval);
  }

  public stop(): void {
    clearInterval(this.timer);
  }

  private check(): void {
    this.checks = this.guest.isConnected ? this.checks + 1 : 0;
    if (this.checks < Resources.webViewPageCheckLimit)
      return;
    this.stop();
    this.giveUp();
  }
}
