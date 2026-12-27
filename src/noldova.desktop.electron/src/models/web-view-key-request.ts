/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewKeyAccount } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";

export class WebViewKeyRequest {
  public readonly id: string;
  public readonly guest: IWebViewContents;
  public readonly context: number;
  public readonly session: string;
  public readonly origin: string;
  public readonly frameOrigin: string | null;
  public accounts: readonly WebViewKeyAccount[] = [];
  public choose: ((account: string | null) => void) | null = null;

  public constructor(id: string, guest: IWebViewContents, context: number, session: string, origin: string, frameOrigin: string | null) {
    this.id = id;
    this.guest = guest;
    this.context = context;
    this.session = session;
    this.origin = origin;
    this.frameOrigin = frameOrigin;
  }

  public isFrom(guest: IWebViewContents, context: number, session: string): boolean {
    return this.guest === guest && this.context === context && this.session === session;
  }

  public settle(account: string | null): void {
    const choose = this.choose;
    this.choose = null;
    choose?.(account);
  }
}
