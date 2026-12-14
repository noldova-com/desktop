/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";

export class WebViewGuestWait {
  private guest: IWebViewContents | null = null;
  private wait: PromiseWithResolvers<void> | null = null;

  public startAsync(guest: IWebViewContents): Promise<void> {
    this.end(null);
    const wait = Promise.withResolvers<void>();
    this.guest = guest;
    this.wait = wait;
    return wait.promise;
  }

  public end(guest: IWebViewContents | null): void {
    if (!Object.isNull(guest) && this.guest !== guest)
      return;
    this.wait?.resolve();
    this.guest = null;
    this.wait = null;
  }
}
