/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewCookie } from "../../src/interfaces/i-web-view-cookie.js";
import { WebViewPageLead } from "../../src/models/web-view-page-lead.js";

@TestClass
export class WebViewPageLeadTests {
  private static readonly TOOL: string = "http://127.0.0.1:1455";
  private static readonly COOKIES: readonly IWebViewCookie[] = [
    { name: "own", sameSite: "strict" }, { name: "linked", sameSite: "lax" }, { name: "plain", sameSite: "unspecified" }, { name: "shared", sameSite: "no_restriction" },
    { name: "twice", sameSite: "strict" }, { name: "twice", sameSite: "no_restriction" }, { name: "", sameSite: "no_restriction" }
  ];
  private static readonly SENT: string = "own=1; linked=2; plain=3; shared=4=5; twice=6; twice=7; nameless; unknown=8";

  @TestMethod
  @TestData("another site's link", "https://example.com", "GET", "cross-site", "https://example.com", "linked=2; plain=3; shared=4=5; nameless")
  @TestData("another site's link without a method", "https://example.com", undefined, "cross-site", "https://example.com", "linked=2; plain=3; shared=4=5; nameless")
  @TestData("another site's form", "https://example.com", "POST", "cross-site", "https://example.com", "shared=4=5; nameless")
  @TestData("a page without an origin", null, "GET", "cross-site", "null", "linked=2; plain=3; shared=4=5; nameless")
  @TestData("another port", "http://127.0.0.1:1456", "POST", "cross-site", "http://127.0.0.1:1456", "shared=4=5; nameless")
  @TestData("the same site's form", "http://127.0.0.1:1455", "POST", "same-origin", "http://127.0.0.1:1455", "own=1; linked=2; plain=3; shared=4=5; twice=6; twice=7; nameless; unknown=8")
  public sendsTheRequestAsThePagesOwn(_name: string, origin: string | null, method: string | undefined, site: string, sender: string, cookies: string): void {
    const lead = new WebViewPageLead(origin, null);
    lead.note(`${WebViewPageLeadTests.TOOL}/callback`);

    const headers = lead.headersOf({ id: 1, url: `${WebViewPageLeadTests.TOOL}/callback`, resourceType: "mainFrame", ...Object.isUndefined(method) ? {} : { method } },
      { "Sec-Fetch-Site": "none", Origin: "null", Cookie: WebViewPageLeadTests.SENT, Accept: "*/*" }, WebViewPageLeadTests.COOKIES);

    Assert.areEqual(JSON.stringify({ "Sec-Fetch-Site": site, Origin: sender, Cookie: cookies, Accept: "*/*" }), JSON.stringify(headers));
  }

  @TestMethod
  public sendsNoCookieHeaderWhenNoneIsLeft(): void {
    const lead = new WebViewPageLead(null, null);
    lead.note(WebViewPageLeadTests.TOOL);

    const headers = lead.headersOf({ id: 1, url: WebViewPageLeadTests.TOOL, resourceType: "mainFrame" }, { Cookie: "own=1" }, WebViewPageLeadTests.COOKIES);

    Assert.areEqual("{}", JSON.stringify(headers));
  }

  @TestMethod
  @TestData("within the first origin", "https://example.com", "http://127.0.0.1:1455/first", "https://example.com")
  @TestData("from the page's own origin", "https://example.com", "https://example.com/first", "null")
  @TestData("from another port", "https://example.com", "http://127.0.0.1:1456/first", "null")
  @TestData("away and back", "http://127.0.0.1:1455", "https://example.com/first", "null")
  @TestData("from a page without an origin", null, "http://127.0.0.1:1455/first", "http://sender.example")
  public namesThePageThatSentAFormUntilARedirectLeavesAnOrigin(_name: string, origin: string | null, first: string, sender: string): void {
    const lead = new WebViewPageLead(origin, null);
    for (const url of [first, first, `${WebViewPageLeadTests.TOOL}/callback`])
      lead.note(url);

    const headers = lead.headersOf({ id: 1, url: `${WebViewPageLeadTests.TOOL}/callback`, resourceType: "mainFrame", method: "POST" }, { origin: "http://sender.example" }, []);

    Assert.areEqual(JSON.stringify({ origin: sender }), JSON.stringify(headers));
  }

  @TestMethod
  public passesOverWhatIsNoAddress(): void {
    const lead = new WebViewPageLead("https://example.com", null);

    lead.note(String.empty);
    const isAtNone = lead.isAt(String.empty);
    lead.note(WebViewPageLeadTests.TOOL);

    Assert.areEqual("false,true,false", [isAtNone, lead.isAt(WebViewPageLeadTests.TOOL), lead.isAt(String.empty)].join(","));
  }

  @TestMethod
  public staysAnotherSitesOnceARedirectLeftItsOrigin(): void {
    const lead = new WebViewPageLead(WebViewPageLeadTests.TOOL, null);
    const isAtBefore = lead.isAt(WebViewPageLeadTests.TOOL);
    lead.note("https://example.com/sign-in");
    lead.note(`${WebViewPageLeadTests.TOOL}/callback#a`);

    const headers = lead.headersOf({ id: 1, url: `${WebViewPageLeadTests.TOOL}/callback`, resourceType: "mainFrame" }, { "sec-fetch-site": "none" }, []);

    Assert.areEqual(JSON.stringify({ "sec-fetch-site": "cross-site" }), JSON.stringify(headers));
    Assert.areEqual("false,true,false", [isAtBefore, lead.isAt(`${WebViewPageLeadTests.TOOL}/callback#b`), lead.isAt("https://example.com/sign-in")].join(","));
  }
}
