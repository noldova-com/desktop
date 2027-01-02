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
import type { WebViewLocalGrant } from "./web-view-local-grant.js";
import { WebViewLocalLoad } from "./web-view-local-load.js";

export class WebViewNetworkReturn {
  public readonly grant: WebViewLocalGrant;
  private request: number | null;
  private provider: URL | null = null;
  private submission: URL | null = null;
  private shown: boolean = false;
  private firstProvider: string | null = null;
  private sender: string | null = null;
  private form: string | null = null;
  private postsBack: boolean = false;

  public constructor(grant: WebViewLocalGrant, request: number | null = null) {
    this.grant = grant;
    this.request = request;
  }

  public get hasProvider(): boolean {
    return !Object.isNull(this.provider);
  }

  public get isShown(): boolean {
    return this.shown;
  }

  public owns(request: IWebViewRequest): boolean {
    return this.request === request.id && !this.hasProvider;
  }

  public leave(target: URL): void {
    this.firstProvider ??= target.origin;
  }

  public noteForm(url: string | null): void {
    this.form = this.shown && this.provider?.origin === this.firstProvider ? url : null;
  }

  public noteProvider(request: IWebViewRequest): void {
    if (this.owns(request))
      this.provider = WebViewLocalLoad.withoutFragment(request.url);
  }

  public show(url: string): boolean {
    if (this.shown || Object.isNull(this.provider) || !URL.canParse(url) || this.provider.href !== WebViewLocalLoad.withoutFragment(url).href)
      return false;
    this.shown = true;
    return true;
  }

  public begin(url: string, origin: string, isPressed: boolean, leavesSite: boolean): boolean {
    const target = URL.parse(url);
    if (target?.protocol !== Resources.secureScheme)
      return false;
    const returns = target.origin === this.grant.origin;
    if (leavesSite) {
      if (origin !== this.grant.origin || returns)
        return false;
      this.leave(target);
    }
    else {
      if (!this.shown || this.provider?.origin !== origin)
        return false;
      if (returns ? this.form !== url || origin !== this.firstProvider : !isPressed)
        return false;
    }
    this.shown = false;
    this.form = null;
    this.postsBack = returns;
    this.sender = origin;
    this.submission = WebViewLocalLoad.withoutFragment(url);
    return true;
  }

  public get isReturningForm(): boolean {
    return this.postsBack;
  }

  public submit(request: IWebViewRequest): boolean {
    if (Object.isNull(this.submission) || request.initiatorOrigin !== this.sender
      || (request.method !== Resources.postMethod && (this.postsBack || request.method !== Resources.getMethod))
      || this.submission.href !== WebViewLocalLoad.withoutFragment(request.url).href)
      return false;
    this.request = request.id;
    this.provider = null;
    this.submission = null;
    return true;
  }
}
