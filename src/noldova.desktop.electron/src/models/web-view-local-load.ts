/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { Resources } from "../resources.js";

export class WebViewLocalLoad {
  private readonly address: URL;
  private readonly isAsked: boolean;
  private request: number | null = null;

  public readonly origin: string;

  public constructor(url: string, origin: string, isAsked: boolean) {
    this.address = WebViewLocalLoad.withoutFragment(url);
    this.origin = origin;
    this.isAsked = isAsked;
  }

  public isAt(url: string): boolean {
    return URL.canParse(url) && WebViewLocalLoad.withoutFragment(url).href === this.address.href;
  }

  public takes(request: IWebViewRequest): boolean {
    if (!this.isAt(request.url) || (!Object.isNull(this.request) && this.request !== request.id))
      return false;
    this.request = request.id;
    return true;
  }

  public redirect(request: IWebViewRequest, origin: string | null): WebViewLocalLoad | null {
    if (Object.isNull(origin) || (origin !== this.origin && !this.isSecured(request.url)))
      return null;
    const next = new WebViewLocalLoad(request.url, origin, this.isAsked);
    next.request = this.request;
    return next;
  }

  public owns(request: IWebViewRequest): boolean {
    return this.request === request.id;
  }

  private isSecured(url: string): boolean {
    const target = new URL(url);
    return this.isAsked && Resources.plainProtocols.includes(this.address.protocol) && !Resources.plainProtocols.includes(target.protocol)
      && target.hostname === this.address.hostname;
  }

  private static withoutFragment(url: string): URL {
    const address = new URL(url);
    address.hash = String.empty;
    return address;
  }
}
