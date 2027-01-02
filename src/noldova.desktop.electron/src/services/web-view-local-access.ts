/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";

import "@noldova/context.core";

import { WebAddressKind } from "../enums/web-address-kind.js";

import type { IFrameNavigation } from "../interfaces/i-frame-navigation.js";
import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { WebViewLocalGrant } from "../models/web-view-local-grant.js";
import { WebViewNetworkDependency } from "../models/web-view-network-dependency.js";
import { WebViewLocalLoad } from "../models/web-view-local-load.js";
import type { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";
import { WebViewNetworkReturn } from "../models/web-view-network-return.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";
import { WebViewLocalNames } from "./web-view-local-names.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewLocalAccess {
  private readonly check: WebViewOriginCheck;
  private readonly dependencies: Set<string> = new Set();
  private readonly frames: Map<number, string> = new Map();
  private readonly found: Map<string, WebViewLocalGrant> = new Map();
  private readonly requests: Map<number, WebViewLocalGrant> = new Map();
  private load: WebViewLocalLoad | null = null;
  private page: WebViewLocalGrant | null = null;
  private held: string | null = null;
  private newest: number | null = null;
  private readonly now: () => number;
  private forward: WebViewLocalLoad | null = null;
  private returnFromSignIn: WebViewNetworkReturn | null = null;
  private returnUntil: number = 0;

  public readonly isOffered: boolean;

  public constructor(check: WebViewOriginCheck, isOffered: boolean, now: () => number = Date.now) {
    this.now = now;
    this.check = check;
    this.isOffered = isOffered;
  }

  public get pageOrigins(): readonly string[] {
    return Object.isNull(this.page) || this.page.isNamed ? [] : [this.page.origin];
  }

  public get networkOrigin(): string | null {
    return this.page?.isNetwork ? this.page.origin : null;
  }

  public requiresReopen(policy: WebViewNavigationPolicy): boolean {
    for (const grant of [this.page, this.load?.grant])
      if (grant?.isNetwork && (Object.isNull(grant.approval) || policy.networkSites.get(grant.origin) !== grant.approval))
        return true;
    return false;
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

  public expect(url: string | null, policy: WebViewNavigationPolicy, network: WebViewLocalGrant | null = null): void {
    const origin = Object.isNull(url) ? null : this.offers(url, policy);
    this.leaveSignIn();
    this.returnUntil = 0;
    const grant = network ?? (Object.isNull(url) || Object.isNull(origin) ? null : this.findOpening(url, origin));
    this.load = Object.isNull(url) || Object.isNull(grant) ? null : new WebViewLocalLoad(url, grant, true);
    this.held = Object.isNull(url) || !Object.isNull(grant) || Object.isNull(this.check.findLocalOrigin(url)) ? null : WebViewLocalLoad.withoutFragment(url).href;
    this.newest = null;
  }

  public noteFound(origin: string, addresses: readonly string[]): void {
    this.found.set(origin, new WebViewLocalGrant(origin, new Set(addresses)));
  }

  public findNavigation(navigation: IFrameNavigation, policy: WebViewNavigationPolicy): string | null {
    const origin = this.check.findLocalOrigin(navigation.url);
    const page = this.page;
    if (!navigation.isMainFrame && page?.isNetwork && WebViewLocalAccess.belongsTo(navigation.initiator, page.origin)) {
      const target = URL.parse(navigation.url);
      if (!Object.isNull(target) && this.check.allowsNetworkName(target) && (target.origin === page.origin || policy.networkSites.has(target.origin)))
        return target.origin;
    }
    if (!Object.isNull(origin) && origin === this.page?.origin && WebViewFrameValues.readOne(() => navigation.initiator?.origin) === origin)
      return origin;
    return navigation.isMainFrame ? this.offersPage(navigation.url, policy) : null;
  }

  public startNavigation(navigation: IFrameNavigation, origin: string | null, isPressed: boolean = false): void {
    const frame = navigation.frame?.frameTreeNodeId;
    if (navigation.isMainFrame) {
      if (!isPressed || !this.returnFromSignIn?.begin(navigation.url, WebViewFrameValues.readOne(() => navigation.initiator?.origin) ?? String.empty))
        this.leaveSignIn();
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

  public reliesOn(sites: ReadonlySet<string>): boolean {
    return [...this.dependencies].some(t => sites.has(t)) || [this.page, this.load?.grant].some(t => t?.isNetwork && !Object.isNull(t.approval) && sites.has(t.origin));
  }

  public networkGrant(request: IWebViewRequest): WebViewLocalGrant | null {
    const grant = this.requests.get(request.id);
    return grant?.isNetwork ? grant : null;
  }

  public isCurrent(request: IWebViewRequest, grant: WebViewLocalGrant): boolean {
    const owner = grant instanceof WebViewNetworkDependency ? grant.page : grant;
    return this.requests.get(request.id) === grant && (request.resourceType === Resources.mainFrameResource ? this.load?.grant : this.page) === owner;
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

  public noteForward(request: IWebViewRequest): void {
    const load = this.load;
    if (!load?.grant.isNetwork || !load.owns(request) || !load.isAt(request.url))
      return;
    this.forward = load;
    if (this.returnUntil === 0 && Object.isNull(load.grant.approval)) {
      this.returnFromSignIn = new WebViewNetworkReturn(load.grant, request.id);
      this.returnUntil = this.now() + Resources.networkReturnMilliseconds;
    }
  }

  public noteProvider(request: IWebViewRequest): void {
    if (!Object.isNull(this.returnFromSignIn) && request.statusCode === 200 && !request.fromCache && URL.parse(request.url)?.protocol === Resources.secureScheme
      && !Object.isUndefined(request.ip) && isIP(request.ip) !== 0 && WebViewOriginCheck.classify(request.ip) === WebAddressKind.Public)
      this.returnFromSignIn.noteProvider(request);
  }

  public leaveSignIn(): void {
    this.forward = null;
    this.returnFromSignIn = null;
  }

  public endRequest(request: number, isAborted: boolean = false): void {
    if (this.newest === request && (isAborted || !this.returnFromSignIn?.hasProvider))
      this.leaveSignIn();
    this.requests.delete(request);
  }

  public endLoad(): void {
    if (!this.returnFromSignIn?.isShown)
      this.leaveSignIn();
    this.load = null;
    this.held = null;
  }

  public noteShown(url: string): void {
    this.dependencies.clear();
    if (!this.returnFromSignIn?.show(url))
      this.leaveSignIn();
    this.frames.clear();
    this.held = null;
    if (this.load?.isAt(url)) {
      this.page = this.load.grant.isNetwork && !this.load.isAnswered ? null : this.load.grant;
      this.load = null;
    }
    else if (this.check.findLocalOrigin(url) !== this.page?.origin)
      this.page = null;
  }

  public clear(): void {
    this.dependencies.clear();
    this.leaveSignIn();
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
    const origin = this.isOffered && !this.check.isUnlimited && !Object.isNull(policy.permission) ? this.check.findLocalOrigin(url) : null;
    return !Object.isNull(origin) && (opensNames || !WebViewLocalNames.covers(new URL(url))) ? origin : null;
  }

  private leadTo(url: string, origin: string): WebViewLocalLoad {
    return new WebViewLocalLoad(url, this.page?.origin === origin ? this.page : new WebViewLocalGrant(origin, null), false);
  }

  private judgeGrant(request: IWebViewRequest, isRedirect: boolean, origin: string | null, policy: WebViewNavigationPolicy): WebViewLocalGrant | null {
    if (request.resourceType === Resources.mainFrameResource)
      return this.isPassedOver(request, isRedirect) ? null : this.judgePage(request, isRedirect, origin) ?? this.leadPage(request, policy);
    if (Object.isNull(origin))
      return this.findNetworkGrant(request, isRedirect, policy);
    if (isRedirect) {
      const asked = this.requests.get(request.id);
      return asked?.origin === origin ? asked : null;
    }
    const grant = this.findGrant(origin);
    if (request.resourceType === Resources.subFrameResource)
      return this.takesFrame(request) ? grant : null;
    return request.initiatorOrigin === origin ? grant : null;
  }

  private findNetworkGrant(request: IWebViewRequest, isRedirect: boolean, policy: WebViewNavigationPolicy): WebViewLocalGrant | null {
    const page = this.page;
    const previous = this.requests.get(request.id);
    if (!page?.isNetwork || request.initiatorOrigin !== page.origin || (isRedirect && previous !== page
      && (!(previous instanceof WebViewNetworkDependency) || previous.page !== page || previous.approval !== policy.networkSites.get(previous.origin))))
      return null;
    const target = URL.parse(request.url);
    if (Object.isNull(target))
      return null;
    const scheme = Resources.webViewSocketSchemes.get(target.protocol);
    if (!Object.isUndefined(scheme)) {
      if (Resources.plainProtocols.includes(target.protocol) || !WebViewFrameValues.readOne(() => Object.isNull(request.frame?.parent)))
        return null;
      target.protocol = scheme;
    }
    if (!this.check.allowsNetworkName(target))
      return null;
    const isFrame = request.resourceType === Resources.subFrameResource;
    if (isFrame && !isRedirect && !this.takesFrame(request))
      return null;
    const source = isFrame ? WebViewFrameValues.readOne(() => request.frame?.parent) : request.frame;
    if (!WebViewLocalAccess.belongsTo(source, page.origin))
      return null;
    if (target.origin === page.origin)
      return page;
    const approval = policy.networkSites.get(target.origin);
    if (Object.isUndefined(approval) || !Object.isUndefined(scheme))
      return null;
    this.dependencies.add(target.origin);
    return new WebViewNetworkDependency(page, target.origin, approval);
  }

  private static belongsTo(frame: IWebViewFrame | null | undefined, origin: string): boolean {
    return WebViewFrameValues.readOne(() => {
      let current = frame;
      while (current?.origin === origin) {
        const parent: IWebViewFrame | null | undefined = current.parent;
        if (Object.isNull(parent))
          return true;
        current = parent;
      }
      return false;
    }) === true;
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
    if (!isRedirect) {
      if (!this.returnFromSignIn?.submit(request))
        this.leaveSignIn();
      return this.load?.takes(request) ? this.load.grant : null;
    }
    const forward = this.forward;
    this.forward = null;
    if (!Object.isNull(forward) || !Object.isNull(this.returnFromSignIn)) {
      const target = URL.parse(request.url)?.origin;
      const returning = this.returnFromSignIn;
      if (forward?.owns(request) && forward.grant.origin === target)
        return this.followNetwork(request, forward.grant.at(target));
      if (returning?.owns(request) && returning.grant.origin === target) {
        this.returnFromSignIn = null;
        if (request.method === Resources.getMethod && this.now() < this.returnUntil)
          return this.followNetwork(request, returning.grant);
      }
    }
    if (!this.load?.owns(request))
      return null;
    this.load = this.load.redirect(request, origin);
    return this.load?.grant ?? null;
  }

  private followNetwork(request: IWebViewRequest, grant: WebViewLocalGrant): WebViewLocalGrant {
    this.load = new WebViewLocalLoad(request.url, grant, true);
    this.load.takes(request);
    return grant;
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
