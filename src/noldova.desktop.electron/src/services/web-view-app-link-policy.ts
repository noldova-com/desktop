/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewAppLinkKind } from "../enums/web-view-app-link-kind.js";
import { Resources } from "../resources.js";

export class WebViewAppLinkPolicy {
  public static judge(address: string): WebViewAppLinkKind {
    const protocol = address.length > Resources.webViewAddressLimit ? null : URL.parse(address)?.protocol ?? null;
    if (Object.isNull(protocol) || WebViewAppLinkPolicy.isRefused(protocol.slice(0, -1)))
      return WebViewAppLinkKind.Refused;
    return Resources.openedAppLinkSchemes.includes(protocol) ? WebViewAppLinkKind.Opens : WebViewAppLinkKind.Asks;
  }

  private static isRefused(scheme: string): boolean {
    return scheme.length === 1 || Resources.refusedAppLinkSchemes.includes(scheme) || Resources.refusedAppLinkPrefixes.some(t => scheme.startsWith(t));
  }
}
