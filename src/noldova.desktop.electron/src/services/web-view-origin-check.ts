/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { WebAddressKind } from "../enums/web-address-kind.js";
import { Resources } from "../resources.js";
import { WebViewIpv6 } from "./web-view-ipv6.js";
import { WebViewLocalNames } from "./web-view-local-names.js";

export class WebViewOriginCheck {
  private readonly localOrigins: ReadonlySet<string>;
  private readonly readNeverAllowedPorts: () => ReadonlySet<number> | null;
  private readonly areSitesOpen: boolean;
  private readonly waitForPortsAsync: () => Promise<void>;

  public readonly isUnlimited: boolean;
  public readonly takesLogins: boolean;

  public constructor(localOrigins: readonly string[] = [], neverAllowedPorts: readonly number[] | (() => ReadonlySet<number> | null) = [],
    areSitesOpen: boolean = true, isUnlimited: boolean = false, waitForPortsAsync: () => Promise<void> = () => Promise.resolve(),
    takesLogins: boolean = false) {
    this.localOrigins = new Set(localOrigins);
    this.areSitesOpen = areSitesOpen;
    this.isUnlimited = isUnlimited;
    this.takesLogins = isUnlimited && takesLogins;
    this.waitForPortsAsync = waitForPortsAsync;
    if (Object.isFunction(neverAllowedPorts))
      this.readNeverAllowedPorts = neverAllowedPorts;
    else {
      const ports = new Set(neverAllowedPorts);
      this.readNeverAllowedPorts = () => ports;
    }
  }

  public static classify(address: string): WebAddressKind {
    const plain = WebViewOriginCheck.plainHost(address);
    if (isIP(plain) === Resources.ipv4Version)
      return WebViewOriginCheck.classifyIpv4(plain);
    if (isIP(plain) !== Resources.ipv6Version)
      throw new ArgumentException(Resources.formatNotAnAddress(address), Resources.addressParameter);

    const hextets = WebViewIpv6.readHextets(plain);
    const at = (index: number): number => Number(hextets[index]);
    const isZero = (from: number, to: number): boolean => hextets.slice(from, to).every(t => t === 0);
    const last = Resources.webViewHextets - 1;
    if (isZero(0, Resources.webViewHextets))
      return WebAddressKind.Unspecified;
    if (isZero(0, last) && at(last) === 1)
      return WebAddressKind.Loopback;
    const isMapped = isZero(0, Resources.mappedMarkerHextet) && at(Resources.mappedMarkerHextet) === Resources.mappedIpv4Marker;
    const isNat64 = at(0) === Resources.nat64First && at(1) === Resources.nat64Second && isZero(Resources.nat64PrefixHextets, Resources.embeddedIpv4Hextet);
    if (isMapped || isZero(0, Resources.embeddedIpv4Hextet) || isNat64)
      return WebViewOriginCheck.classifyIpv4(Resources.formatIpv4(at(Resources.embeddedIpv4Hextet) >> Resources.byteBits, at(Resources.embeddedIpv4Hextet) & Resources.byteMask,
        at(last) >> Resources.byteBits, at(last) & Resources.byteMask));
    if ((at(0) & Resources.uniqueLocalMask) === Resources.uniqueLocalPrefix)
      return WebAddressKind.Private;
    if ((at(0) & Resources.linkLocalMask) === Resources.linkLocalPrefix)
      return WebAddressKind.LinkLocal;
    return WebAddressKind.Public;
  }

  public static isEntry(text: string): boolean {
    if (text.length > Resources.webViewAddressLimit)
      return false;
    const isWildcard = text.includes(`${Resources.webViewOriginSeparator}${Resources.webViewWildcardPrefix}`);
    const url = URL.parse(isWildcard ? text.replace(Resources.webViewWildcardPrefix, String.empty) : text);
    if (Object.isNull(url) || !Resources.webViewSchemes.includes(url.protocol))
      return false;
    const origin = isWildcard ? url.origin.replace(Resources.webViewOriginSeparator, `${Resources.webViewOriginSeparator}${Resources.webViewWildcardPrefix}`) : url.origin;
    return origin === text && (!isWildcard || isIP(WebViewOriginCheck.plainHost(url.hostname)) === 0);
  }

  public static isSiteOrigin(text: string): boolean {
    const url = text.length > Resources.webViewAddressLimit ? null : URL.parse(text);
    return !Object.isNull(url) && Resources.webViewSchemes.includes(url.protocol) && url.origin === text;
  }

