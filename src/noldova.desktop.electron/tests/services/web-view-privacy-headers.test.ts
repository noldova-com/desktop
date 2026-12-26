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
    const answer = WebViewPrivacyHeaders.judge(new WebViewPrivacy(WebViewThirdPartyCookies.Block), { id: 1, url, resourceType, webContentsId: 2, requestHeaders: { Cookie: "a=1" } },
      WebViewPrivacyHeadersTests.PAGE);

    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: isKept ? { Cookie: "a=1" } : {} }), JSON.stringify(answer));
  }

  @TestMethod
  @TestData("https://www.example.com/", "https://live.example.com/", true)
  @TestData("https://www.example.com/", "https://example.net/", false)
  @TestData("https://exempt.org/", "https://example.net/", false)
  @TestData("https://exempt.org/", "https://exempt.org/", true)
  public takesTheCookiesFromAWorkersRequestAndAnswerWhenOneOfItsPagesBlocksThem(first: string, second: string, isKept: boolean): void {
    const privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"]);
    const request = { id: 1, url: "https://api.example.com/", resourceType: "xhr", requestHeaders: { Accept: "*/*", Cookie: "a=1" }, responseHeaders: { "Set-Cookie": ["b=2"], "Vary": ["Origin"] } };

    const sent = WebViewPrivacyHeaders.judgeAll(privacy, request, [first, second]);
    const received = WebViewPrivacyHeaders.withoutSetCookies(privacy, request, [first, second]);

    Assert.areEqual(isKept, Object.hasOwn(sent.requestHeaders ?? request.requestHeaders, "Cookie"));
    Assert.areEqual(isKept ? "null" : JSON.stringify({ Vary: ["Origin"] }), JSON.stringify(received));
  }

  @TestMethod
  public givesARequestTheHeadersOfAllItsPagesAndCancelsItWhenOneOfThemDoes(): void {
    const ping = { id: 1, url: "https://example.net/ping", resourceType: "ping", requestHeaders: { "Ping-To": "https://example.net/" } };
    const pages = ["https://exempt.org/", WebViewPrivacyHeadersTests.PAGE, "https://exempt.org/"];
    const all = (requestHeaders: Readonly<Record<string, string>>, addresses: readonly string[]): string =>
      JSON.stringify(WebViewPrivacyHeaders.judgeAll(WebViewPrivacyHeadersTests.STRICT, { ...ping, requestHeaders }, addresses));

    Assert.areEqual(JSON.stringify({ cancel: true }), all(ping.requestHeaders, pages));
    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: { "Accept": "*/*", "Sec-GPC": "1" } }), all({ Accept: "*/*" }, pages));
    Assert.areEqual(JSON.stringify({ cancel: false }), all({}, []));
    Assert.areEqual("{}", JSON.stringify(WebViewPrivacyHeaders.withoutSetCookies(WebViewPrivacyHeadersTests.STRICT, ping, pages)));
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
