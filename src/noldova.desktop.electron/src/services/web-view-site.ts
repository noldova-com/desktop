/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { parse } from "tldts";

import { Resources } from "../resources.js";

export class WebViewSite {
  public static isExempt(url: string, sites: readonly string[]): boolean {
    const host = WebViewSite.hostOf(url);
    return sites.some(t => host === t || host.endsWith(Resources.formatSubdomainSuffix(t)));
  }

  public static isSame(first: string, second: string): boolean {
    return WebViewSite.isSameHost(WebViewSite.hostOf(first), WebViewSite.hostOf(second));
  }

  public static isSameHost(host: string, other: string): boolean {
    if (host.length > 0 && host === other)
      return true;
    const site = WebViewSite.read(host);
    return !Object.isNull(site) && site === WebViewSite.read(other);
  }

  public static hostOf(url: string): string {
    return URL.parse(url)?.hostname ?? String.empty;
  }

  public static suffixOf(url: string): string | null {
    const site = WebViewSite.read(WebViewSite.hostOf(url));
    return Object.isNull(site) ? null : Resources.formatSubdomainSuffix(site);
  }

  private static read(host: string): string | null {
    const result = parse(host, { allowPrivateDomains: true, extractHostname: false });
    return result.isIcann === true || result.isPrivate === true ? result.domain : null;
  }
}