  public findLocalOrigin(url: string): string | null {
    const parsed = url.length > Resources.webViewAddressLimit ? null : URL.parse(url);
    if (Object.isNull(parsed) || (!Resources.webViewSchemes.includes(parsed.protocol) && !Resources.webViewSocketSchemes.has(parsed.protocol)))
      return null;
    const kind = WebViewOriginCheck.classifyHost(parsed);
    const origin = WebViewOriginCheck.originOf(parsed);
    const isLocal = kind === WebAddressKind.Loopback || kind === WebAddressKind.Private || (this.isUnlimited && kind !== WebAddressKind.Public);
    return isLocal || (WebViewLocalNames.covers(parsed) && !this.localOrigins.has(origin)) ? origin : null;
  }

  public allowsRequest(url: string, allowed: readonly string[], allowPublicSockets: boolean = false): boolean {
    const parsed = url.length > Resources.webViewAddressLimit ? null : URL.parse(url);
    if (Object.isNull(parsed))
      return false;
    if (Resources.webViewSubresourceSchemes.includes(parsed.protocol))
      return true;
    const socketScheme = Resources.webViewSocketSchemes.get(parsed.protocol);
    if (!this.areSitesOpen || (!Resources.webViewSchemes.includes(parsed.protocol) && Object.isUndefined(socketScheme)))
      return false;
    if (!this.takesLogins && (parsed.username.length > 0 || parsed.password.length > 0))
      return false;
    const kind = WebViewOriginCheck.classifyHost(parsed);
    const origin = WebViewOriginCheck.originOf(parsed);
    if (this.isUnlimited)
      return !this.isKnownEndpoint(parsed, kind) && (Object.isUndefined(socketScheme) || allowPublicSockets || WebViewOriginCheck.matches(origin, allowed));
    if (kind === WebAddressKind.LinkLocal || kind === WebAddressKind.Unspecified)
      return false;
    const isNamed = WebViewLocalNames.covers(parsed);
    if ((kind === WebAddressKind.Loopback || isNamed) && this.isNeverAllowed(parsed))
      return false;
    if (kind === WebAddressKind.Loopback || kind === WebAddressKind.Private)
      return allowed.includes(origin);
    if (isNamed)
      return WebViewOriginCheck.matches(origin, allowed);
    return Object.isUndefined(socketScheme) || WebViewOriginCheck.matches(origin, allowed)
      || (allowPublicSockets && !Resources.plainProtocols.includes(parsed.protocol) && !this.localOrigins.has(origin));
  }

  public allowsNavigation(url: string, allowed: readonly string[], isFrame: boolean, allowPublicNavigation: boolean = false): boolean {
    if (url === Resources.blankPage || (isFrame && url === Resources.sourceDocument))
      return true;
    const parsed = URL.parse(url);
    if (Object.isNull(parsed) || !Resources.webViewSchemes.includes(parsed.protocol))
      return false;
    return this.allowsRequest(url, allowed) && (WebViewOriginCheck.matches(parsed.origin, allowed)
      || (allowPublicNavigation && !this.localOrigins.has(parsed.origin)));
  }

  public allowsLookup(url: string, allowed: readonly string[]): boolean {
    const parsed = URL.parse(url);
    return !Object.isNull(parsed) && (!WebViewLocalNames.covers(parsed)
      || WebViewOriginCheck.matches(WebViewOriginCheck.originOf(parsed), allowed));
  }

  public isOwnEndpoint(url: string): boolean {
    const parsed = this.isUnlimited ? URL.parse(url) : null;
    if (Object.isNull(parsed) || (!Resources.webViewSchemes.includes(parsed.protocol) && !Resources.webViewSocketSchemes.has(parsed.protocol)))
      return false;
    return WebViewOriginCheck.mayBeThisComputer(parsed, WebViewOriginCheck.classifyHost(parsed)) && this.isNeverAllowed(parsed);
  }

  public allowsNetworkName(url: URL): boolean {
    return Resources.webViewSchemes.includes(url.protocol) && !this.isNeverAllowed(url) && !this.localOrigins.has(url.origin)
      && WebViewOriginCheck.classifyHost(url) === WebAddressKind.Public && !WebViewLocalNames.covers(url);
  }

  public usesPort(url: string): boolean {
    return !Object.isNull(this.readNeverAllowedPorts()) && this.isOwnEndpoint(url);
  }

  public async isPastEndpointsAsync(url: string): Promise<boolean> {
    if (this.isOwnEndpoint(url))
      await this.waitForPortsAsync();
    return !this.isOwnEndpoint(url);
  }

  public limited(): WebViewOriginCheck {
    return this.isUnlimited ? new WebViewOriginCheck([...this.localOrigins], this.readNeverAllowedPorts, this.areSitesOpen) : this;
  }

