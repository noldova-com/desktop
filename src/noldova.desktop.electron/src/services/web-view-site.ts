/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewSite {
  public static isExempt(url: string, sites: readonly string[]): boolean {
    const host = WebViewSite.hostOf(url);
    return sites.some(t => host === t || host.endsWith(Resources.formatSubdomainSuffix(t)));
  }

  public static isSame(first: string, second: string): boolean {
    return WebViewSite.read(first) === WebViewSite.read(second);
  }

  private static read(url: string): string {
    const host = WebViewSite.hostOf(url);
    return host.startsWith(Resources.ipv6Opening) || isIP(host) !== 0 ? host : host.split(Resources.hostSeparator).slice(-Resources.siteLabels).join(Resources.hostSeparator);
  }

  private static hostOf(url: string): string {
    return URL.parse(url)?.hostname ?? String.empty;
  }
}
