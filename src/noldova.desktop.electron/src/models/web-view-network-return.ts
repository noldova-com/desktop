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
  private request: number;
  private provider: URL | null = null;
  private submission: URL | null = null;
  private shown: boolean = false;
  private submitted: boolean = false;

  public constructor(grant: WebViewLocalGrant, request: number) {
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

  public noteProvider(request: IWebViewRequest): void {
    if (!this.submitted && this.owns(request))
      this.provider = WebViewLocalLoad.withoutFragment(request.url);
  }

  public show(url: string): boolean {
    if (this.shown || Object.isNull(this.provider) || !URL.canParse(url) || this.provider.href !== WebViewLocalLoad.withoutFragment(url).href)
      return false;
    this.shown = true;
    return true;
  }

  public begin(url: string, origin: string): boolean {
    if (!this.shown || this.provider?.origin !== origin || URL.parse(url)?.origin !== origin)
      return false;
    this.shown = false;
    this.submission = WebViewLocalLoad.withoutFragment(url);
    return true;
  }

  public submit(request: IWebViewRequest): boolean {
    if (Object.isNull(this.submission) || request.method !== Resources.postMethod || request.initiatorOrigin !== this.submission.origin
      || this.submission.href !== WebViewLocalLoad.withoutFragment(request.url).href)
      return false;
    this.submitted = true;
    this.request = request.id;
    this.provider = null;
    this.submission = null;
    return true;
  }
}
