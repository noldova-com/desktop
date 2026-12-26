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
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import { WebViewCacheUse } from "../models/web-view-cache-use.js";
import { Resources } from "../resources.js";
import type { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewCacheGuard {
  private readonly session: IWebViewSession;
  private readonly check: WebViewOriginCheck;
  private readonly log: (text: string) => void;
  private readonly running: Map<number, WebViewCacheUse> = new Map();
  private readonly cutOff: Set<string> = new Set();
  private isUncertain: boolean = false;

  public constructor(session: IWebViewSession, check: WebViewOriginCheck, log: (text: string) => void) {
    this.session = session;
    this.check = check;
    this.log = log;
  }

  public async sendAsync(request: IWebViewRequest, answer: IWebViewHeadersAnswer): Promise<IWebViewHeadersAnswer> {
    this.running.delete(request.id);
    const address = WebViewCacheGuard.addressOf(request.url);
    if (answer.cancel || Object.isNull(address))
      return answer;
    const isShared = [...this.running.values()].some(t => t.address === address);
    const use = new WebViewCacheUse(address);
    this.running.set(request.id, use);
    const isElsewhere = await this.isElsewhereAsync(request.url);
    const goesPastCache = isShared || isElsewhere || this.isUncertain || this.cutOff.has(address) || WebViewCacheGuard.asksForPart(request) || WebViewCacheGuard.losesCookies(request, answer);
    use.send(goesPastCache);
    return goesPastCache ? { ...answer, requestHeaders: WebViewCacheGuard.mark(answer.requestHeaders ?? request.requestHeaders ?? {}) } : answer;
  }

  public async judgeAsync(request: IWebViewRequest, isAllowed: boolean): Promise<void> {
    const use = this.running.get(request.id);
    use?.answer();
    const address = WebViewCacheGuard.addressOf(request.url);
    if (!Object.isNull(address) && (!isAllowed || (use?.goesPastCache !== true && await this.cameFromElsewhereAsync(request))))
      await this.clearAsync(address);
    if (isAllowed)
      use?.pass();
  }

  public noteRedirect(requestId: number): void {
    this.running.delete(requestId);
  }

  public async endAsync(requestId: number, error: string | null): Promise<void> {
    const use = this.running.get(requestId);
    this.running.delete(requestId);
    if (Object.isUndefined(use) || Object.isNull(error) || !use.wasSent)
      return;
    if (use.hasPassed) {
      if (!use.goesPastCache)
        this.cutOff.add(use.address);
      return;
    }
    if (use.hasAnswer || !Resources.unreachedRequestErrors.has(error))
      await this.clearAsync(use.address);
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

  private async isElsewhereAsync(url: string): Promise<boolean> {
    const host = new URL(url).hostname.replace(Resources.webViewBracketsPattern, String.empty);
    const [isProxied, addresses] = await Promise.all([this.isProxiedAsync(url), isIP(host) !== 0 ? [host] : this.session.resolveHostAsync(host).catch(() => [])]);
    return isProxied || addresses.some(t => !this.check.allowsConnection(url, [], t));
  }

  private async cameFromElsewhereAsync(request: IWebViewRequest): Promise<boolean> {
    const ip = request.ip ?? String.empty;
    return !String.isNullOrWhitespace(ip) && (!this.check.allowsConnection(request.url, [], ip) || await this.isProxiedAsync(request.url));
  }

  private async isProxiedAsync(url: string): Promise<boolean> {
    return await this.session.resolveProxyAsync(url).catch(() => String.empty) !== Resources.directProxy;
  }

  private async clearAsync(address: string): Promise<void> {
    const origin = new URL(address).origin;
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
