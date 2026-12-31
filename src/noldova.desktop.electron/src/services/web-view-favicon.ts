/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { isIP } from "node:net";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import { Resources } from "../resources.js";
import { FaviconFetch } from "./favicon-fetch.js";
import { WebViewLogins } from "./web-view-logins.js";
import type { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewFavicon {
  private readonly session: IWebViewSession;
  private readonly check: WebViewOriginCheck;
  private readonly logins: WebViewLogins;
  private readonly readAllowed: () => readonly string[];
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly report: (image: string | null) => void;
  private fetch: FaviconFetch | null = null;
  private image: string | null = null;
  private needsReport: boolean = false;
  private defaultIcon: string | null = null;
  private needsLinks: boolean = false;
  private read: AbortController = new AbortController();

  public constructor(session: IWebViewSession, check: WebViewOriginCheck, readAllowed: () => readonly string[],
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, report: (image: string | null) => void) {
    this.session = session;
    this.check = check;
    this.logins = new WebViewLogins(check.takesLogins);
    this.readAllowed = readAllowed;
    this.waitAsync = waitAsync;
    this.report = report;
  }

  public allowsRequest(url: string, address?: string): boolean {
    if (this.fetch?.url !== url)
      return false;
    const allowed = this.readAllowed();
    return !this.check.isOwnEndpoint(url) && this.check.allowsRequest(url, allowed) && (Object.isUndefined(address) || this.check.allowsConnection(url, allowed, address));
  }

  public noteNavigation(): void {
    this.needsReport = true;
    this.needsLinks = true;
    this.drop();
  }

  public noteFailedNavigation(): void {
    this.needsLinks = false;
    this.drop();
    this.needsReport = true;
    this.show(null);
  }

  public async noteStopAsync(guest: IWebViewContents): Promise<void> {
    if (!this.needsLinks)
      return;
    this.needsLinks = false;
    const signal = this.read.signal;
    const links: unknown = await this.evaluateAsync(guest, Resources.faviconLinksScript);
    if (signal.aborted)
      return;
    if (!Array.isArray(links) || links.length > Resources.faviconCandidateLimit || !links.every(t => Object.isString(t)))
      return this.show(null);
    const fallback = this.defaultIcon;
    if (!links.length && !Object.isNull(fallback) && fallback === WebViewFavicon.defaultIconOf(guest))
      return await this.readCandidatesAsync(guest, [fallback]);
    await this.readCandidatesAsync(guest, links);
  }

  public close(): void {
    this.defaultIcon = null;
    this.cancel();
  }

  public cancel(): void {
    this.needsLinks = false;
    this.drop();
  }

  public async updateAsync(guest: IWebViewContents, reported: readonly string[]): Promise<void> {
    const candidates = reported.map(t => this.logins.hide(t));
    this.needsLinks = false;
    const fallback = WebViewFavicon.defaultIconOf(guest);
    this.defaultIcon = candidates[0] === fallback ? fallback : null;
    await this.readCandidatesAsync(guest, candidates);
  }

  private async readCandidatesAsync(guest: IWebViewContents, candidates: readonly string[]): Promise<void> {
    const signal = this.drop();
    for (const url of candidates.slice(0, Resources.faviconCandidateLimit)) {
      const image = await this.readAsync(guest, url, signal);
      if (signal.aborted)
        return;
      if (!Object.isNull(image))
        return this.show(image);
    }
    this.show(null);
  }

  private static defaultIconOf(guest: IWebViewContents): string | null {
    const page = URL.parse(guest.getURL());
    return Object.isNull(page) || !Resources.webViewSchemes.includes(page.protocol) ? null : page.origin + Resources.faviconDefaultPath;
  }

  private static toImage(value: unknown): string | null {
    if (!Object.isString(value) || value.length > Resources.faviconBase64Limit || !Resources.faviconBase64Pattern.test(value))
      return null;
    return WebViewFavicon.isIcon(Buffer.from(value, Resources.base64Encoding)) ? `${Resources.faviconPngPrefix}${value}` : null;
  }

  private static isIcon(png: Buffer): boolean {
    if (png.length < Resources.faviconHeaderEnd || png.length > Resources.faviconPngLimit || !Resources.faviconPngSignature.every((t, index) => png[index] === t)
      || png.toString(Resources.latin1Encoding, Resources.faviconHeaderStart, Resources.faviconWidthOffset) !== Resources.faviconHeaderType)
      return false;
    return [png.readUInt32BE(Resources.faviconWidthOffset), png.readUInt32BE(Resources.faviconHeightOffset)].every(t => t >= 1 && t <= Resources.faviconSide);
  }

  private async readAsync(guest: IWebViewContents, url: string, signal: AbortSignal): Promise<string | null> {
    const parsed = URL.parse(url);
    if (Object.isNull(parsed) || !Resources.webViewSchemes.includes(parsed.protocol))
      return null;
    const sameOrigin = parsed.origin === URL.parse(guest.getURL())?.origin;
    const allowed = sameOrigin ? this.readAllowed() : [];
    if (!this.check.allowsRequest(url, allowed))
      return null;
    const deadline = new AbortController();
    const late = new AbortController();
    const stop = AbortSignal.any([signal, late.signal]);
    const cancelled = Promise.withResolvers<null>();
    const cancel = (): void => cancelled.resolve(null);
    stop.addEventListener(Resources.abortEvent, cancel, { once: true });
    void this.waitAsync(Resources.faviconFetchTimeout, deadline.signal).then(() => late.abort(), () => undefined);
    const fetch = new FaviconFetch(url);
    let bytes: Uint8Array | null;
    try {
      const host = parsed.hostname.replace(Resources.webViewBracketsPattern, String.empty);
      const pending = this.fetchAsync(fetch, host, sameOrigin, allowed, stop).catch(() => null);
      bytes = await Promise.race([pending, cancelled.promise]);
    }
    finally {
      deadline.abort();
      stop.removeEventListener(Resources.abortEvent, cancel);
      if (this.fetch === fetch)
        this.fetch = null;
    }
    return Object.isNull(bytes) || stop.aborted ? null : this.decodeAsync(guest, bytes);
  }

  private async fetchAsync(fetch: FaviconFetch, host: string, sameOrigin: boolean, allowed: readonly string[], signal: AbortSignal): Promise<Uint8Array | null> {
    if (this.check.isOwnEndpoint(fetch.url) && !await this.check.isPastEndpointsAsync(fetch.url))
      return null;
    const addresses = isIP(host) !== 0 ? [host] : await this.session.resolveHostAsync(host);
    const address = addresses[0];
    if (signal.aborted || Object.isUndefined(address) || !addresses.every(t => this.check.allowsConnection(fetch.url, allowed, t)))
      return null;
    if (!sameOrigin) {
      if (Object.isUndefined(this.session.readPinnedIconAsync) || await this.session.resolveProxyAsync(fetch.url) !== Resources.directProxy || signal.aborted
        || this.check.isOwnEndpoint(fetch.url))
        return null;
      const bytes = await this.session.readPinnedIconAsync(fetch.url, address, signal);
      return this.check.isOwnEndpoint(fetch.url) ? null : bytes;
    }
    this.fetch = fetch;
    return await this.session.readIconAsync(fetch.url, Resources.faviconByteLimit, signal);
  }

  private async decodeAsync(guest: IWebViewContents, bytes: Uint8Array): Promise<string | null> {
    const script = Resources.formatFaviconDecodeScript(Buffer.from(bytes).toString(Resources.base64Encoding));
    return WebViewFavicon.toImage(await this.evaluateAsync(guest, script));
  }

  private async evaluateAsync(guest: IWebViewContents, script: string): Promise<unknown> {
    const timeout = new AbortController();
    const decoded = guest.executeJavaScriptInIsolatedWorld(Resources.faviconDecodeWorld, [{ code: script }]).catch(() => null);
    const expired = this.waitAsync(Resources.faviconDecodeTimeout, timeout.signal).then(() => null, () => null);
    const value = await Promise.race([decoded, expired]);
    timeout.abort();
    return value;
  }

  private drop(): AbortSignal {
    this.fetch = null;
    this.read.abort();
    this.read = new AbortController();
    return this.read.signal;
  }

  private show(image: string | null): void {
    if (!this.needsReport && image === this.image)
      return;
    this.needsReport = false;
    this.image = image;
    this.report(image);
  }
}
