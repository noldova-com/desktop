/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { WebViewLocalGrant } from "../models/web-view-local-grant.js";
import type { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";

export class WebViewAskedLoad {
  private readonly navigation: number;
  private requestId: number | null = null;
  private address: string;
  private passedInputs: number | null = null;
  private ownAddress: string | null = null;

  public readonly guest: IWebViewContents;
  public readonly url: string;
  public readonly network: WebViewLocalGrant | null;
  public readonly policy: WebViewNavigationPolicy;

  public constructor(guest: IWebViewContents, url: string, policy: WebViewNavigationPolicy, navigation: number, network: WebViewLocalGrant | null = null) {
    this.network = network;
    this.guest = guest;
    this.url = url;
    this.policy = policy;
    this.navigation = navigation;
    this.address = WebViewAskedLoad.withoutFragment(url);
  }

  public takesRequest(request: IWebViewRequest): boolean {
    const address = WebViewAskedLoad.withoutFragment(request.url);
    if (address === this.ownAddress)
      return true;
    if (Object.isNull(this.requestId) && address === this.address)
      this.requestId = request.id;
    if (this.owns(request.id))
      this.address = address;
    return Object.isNull(this.requestId) || this.owns(request.id);
  }

  public owns(requestId: number): boolean {
    return this.requestId === requestId;
  }

  public isAt(url: string): boolean {
    return WebViewAskedLoad.withoutFragment(url) === this.address;
  }

  public passOver(inputs: number): void {
    this.passedInputs ??= inputs;
  }

  public outlasts(url: string, inputs: number): boolean {
    if (this.passedInputs !== inputs || this.isAt(url))
      return false;
    this.ownAddress = WebViewAskedLoad.withoutFragment(url);
    return true;
  }

  public isDropped(navigation: number): boolean {
    return this.navigation === navigation && !Object.isNull(this.passedInputs);
  }

  private static withoutFragment(url: string): string {
    const address = URL.parse(url);
    if (Object.isNull(address))
      return url;
    address.hash = String.empty;
    return address.href;
  }
}
