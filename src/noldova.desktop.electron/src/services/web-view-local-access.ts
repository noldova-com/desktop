/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IFrameNavigation } from "../interfaces/i-frame-navigation.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { WebViewLocalLoad } from "../models/web-view-local-load.js";
import type { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";
import type { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewLocalAccess {
  private readonly check: WebViewOriginCheck;
  private readonly frames: Map<number, string> = new Map();
  private readonly requests: Map<number, string> = new Map();
  private load: WebViewLocalLoad | null = null;
  private page: string | null = null;

  public readonly isOffered: boolean;

  public constructor(check: WebViewOriginCheck, isOffered: boolean) {
    this.check = check;
    this.isOffered = isOffered;
  }

  public get pageOrigins(): readonly string[] {
    return WebViewLocalAccess.listed(this.page);
  }

  public static listed(origin: string | null): readonly string[] {
    return Object.isNull(origin) ? [] : [origin];
  }

  public offers(url: string, policy: WebViewNavigationPolicy): string | null {
    return this.isOffered && policy.opensLocal && !Object.isNull(policy.permission) ? this.check.findLocalOrigin(url) : null;
  }

  public shows(url: string | undefined): boolean {
    return !Object.isUndefined(url) && !Object.isNull(this.page) && this.check.findLocalOrigin(url) === this.page;
  }

  public expect(url: string | null, policy: WebViewNavigationPolicy): void {
    const origin = Object.isNull(url) ? null : this.offers(url, policy);
    this.load = Object.isNull(url) || Object.isNull(origin) ? null : new WebViewLocalLoad(url, origin, true);
  }

  public findNavigation(navigation: IFrameNavigation): string | null {
    const origin = this.check.findLocalOrigin(navigation.url);
    return !Object.isNull(origin) && origin === this.page && WebViewFrameValues.readOne(() => navigation.initiator?.origin) === origin ? origin : null;
  }

  public startNavigation(navigation: IFrameNavigation, origin: string | null): void {
    const frame = navigation.frame?.frameTreeNodeId;
    if (navigation.isMainFrame)
      this.load = Object.isNull(origin) ? null : new WebViewLocalLoad(navigation.url, origin, false);
    else if (!Object.isUndefined(frame) && Object.isNull(origin))
      this.frames.delete(frame);
    else if (!Object.isUndefined(frame))
      this.frames.set(frame, navigation.url);
  }

  public judge(request: IWebViewRequest, isRedirect: boolean): string | null {
    const origin = this.judgeOrigin(request, isRedirect, this.check.findLocalOrigin(request.url));
    if (Object.isNull(origin))
      this.requests.delete(request.id);
    else
      this.requests.set(request.id, origin);
    return origin;
  }

  public find(request: IWebViewRequest): string | null {
    return this.requests.get(request.id) ?? null;
  }

  public endRequest(request: number): void {
    this.requests.delete(request);
  }

  public endLoad(): void {
    this.load = null;
  }

  public noteShown(url: string): void {
    this.frames.clear();
    if (this.load?.isAt(url)) {
      this.page = this.load.origin;
      this.load = null;
    }
    else if (this.check.findLocalOrigin(url) !== this.page)
      this.page = null;
  }

  public clear(): void {
    this.load = null;
    this.page = null;
    this.frames.clear();
    this.requests.clear();
  }

  private judgeOrigin(request: IWebViewRequest, isRedirect: boolean, origin: string | null): string | null {
    if (request.resourceType === Resources.mainFrameResource)
      return this.judgePage(request, isRedirect, origin);
    if (Object.isNull(origin))
      return null;
    if (isRedirect)
      return this.requests.get(request.id) === origin ? origin : null;
    if (request.resourceType === Resources.subFrameResource)
      return this.takesFrame(request) ? origin : null;
    return request.initiatorOrigin === origin && (this.page === origin || this.load?.origin === origin) ? origin : null;
  }

  private judgePage(request: IWebViewRequest, isRedirect: boolean, origin: string | null): string | null {
    if (!isRedirect)
      return this.load?.takes(request) ? origin : null;
    if (!this.load?.owns(request))
      return null;
    this.load = this.load.redirect(request, origin);
    return this.load?.origin ?? null;
  }

  private takesFrame(request: IWebViewRequest): boolean {
    const frame = request.frame?.frameTreeNodeId;
    if (Object.isUndefined(frame))
      return false;
    const url = this.frames.get(frame);
    this.frames.delete(frame);
    return url === request.url;
  }
}
