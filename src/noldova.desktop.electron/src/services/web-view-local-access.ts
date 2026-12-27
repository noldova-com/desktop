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
import { WebViewLocalGrant } from "../models/web-view-local-grant.js";
import { WebViewLocalLoad } from "../models/web-view-local-load.js";
import type { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";
import { WebViewLocalNames } from "./web-view-local-names.js";
import type { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewLocalAccess {
  private readonly check: WebViewOriginCheck;
  private readonly frames: Map<number, string> = new Map();
  private readonly found: Map<string, WebViewLocalGrant> = new Map();
  private readonly proxied: Set<string> = new Set();
  private readonly requests: Map<number, WebViewLocalGrant> = new Map();
  private load: WebViewLocalLoad | null = null;
  private page: WebViewLocalGrant | null = null;
  private held: string | null = null;
  private newest: number | null = null;

  public readonly isOffered: boolean;

  public constructor(check: WebViewOriginCheck, isOffered: boolean) {
    this.check = check;
    this.isOffered = isOffered;
  }

  public get pageOrigins(): readonly string[] {
    return Object.isNull(this.page) || this.page.isNamed ? [] : [this.page.origin];
  }

  public get opensName(): boolean {
    return this.load?.grant.isNamed === true;
  }

  public static listed(origin: string | null): readonly string[] {
    return Object.isNull(origin) ? [] : [origin];
  }

  public offers(url: string, policy: WebViewNavigationPolicy): string | null {
    return policy.opensLocal ? this.findOffered(url, policy, policy.opensNames) : null;
  }

  public offersPage(url: string, policy: WebViewNavigationPolicy): string | null {
    return this.findOffered(url, policy, false);
  }

  public shows(url: string | undefined): boolean {
    return !Object.isUndefined(url) && !Object.isNull(this.page) && this.check.findLocalOrigin(url) === this.page.origin;
  }

  public expect(url: string | null, policy: WebViewNavigationPolicy): void {
    const origin = Object.isNull(url) ? null : this.offers(url, policy);
    const grant = Object.isNull(url) || Object.isNull(origin) ? null : this.findOpening(url, origin);
    this.load = Object.isNull(url) || Object.isNull(grant) ? null : new WebViewLocalLoad(url, grant, true);
    this.held = Object.isNull(url) || !Object.isNull(grant) || Object.isNull(this.check.findLocalOrigin(url)) ? null : WebViewLocalLoad.withoutFragment(url).href;
    this.newest = null;
  }

  public noteProxy(origin: string, isProxied: boolean): void {
    if (isProxied)
      this.proxied.add(origin);
    else
      this.proxied.delete(origin);
  }

  public isProxied(url: string): boolean {
    return this.proxied.has(this.check.findLocalOrigin(url) ?? String.empty);
  }

  public noteFound(origin: string, addresses: readonly string[]): void {
    this.found.set(origin, new WebViewLocalGrant(origin, new Set(addresses)));
  }

  public findNavigation(navigation: IFrameNavigation, policy: WebViewNavigationPolicy): string | null {
    const origin = this.check.findLocalOrigin(navigation.url);
    if (!Object.isNull(origin) && origin === this.page?.origin && WebViewFrameValues.readOne(() => navigation.initiator?.origin) === origin)
      return origin;
    return navigation.isMainFrame ? this.offersPage(navigation.url, policy) : null;
  }

  public startNavigation(navigation: IFrameNavigation, origin: string | null): void {
    const frame = navigation.frame?.frameTreeNodeId;
    if (navigation.isMainFrame) {
      this.load = Object.isNull(origin) ? null : this.leadTo(navigation.url, origin);
      this.held = null;
      this.newest = null;
    }
    else if (!Object.isUndefined(frame) && Object.isNull(origin))
      this.frames.delete(frame);
    else if (!Object.isUndefined(frame))
      this.frames.set(frame, navigation.url);
  }

  public judge(request: IWebViewRequest, isRedirect: boolean, policy: WebViewNavigationPolicy): string | null {
    const grant = this.judgeGrant(request, isRedirect, this.check.findLocalOrigin(request.url), policy);
    if (Object.isNull(grant))
      this.requests.delete(request.id);
    else
      this.requests.set(request.id, grant);
    return grant?.origin ?? null;
  }

  public find(request: IWebViewRequest): string | null {
    return this.requests.get(request.id)?.origin ?? null;
  }

  public isNamed(request: IWebViewRequest): boolean {
    return this.requests.get(request.id)?.isNamed === true;
  }

  public reaches(request: IWebViewRequest, addresses: readonly string[]): boolean {
    const allowed = this.requests.get(request.id)?.addresses;
    return !Object.isNullOrUndefined(allowed) && addresses.length > 0 && addresses.every(t => allowed.has(t));
  }

  public holds(request: IWebViewRequest): boolean {
    const grant = this.requests.get(request.id);
    return !Object.isUndefined(grant) && (grant === this.page || grant === this.load?.grant);
  }

  public noteAnswer(request: number): void {
    this.load?.noteAnswer(request);
  }

  public endRequest(request: number): void {
    this.requests.delete(request);
  }

  public endLoad(): void {
    this.load = null;
    this.held = null;
  }

  public noteShown(url: string): void {
    this.frames.clear();
    this.held = null;
    if (this.load?.isAt(url)) {
      this.page = this.load.grant;
      this.load = null;
    }
    else if (this.check.findLocalOrigin(url) !== this.page?.origin)
      this.page = null;
  }

  public clear(): void {
    this.load = null;
    this.held = null;
    this.newest = null;
    this.page = null;
    this.frames.clear();
    this.requests.clear();
  }

  private findOpening(url: string, origin: string): WebViewLocalGrant | null {
    return WebViewLocalNames.covers(new URL(url)) ? this.found.get(origin) ?? null : new WebViewLocalGrant(origin, null);
  }

  private findOffered(url: string, policy: WebViewNavigationPolicy, opensNames: boolean): string | null {
    const origin = this.isOffered && !Object.isNull(policy.permission) ? this.check.findLocalOrigin(url) : null;
    return !Object.isNull(origin) && (opensNames || !WebViewLocalNames.covers(new URL(url))) ? origin : null;
  }

  private leadTo(url: string, origin: string): WebViewLocalLoad {
    return new WebViewLocalLoad(url, this.page?.origin === origin ? this.page : new WebViewLocalGrant(origin, null), false);
  }

  private judgeGrant(request: IWebViewRequest, isRedirect: boolean, origin: string | null, policy: WebViewNavigationPolicy): WebViewLocalGrant | null {
    if (request.resourceType === Resources.mainFrameResource)
      return this.isPassedOver(request, isRedirect) ? null : this.judgePage(request, isRedirect, origin) ?? this.leadPage(request, policy);
    if (Object.isNull(origin))
      return null;
    if (isRedirect) {
      const asked = this.requests.get(request.id);
      return asked?.origin === origin ? asked : null;
    }
    const grant = this.findGrant(origin);
    if (request.resourceType === Resources.subFrameResource)
      return this.takesFrame(request) ? grant : null;
    return request.initiatorOrigin === origin ? grant : null;
  }

  private isPassedOver(request: IWebViewRequest, isRedirect: boolean): boolean {
    if (isRedirect)
      return request.id !== this.newest;
    this.newest = request.id;
    return !Object.isNull(this.held) && WebViewLocalLoad.withoutFragment(request.url).href === this.held;
  }

  private findGrant(origin: string): WebViewLocalGrant | null {
    const next = this.load?.grant.origin === origin ? this.load : null;
    if (this.page?.origin === origin && next?.isAnswered !== true)
      return this.page;
    return next?.grant ?? null;
  }

  private judgePage(request: IWebViewRequest, isRedirect: boolean, origin: string | null): WebViewLocalGrant | null {
    if (!isRedirect)
      return this.load?.takes(request) ? this.load.grant : null;
    if (!this.load?.owns(request))
      return null;
    this.load = this.load.redirect(request, origin);
    return this.load?.grant ?? null;
  }

  private leadPage(request: IWebViewRequest, policy: WebViewNavigationPolicy): WebViewLocalGrant | null {
    const origin = this.load?.grant.isNamed === true ? null : this.offersPage(request.url, policy);
    if (Object.isNull(origin))
      return null;
    this.load = this.leadTo(request.url, origin);
    this.load.takes(request);
    return this.load.grant;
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
