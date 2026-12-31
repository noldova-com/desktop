/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { isIP } from "node:net";

import { ProfileNotClearedException } from "../exceptions/profile-not-cleared.exception.js";
import type { IWebViewHeadersAnswer } from "../interfaces/i-web-view-headers-answer.js";
import type { IWebViewRedirect } from "../interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import { WebViewCacheUse } from "../models/web-view-cache-use.js";
import { Resources } from "../resources.js";
import type { WebViewCacheSign } from "./web-view-cache-sign.js";
import type { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewCacheGuard {
  private readonly check: WebViewOriginCheck;
  private readonly needsProof: boolean;
  private readonly log: (text: string) => void;
  private readonly sign: WebViewCacheSign | null;
  private readonly ready: Promise<void>;
  private readonly quiet: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly running: Map<number, WebViewCacheUse> = new Map();
  private readonly cutOff: Set<string> = new Set();
  private readonly clears: Set<Promise<void>> = new Set();
  private isUncertain: boolean = false;
  private isStopping: boolean = false;

  public readonly session: IWebViewSession;

  public constructor(session: IWebViewSession, check: WebViewOriginCheck, log: (text: string) => void, sign: WebViewCacheSign | null) {
    this.session = session;
    this.check = check.limited();
    this.needsProof = check.isUnlimited;
    this.log = log;
    this.sign = sign;
    this.ready = Object.isNull(sign) ? Promise.resolve() : this.startAsync(sign);
  }

  public static isKept(enabledFeatures: string, disabledFeatures: string): boolean {
    return !WebViewCacheGuard.hasFeature(disabledFeatures, Resources.splitCacheFeature) && !WebViewCacheGuard.hasFeature(enabledFeatures, Resources.looseCacheMatchFeature);
  }

  public async sendAsync(request: IWebViewRequest, answer: IWebViewHeadersAnswer, asksAnew: boolean = false): Promise<IWebViewHeadersAnswer> {
    this.forget(request.id);
    const address = WebViewCacheGuard.addressOf(request.url);
    if (answer.cancel || Object.isNull(address))
      return answer;
    if (this.isStopping)
      return { cancel: true };
    const isShared = [...this.running.values()].some(t => t.address === address);
    const use = new WebViewCacheUse(address);
    this.running.set(request.id, use);
    const [isElsewhere] = await Promise.all([this.isElsewhereAsync(request.url), this.ready]);
    if (this.isStopping)
      return { cancel: true };
    const goesPastCache = isShared || isElsewhere || this.isUncertain || this.clears.size > 0 || this.cutOff.has(address) || WebViewCacheGuard.asksForPart(request) || WebViewCacheGuard.losesCookies(request, answer);
    use.send(goesPastCache);
    if (!goesPastCache && !asksAnew)
      return answer;
    const headers = answer.requestHeaders ?? request.requestHeaders ?? {};
    return { ...answer, requestHeaders: goesPastCache ? WebViewCacheGuard.mark(headers) : WebViewCacheGuard.askAnew(headers) };
  }

  public async judgeAsync(request: IWebViewRequest, isAllowed: boolean): Promise<void> {
    const use = this.running.get(request.id);
    use?.answer();
    const address = WebViewCacheGuard.addressOf(request.url);
    if (!Object.isNull(address) && (!isAllowed || (use?.goesPastCache !== true && await this.cameFromElsewhereAsync(request))))
      await this.clearAsync(new URL(address).origin);
    if (isAllowed)
      use?.pass();
  }

  public noteStarted(response: IWebViewRequest | IWebViewRedirect): void {
    const address = WebViewCacheGuard.addressOf(response.url);
    const isUnproven = this.needsProof && response.fromCache !== true && String.isNullOrWhitespace(response.ip ?? String.empty);
    if (isUnproven && !Object.isNull(address) && this.running.get(response.id)?.goesPastCache !== true)
      void this.clearAsync(new URL(address).origin);
  }

  public refusesStored(response: IWebViewRequest | IWebViewRedirect): boolean {
    const ip = response.ip ?? String.empty;
    if (response.fromCache !== true || String.isNullOrWhitespace(ip) || this.check.allowsConnection(response.url, [], ip))
      return false;
    this.log(Resources.formatWebViewStoredAnswerRefused(URL.parse(response.url)?.origin ?? Resources.nullOrigin));
    void this.clearAsync(null);
    return true;
  }

  public noteRedirect(redirect: IWebViewRedirect): void {
    this.noteStarted(redirect);
    this.forget(redirect.id);
  }

  public async endAsync(requestId: number, error: string | null): Promise<void> {
    const use = this.running.get(requestId);
    const ended = this.noteEndAsync(use, error);
    this.forget(requestId);
    await ended;
  }

  public clearAsync(origin: string | null): Promise<void> {
    return this.followAsync(this.clearAnswersAsync(origin));
  }

  public clearDataAsync(): Promise<void> {
    return this.followAsync(this.clearStorageAsync());
  }

  public clearFilesAsync(): Promise<void> {
    return this.followAsync(this.clearCacheAsync());
  }

  public clearSiteAsync(origin: string): Promise<void> {
    return this.followAsync(this.session.clearSiteDataAsync(origin));
  }

  public async stopAsync(): Promise<void> {
    this.isStopping = true;
    this.settle();
    await Promise.all([this.ready, this.quiet.promise]);
    await Promise.all(this.clears);
    for (const origin of new Set([...this.cutOff].map(t => new URL(t).origin)))
      await this.clearAsync(origin);
    if (!Object.isNull(this.sign) && !this.isUncertain)
      await this.sign.writeAsync().catch((error: unknown) => this.log(Resources.formatWebViewCacheSignFailed(String(error))));
  }

  private followAsync(clearing: Promise<void>): Promise<void> {
    const clear = clearing.finally(() => this.clears.delete(clear));
    this.clears.add(clear);
    return clear;
  }

  private clearStorageAsync(): Promise<void> {
    return this.forgetCutOffAsync(() => this.session.clearStorageDataAsync());
  }

  private clearCacheAsync(): Promise<void> {
    return this.forgetCutOffAsync(() => this.session.clearAnswersAsync(null));
  }

  private async forgetCutOffAsync(clearAsync: () => Promise<void>): Promise<void> {
    const cleared = [...this.cutOff];
    await clearAsync();
    for (const file of cleared)
      this.cutOff.delete(file);
  }

  private async startAsync(sign: WebViewCacheSign): Promise<void> {
    try {
      if (!await sign.takeAsync())
        await this.clearAsync(null);
    }
    catch (error) {
      this.isUncertain = true;
      this.log(Resources.formatWebViewCacheSignFailed(String(error)));
    }
  }

  private forget(requestId: number): void {
    this.running.delete(requestId);
    this.settle();
  }

  private settle(): void {
    if (this.isStopping && this.running.size === 0)
      this.quiet.resolve();
  }

  private async noteEndAsync(use: WebViewCacheUse | undefined, error: string | null): Promise<void> {
    if (Object.isUndefined(use) || Object.isNull(error) || !use.wasSent)
      return;
    if (use.hasPassed) {
      if (!use.goesPastCache)
        this.cutOff.add(use.address);
      return;
    }
    if (use.hasAnswer || !Resources.unreachedRequestErrors.has(error))
      await this.clearAsync(new URL(use.address).origin);
  }

  private static hasFeature(features: string, feature: string): boolean {
    return features.split(Resources.featureSeparator).some(t => t.trim().replace(Resources.featureDetailPattern, String.empty) === feature);
  }

  private static addressOf(url: string): string | null {
    const parsed = URL.parse(url);
    if (Object.isNull(parsed) || !Resources.webViewSchemes.includes(parsed.protocol))
      return null;
    parsed.hash = String.empty;
    return parsed.href;
  }

  private static asksForPart(request: IWebViewRequest): boolean {
    return WebViewCacheGuard.names(request.requestHeaders).includes(Resources.rangeHeader);
  }

  private static losesCookies(request: IWebViewRequest, answer: IWebViewHeadersAnswer): boolean {
    return !Object.isUndefined(answer.requestHeaders) && WebViewCacheGuard.names(request.requestHeaders).includes(Resources.cookieHeader)
      && !WebViewCacheGuard.names(answer.requestHeaders).includes(Resources.cookieHeader);
  }

  private static names(headers: Readonly<Record<string, string>> | undefined): readonly string[] {
    return Object.keys(headers ?? {}).map(t => t.toLowerCase());
  }

  private static mark(headers: Readonly<Record<string, string>>): Record<string, string> {
    return WebViewCacheGuard.names(headers).includes(Resources.unmodifiedSinceHeader) ? { ...headers }
      : { ...headers, [Resources.unmodifiedSinceHeader]: new Date(Date.now() + Resources.cacheMarkAhead).toUTCString() };
  }

  private static askAnew(headers: Readonly<Record<string, string>>): Record<string, string> {
    const others = Object.entries(headers).filter(([t]) => t.toLowerCase() !== Resources.cacheControlHeader.toLowerCase());
    return { ...Object.fromEntries(others), [Resources.cacheControlHeader]: Resources.noCache };
  }

  private async isElsewhereAsync(url: string): Promise<boolean> {
    const host = new URL(url).hostname.replace(Resources.webViewBracketsPattern, String.empty);
    const [isProxied, addresses] = await Promise.all([this.isProxiedAsync(url), isIP(host) !== 0 ? [host] : this.session.resolveHostAsync(host).catch(() => [])]);
    return isProxied || (this.needsProof && addresses.length === 0) || addresses.some(t => !this.check.allowsConnection(url, [], t));
  }

  private async cameFromElsewhereAsync(request: IWebViewRequest): Promise<boolean> {
    const ip = request.ip ?? String.empty;
    return !String.isNullOrWhitespace(ip) && (!this.check.allowsConnection(request.url, [], ip) || await this.isProxiedAsync(request.url));
  }

  private async isProxiedAsync(url: string): Promise<boolean> {
    return await this.session.resolveProxyAsync(url).catch(() => String.empty) !== Resources.directProxy;
  }

  private async clearAnswersAsync(origin: string | null): Promise<void> {
    const cleared = [...this.cutOff].filter(t => new URL(t).origin === origin);
    try {
      await this.session.clearAnswersAsync(origin);
      for (const file of cleared)
        this.cutOff.delete(file);
    }
    catch (error) {
      if (!(error instanceof ProfileNotClearedException))
        throw error;
      this.isUncertain = true;
      this.log(Resources.formatWebViewCacheNotCleared(origin));
    }
  }
}
