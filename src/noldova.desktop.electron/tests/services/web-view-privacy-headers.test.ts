/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPrivacy, WebViewReferrer, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import { WebViewPrivacyHeaders } from "../../src/services/web-view-privacy-headers.js";

@TestClass
export class WebViewPrivacyHeadersTests {
  private static readonly PAGE: string = "https://www.example.com/page?q=1";
  private static readonly STRICT: WebViewPrivacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, WebViewReferrer.OriginAcrossOrigins, false, true, ["exempt.org"]);

  @TestMethod
  @TestData("https://www.example.com/a", "https://www.example.com/page?q=1", "https://www.example.com/page?q=1")
  @TestData("https://cdn.example.com/a", "https://www.example.com/page?q=1", "https://www.example.com/")
  @TestData("http://example.net/a", "https://www.example.com/page?q=1", null)
  @TestData("ws://example.net/a", "https://www.example.com/page?q=1", null)
  @TestData("http://example.net/a", "http://www.example.com/page", "http://www.example.com/")
  @TestData("https://example.net/a", "unreadable", "unreadable")
  @TestData("unreadable", "https://www.example.com/page?q=1", "https://www.example.com/page?q=1")
  public cutsTheReferrerToItsOriginAcrossOriginsAndDropsItWhenTheRequestIsLessSecure(url: string, referrer: string, expected: string | null): void {
    const privacy = new WebViewPrivacy(undefined, WebViewReferrer.OriginAcrossOrigins);

    const answer = WebViewPrivacyHeaders.judge(privacy, { id: 1, url, resourceType: "image", requestHeaders: { Accept: "*/*", Referer: referrer } }, WebViewPrivacyHeadersTests.PAGE);

    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: { Accept: "*/*", ...Object.isNull(expected) ? {} : { Referer: expected } } }), JSON.stringify(answer));
  }

  @TestMethod
  @TestData("webSocket", "wss://example.net/", false)
  @TestData("webSocket", "wss://live.example.com/", true)
  @TestData("image", "https://example.net/", true)
  public takesTheCookieFromAWebSocketOfAnotherSiteAndLeavesTheRestToTheEngine(resourceType: string, url: string, isKept: boolean): void {
    const answer = WebViewPrivacyHeaders.judge(new WebViewPrivacy(WebViewThirdPartyCookies.Block), { id: 1, url, resourceType, requestHeaders: { Cookie: "a=1" } }, WebViewPrivacyHeadersTests.PAGE);

    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: isKept ? { Cookie: "a=1" } : {} }), JSON.stringify(answer));
  }

  @TestMethod
  public cancelsALinksPingButNotABeaconAndLetsBothGoWhileAuditingIsAllowed(): void {
    const judge = (privacy: WebViewPrivacy, requestHeaders: Readonly<Record<string, string>>): boolean =>
      WebViewPrivacyHeaders.judge(privacy, { id: 1, url: "https://example.net/ping", resourceType: "ping", requestHeaders }, WebViewPrivacyHeadersTests.PAGE).cancel;

    Assert.areEqual("true,false,false", [judge(WebViewPrivacyHeadersTests.STRICT, { "Ping-To": "https://example.net/" }), judge(WebViewPrivacyHeadersTests.STRICT, {}),
      judge(new WebViewPrivacy(), { "Ping-To": "https://example.net/" })].join(","));
  }

  @TestMethod
  @TestData("mainFrame", "https://www.exempt.org/", "https://www.example.com/page?q=1", true)
  @TestData("mainFrame", "https://example.com/", "https://exempt.org/", false)
  @TestData("image", "https://example.net/", "https://exempt.org/", true)
  public leavesTheRequestsOfAnExemptSitesPageAsTheyAre(resourceType: string, url: string, page: string, isExempt: boolean): void {
    const answer = WebViewPrivacyHeaders.judge(WebViewPrivacyHeadersTests.STRICT, { id: 1, url, resourceType }, page);

    Assert.areEqual(JSON.stringify({ cancel: false, ...isExempt ? {} : { requestHeaders: { "Sec-GPC": "1" } } }), JSON.stringify(answer));
  }
}
