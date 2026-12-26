/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type WebViewPrivacy, WebViewReferrer, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import type { IWebViewHeadersAnswer } from "../interfaces/i-web-view-headers-answer.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { Resources } from "../resources.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewPrivacyHeaders {
  public static judge(privacy: WebViewPrivacy, request: IWebViewRequest, page: string): IWebViewHeadersAnswer {
    const site = request.resourceType === Resources.mainFrameResource ? request.url : page;
    if (WebViewSite.isExempt(site, privacy.exemptSites))
      return { cancel: false };
    const headers = Object.entries(request.requestHeaders ?? {});
    if (!privacy.hyperlinkAuditing && headers.some(([name]) => name.toLowerCase() === Resources.pingToHeader))
      return { cancel: true };
    const blocksCookie = (request.resourceType === Resources.webSocketResource || Object.isUndefined(request.webContentsId)) && WebViewPrivacyHeaders.blocksCookies(privacy, request.url, page);
    const kept = blocksCookie ? headers.filter(([name]) => name.toLowerCase() !== Resources.cookieHeader) : headers;
    const referred = privacy.referrer === WebViewReferrer.OriginAcrossOrigins
      ? kept.reduce<Record<string, string>>((all, [name, value]) => ({ ...all, ...WebViewPrivacyHeaders.cutReferrer(name, value, request.url) }), {})
      : Object.fromEntries(kept);
    return { cancel: false, requestHeaders: { ...referred, ...privacy.globalPrivacyControl ? { [Resources.globalPrivacyControlHeader]: Resources.globalPrivacyControlOn } : {} } };
  }

  public static judgeAll(privacy: WebViewPrivacy, request: IWebViewRequest, pages: readonly string[]): IWebViewHeadersAnswer {
    return pages.reduce<IWebViewHeadersAnswer>((sum, page) => {
      const answer = WebViewPrivacyHeaders.judge(privacy, { ...request, ...sum }, page);
      return sum.cancel || answer.cancel ? { cancel: true } : { ...sum, ...answer };
    }, { cancel: false });
  }

  public static withoutSetCookies(privacy: WebViewPrivacy, request: IWebViewRequest, pages: readonly string[]): Record<string, string[]> | null {
    if (!pages.some(t => !WebViewSite.isExempt(t, privacy.exemptSites) && WebViewPrivacyHeaders.blocksCookies(privacy, request.url, t)))
      return null;
    return Object.fromEntries(Object.entries(request.responseHeaders ?? {}).filter(([name]) => name.toLowerCase() !== Resources.setCookieHeader));
  }

  private static blocksCookies(privacy: WebViewPrivacy, url: string, page: string): boolean {
    return privacy.thirdPartyCookies === WebViewThirdPartyCookies.Block && !WebViewSite.isSame(url, page);
  }

  private static cutReferrer(name: string, value: string, url: string): Record<string, string> {
    if (name.toLowerCase() !== Resources.refererHeader)
      return { [name]: value };
    const from = URL.parse(value);
    const to = URL.parse(url);
    if (Object.isNull(from) || Object.isNull(to) || from.origin === to.origin)
      return { [name]: value };
    return from.protocol === Resources.secureScheme && Resources.plainProtocols.includes(to.protocol) ? {} : { [name]: Resources.formatOriginReferrer(from.origin) };
  }
}