  public allowsConnection(url: string, allowed: readonly string[], address: string | null): boolean {
    if (this.isUnlimited)
      return !this.isOwnEndpoint(url);
    const parsed = URL.parse(url);
    if (Object.isNull(parsed) || Object.isNull(address) || isIP(WebViewOriginCheck.plainHost(address)) === 0)
      return false;
    const kind = WebViewOriginCheck.classify(address);
    if (kind === WebAddressKind.Public)
      return true;
    if (kind === WebAddressKind.LinkLocal || kind === WebAddressKind.Unspecified || (kind === WebAddressKind.Loopback && this.isNeverAllowed(parsed)))
      return false;
    const host = WebViewOriginCheck.plainHost(parsed.hostname);
    const origin = WebViewOriginCheck.originOf(parsed);
    const isLocalHost = isIP(host) !== 0 || WebViewOriginCheck.isLoopbackName(host) || this.localOrigins.has(origin);
    return isLocalHost && allowed.includes(origin);
  }

  private static classifyHost(url: URL): WebAddressKind {
    const host = WebViewOriginCheck.plainHost(url.hostname);
    if (isIP(host) !== 0)
      return WebViewOriginCheck.classify(host);
    return WebViewOriginCheck.isLoopbackName(host) ? WebAddressKind.Loopback : WebAddressKind.Public;
  }

  private static originOf(url: URL): string {
    const socketScheme = Resources.webViewSocketSchemes.get(url.protocol);
    return Object.isUndefined(socketScheme) ? url.origin : `${socketScheme}${Resources.webViewOriginSeparator}${url.host}`;
  }

  private static mayBeThisComputer(url: URL, kind: WebAddressKind): boolean {
    return kind === WebAddressKind.Loopback || kind === WebAddressKind.Unspecified || isIP(WebViewOriginCheck.plainHost(url.hostname)) === 0;
  }

  private isKnownEndpoint(url: URL, kind: WebAddressKind): boolean {
    return !Object.isNull(this.readNeverAllowedPorts()) && WebViewOriginCheck.mayBeThisComputer(url, kind) && this.isNeverAllowed(url);
  }

  private isNeverAllowed(url: URL): boolean {
    return this.readNeverAllowedPorts()?.has(WebViewOriginCheck.readPort(url)) ?? true;
  }

  private static matches(origin: string, allowed: readonly string[]): boolean {
    if (allowed.includes(origin))
      return true;
    const url = new URL(origin);
    const prefix = `${url.protocol}${Resources.webViewOriginSeparator}${Resources.webViewWildcardPrefix}`;
    return isIP(WebViewOriginCheck.plainHost(url.hostname)) === 0 && allowed.some(t => {
      if (!t.startsWith(prefix))
        return false;
      const pattern = URL.parse(t.replace(Resources.webViewWildcardPrefix, String.empty));
      return !Object.isNull(pattern) && pattern.port === url.port && url.hostname.endsWith(Resources.formatSubdomainSuffix(pattern.hostname));
    });
  }

  private static readPort(url: URL): number {
    if (url.port.length > 0)
      return Number(url.port);
    return Number(Resources.webViewDefaultPorts.get(url.protocol));
  }

  private static classifyIpv4(address: string): WebAddressKind {
    const [a = 0, b = 0] = address.split(Resources.ipv4Separator).map(Number);
    if (a === 0)
      return WebAddressKind.Unspecified;
    if (a === Resources.loopbackFirst)
      return WebAddressKind.Loopback;
    if (a === Resources.privateClassAFirst || (a === Resources.privateClassBFirst && b >= Resources.privateClassBSecondLow && b <= Resources.privateClassBSecondHigh)
      || (a === Resources.privateClassCFirst && b === Resources.privateClassCSecond) || (a === Resources.sharedAddressFirst && b >= Resources.sharedAddressSecondLow && b <= Resources.sharedAddressSecondHigh))
      return WebAddressKind.Private;
    if (a === Resources.linkLocalFirst && b === Resources.linkLocalSecond)
      return WebAddressKind.LinkLocal;
    return WebAddressKind.Public;
  }

  private static plainHost(host: string): string {
    const [plain = String.empty] = host.toLowerCase().replace(Resources.webViewBracketsPattern, String.empty).replace(Resources.webViewTrailingDotPattern, String.empty).split(Resources.webViewZoneSeparator);
    return plain;
  }

  private static isLoopbackName(host: string): boolean {
    return host === Resources.webViewLoopbackName || host.endsWith(Resources.webViewLoopbackSuffix);
  }
}
