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
import type { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewFavicon {
  private readonly session: IWebViewSession;
  private readonly check: WebViewOriginCheck;
  private readonly readAllowed: () => readonly string[];
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly report: (image: string | null) => void;
  private fetch: { readonly url: string; readonly sameOrigin: boolean } | null = null;
  private image: string | null = null;
  private isNamed: boolean = false;
  private read: AbortController = new AbortController();

  public constructor(session: IWebViewSession, check: WebViewOriginCheck, readAllowed: () => readonly string[],
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, report: (image: string | null) => void) {
    this.session = session;
    this.check = check;
    this.readAllowed = readAllowed;
    this.waitAsync = waitAsync;
    this.report = report;
  }

  public allowsRequest(url: string, address?: string): boolean {
    if (this.fetch?.url !== url)
      return false;
    const allowed = this.fetch.sameOrigin ? this.readAllowed() : [];
    return this.check.allowsRequest(url, allowed) && (Object.isUndefined(address) || this.check.allowsConnection(url, allowed, address));
  }

  public noteNavigation(): void {
    this.isNamed = false;
    this.drop();
  }

  public noteStop(): void {
    if (this.isNamed)
      return;
    this.drop();
    this.show(null);
  }

  public close(): void {
    this.drop();
  }

  public async updateAsync(guest: IWebViewContents, candidates: readonly string[]): Promise<void> {
    this.isNamed = true;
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
    // The page can use its own explicitly allowed local server. A separate icon
    // origin gets no local exceptions, even when the view may navigate there.
    const sameOrigin = parsed.origin === URL.parse(guest.getURL())?.origin;
    const allowed = sameOrigin ? this.readAllowed() : [];
    if (!this.check.allowsRequest(url, allowed))
      return null;
    const host = parsed.hostname.replace(Resources.webViewBracketsPattern, String.empty);
    const addresses = isIP(host) !== 0 ? [host] : await this.session.resolveHostAsync(host).catch(() => []);
    if (signal.aborted || addresses.length === 0 || !addresses.every(t => this.check.allowsConnection(url, allowed, t)))
      return null;
    const bytes = await this.fetchAsync(url, sameOrigin, signal);
    return Object.isNull(bytes) || signal.aborted ? null : this.decodeAsync(guest, bytes);
  }

  private async fetchAsync(url: string, sameOrigin: boolean, signal: AbortSignal): Promise<Uint8Array | null> {
    const late = new AbortController();
    const deadline = new AbortController();
    void this.waitAsync(Resources.faviconFetchTimeout, deadline.signal).then(() => late.abort(), () => undefined);
    const fetch = { url, sameOrigin };
    this.fetch = fetch;
    try {
      return await this.session.readIconAsync(url, Resources.faviconByteLimit, AbortSignal.any([signal, late.signal])).catch(() => null);
    }
    finally {
      deadline.abort();
      if (this.fetch === fetch)
        this.fetch = null;
    }
  }

  private async decodeAsync(guest: IWebViewContents, bytes: Uint8Array): Promise<string | null> {
    const timeout = new AbortController();
    const script = Resources.formatFaviconDecodeScript(Buffer.from(bytes).toString(Resources.base64Encoding));
    const decoded = guest.executeJavaScriptInIsolatedWorld(Resources.faviconDecodeWorld, [{ code: script }]).catch(() => null);
    const expired = this.waitAsync(Resources.faviconDecodeTimeout, timeout.signal).then(() => null, () => null);
    const value = await Promise.race([decoded, expired]);
    timeout.abort();
    return WebViewFavicon.toImage(value);
  }

  private drop(): AbortSignal {
    this.fetch = null;
    this.read.abort();
    this.read = new AbortController();
    return this.read.signal;
  }

  private show(image: string | null): void {
    if (image === this.image)
      return;
    this.image = image;
    this.report(image);
  }
}
