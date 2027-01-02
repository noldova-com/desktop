/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewFrame } from "../../src/interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewLocalGrant } from "../../src/models/web-view-local-grant.js";
import { WebViewNavigationPolicy } from "../../src/models/web-view-navigation-policy.js";
import { WebViewLocalAccess } from "../../src/services/web-view-local-access.js";
import { WebViewOriginCheck } from "../../src/services/web-view-origin-check.js";
import { CrashedWebViewFrame } from "../fixtures/crashed-web-view-frame.fixture.js";
import { FakeFrameNavigation } from "../fixtures/fake-frame-navigation.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class WebViewLocalAccessTests {
  private static readonly ROUTER: string = "http://192.168.1.1";
  private static readonly PAGE: string = "http://192.168.1.1/";
  private static readonly SITE: string = "https://example.com";
  private static readonly PERSON: WebViewNavigationPolicy = new WebViewNavigationPolicy([], Symbol(), true);
  private static readonly SITES: WebViewNavigationPolicy = WebViewLocalAccessTests.PERSON.openingLocal(false);

  @TestMethod
  @TestData("a person's address", true, true, true, "http://192.168.1.1")
  @TestData("another app", false, true, true, null)
  @TestData("a module's own load", true, false, true, null)
  @TestData("a view held to its list", true, true, false, null)
  public offersALocalAddressOnlyToAPersonsLoadInAViewOpenToPublicPages(_name: string, isOffered: boolean, opensLocal: boolean, isPublic: boolean, origin: string | null): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), isOffered);

    const offered = access.offers(WebViewLocalAccessTests.PAGE, new WebViewNavigationPolicy([], isPublic ? Symbol() : null, opensLocal));

    Assert.areEqual(origin, offered);
  }

  @TestMethod
  public opensThePersonsLoadAndItsPageButNoRequestOfAnotherSite(): void {
    const access = WebViewLocalAccessTests.expecting(WebViewLocalAccessTests.PAGE);

    const pages = [
      access.judge(WebViewLocalAccessTests.page(1, "http://192.168.1.1/reboot"), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.page(1, `${WebViewLocalAccessTests.PAGE}#top`), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.page(2, WebViewLocalAccessTests.PAGE), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(3, "http://192.168.1.1/a.png", WebViewLocalAccessTests.SITE), false, WebViewLocalAccessTests.SITES)
    ];
    const early = access.judge(WebViewLocalAccessTests.part(4, "http://192.168.1.1/a.css", WebViewLocalAccessTests.ROUTER), false, WebViewLocalAccessTests.SITES);
    access.noteShown(WebViewLocalAccessTests.PAGE);
    const parts = [
      access.judge(WebViewLocalAccessTests.part(5, "http://192.168.1.1/a.js", WebViewLocalAccessTests.ROUTER), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(6, "ws://192.168.1.1/live", WebViewLocalAccessTests.ROUTER), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(7, "http://192.168.1.1/a.js", WebViewLocalAccessTests.SITE), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(8, "http://192.168.1.1/a.js", "null"), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(9, "http://192.168.1.1/a.js", null), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(10, "http://192.168.1.1:8080/a.js", WebViewLocalAccessTests.ROUTER), false, WebViewLocalAccessTests.SITES),
      access.judge(WebViewLocalAccessTests.part(11, "https://example.com/a.js", WebViewLocalAccessTests.ROUTER), false, WebViewLocalAccessTests.SITES)
    ];

    Assert.areEqual("http://192.168.1.1,http://192.168.1.1,http://192.168.1.1,null", pages.map(String).join(","));
    Assert.areEqual(WebViewLocalAccessTests.ROUTER, early);
    Assert.areEqual("http://192.168.1.1,http://192.168.1.1,null,null,null,null,null", parts.map(String).join(","));
    Assert.areEqual(WebViewLocalAccessTests.ROUTER, access.pageOrigins.join(","));
  }

  @TestMethod
  @TestData("the same site", "http://192.168.1.1/login", "http://192.168.1.1")
  @TestData("the same host over https", "https://192.168.1.1/", "https://192.168.1.1")
  @TestData("the same host over https on another port", "https://192.168.1.1:8443/", "https://192.168.1.1:8443")
  @TestData("the same host on another port", "http://192.168.1.1:8080/", "http://192.168.1.1:8080")
  @TestData("another local host over https", "https://192.168.1.2/", "https://192.168.1.2")
  @TestData("a name of the local network", "http://nas/", null)
  @TestData("a public site", "https://example.com/", null)
  public followsTheRedirectOfThePersonsLoadToEveryLocalAddressButToNoName(_name: string, url: string, origin: string | null): void {
    const access = WebViewLocalAccessTests.expecting(WebViewLocalAccessTests.PAGE);
    access.judge(WebViewLocalAccessTests.page(1, WebViewLocalAccessTests.PAGE), false, WebViewLocalAccessTests.SITES);

    const redirected = access.judge(WebViewLocalAccessTests.page(1, url), true, WebViewLocalAccessTests.SITES);
    const back = access.judge(WebViewLocalAccessTests.page(1, url), true, WebViewLocalAccessTests.SITES);
    access.noteShown(url);

    Assert.areEqual(origin, redirected);
    Assert.areEqual(origin, back);
    Assert.areEqual(origin, access.pageOrigins[0] ?? null);
  }

  @TestMethod
  public followsNoRedirectBackToANameAndNoneOfAnotherRequest(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    access.noteFound("http://nas", ["192.168.1.20"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    access.judge(WebViewLocalAccessTests.page(1, "http://nas/"), false, WebViewLocalAccessTests.SITES);

    const foreign = [access.judge(WebViewLocalAccessTests.page(2, "http://nas/"), true, WebViewLocalAccessTests.SITES), access.judge(WebViewLocalAccessTests.page(3, WebViewLocalAccessTests.PAGE), false, WebViewLocalAccessTests.SITES)];
    const kept = access.opensName;
    const away = access.judge(WebViewLocalAccessTests.page(1, "https://example.com/"), true, WebViewLocalAccessTests.SITES);
    const back = access.judge(WebViewLocalAccessTests.page(1, "http://nas/"), true, WebViewLocalAccessTests.SITES);

    Assert.areEqual("null,null,true,null,null", [...foreign, kept, away, back].map(String).join(","));
  }

  @TestMethod
  public securesOnlyThePersonsOwnLoadOfAName(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const frame = new FakeWebViewFrame(1, "http://nas");
    const navigation = new FakeFrameNavigation("http://nas/next", true, frame);
    const judge = (id: number, url: string, isRedirect: boolean): string | null => access.judge(WebViewLocalAccessTests.page(id, url), isRedirect, WebViewLocalAccessTests.SITES);
    access.noteFound("http://nas", ["192.168.1.20"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    const opened = [judge(1, "http://nas/", false), judge(1, "https://nas/", true)];
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    judge(2, "http://nas/", false);
    access.noteShown("http://nas/");
    access.startNavigation(navigation, access.findNavigation(navigation, WebViewLocalAccessTests.SITES));

    const next = [judge(3, "http://nas/next", false), judge(3, "https://nas/next", true)];

    Assert.areEqual("http://nas,https://nas,http://nas,null", [...opened, ...next].map(String).join(","));
  }

  @TestMethod
  @TestData("an IP address of this computer", "http://127.0.0.1:1455/callback?code=1", "http://127.0.0.1:1455")
  @TestData("localhost", "http://localhost:1455/callback?code=1", "http://localhost:1455")
  @TestData("a name under localhost", "http://tool.localhost:1455/", "http://tool.localhost:1455")
  @TestData("an IP address of its network", "http://192.168.1.1/", "http://192.168.1.1")
  @TestData("a name of the local network", "http://nas/", null)
  @TestData("a name that ends in .local", "http://printer.local/", null)
  @TestData("a link-local address", "http://169.254.1.1/", null)
  @TestData("the unspecified address", "http://0.0.0.0/", null)
  public letsASiteLeadItsTabToALocalAddress(_name: string, url: string, origin: string | null): void {
    const site = new FakeWebViewFrame(1, WebViewLocalAccessTests.SITE);
    const navigation = new FakeFrameNavigation(url, true, site);
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const redirected = new WebViewLocalAccess(new WebViewOriginCheck(), true);

    const found = access.findNavigation(navigation, WebViewLocalAccessTests.SITES);
    access.startNavigation(navigation, found);
    const request = access.judge(WebViewLocalAccessTests.page(1, url), false, WebViewLocalAccessTests.SITES);
    access.noteShown(url);
    redirected.judge(WebViewLocalAccessTests.page(1, `${WebViewLocalAccessTests.SITE}/`), false, WebViewLocalAccessTests.SITES);
    const redirect = redirected.judge(WebViewLocalAccessTests.page(1, url), true, WebViewLocalAccessTests.SITES);
    redirected.noteShown(url);
    const parts = [origin, WebViewLocalAccessTests.SITE].map(t => access.judge(WebViewLocalAccessTests.part(2, `${url}#part`, t), false, WebViewLocalAccessTests.SITES));

    Assert.areEqual([origin, origin, origin, origin, null].map(String).join(","), [found, request, redirect, ...parts].map(String).join(","));
    Assert.areEqual([origin, origin].map(t => t ?? String.empty).join(","), [access, redirected].map(t => t.pageOrigins.join()).join(","));
  }

  @TestMethod
  @TestData("another app", false, true)
  @TestData("a view held to its list", true, false)
  public letsNoPageLeadToALocalAddressElsewhere(_name: string, isOffered: boolean, isPublic: boolean): void {
    const site = new FakeWebViewFrame(1, WebViewLocalAccessTests.SITE);
    const navigation = new FakeFrameNavigation(WebViewLocalAccessTests.PAGE, true, site);
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), isOffered);
    const policy = new WebViewNavigationPolicy([], isPublic ? Symbol() : null);

    const found = access.findNavigation(navigation, policy);
    access.startNavigation(navigation, found);
    const judged = [false, true].map(t => access.judge(WebViewLocalAccessTests.page(1, WebViewLocalAccessTests.PAGE), t, policy));

    Assert.areEqual("null,null,null,null", [found, ...judged, access.offersPage(WebViewLocalAccessTests.PAGE, policy)].map(String).join(","));
  }

  @TestMethod
  @TestData("the module's address", false, "null")
  @TestData("a page's own move there before it loads", true, "http://192.168.1.1")
  public opensNoAddressTheModuleLoadsWithoutThePerson(_name: string, hasMoved: boolean, expected: string): void {
    const site = new FakeWebViewFrame(1, WebViewLocalAccessTests.SITE);
    const navigation = new FakeFrameNavigation(WebViewLocalAccessTests.PAGE, true, site);
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    access.expect(`${WebViewLocalAccessTests.PAGE}#top`, WebViewLocalAccessTests.SITES);
    if (hasMoved)
      access.startNavigation(navigation, access.findNavigation(navigation, WebViewLocalAccessTests.SITES));

    const judged = access.judge(WebViewLocalAccessTests.page(1, WebViewLocalAccessTests.PAGE), false, WebViewLocalAccessTests.SITES);
    access.endLoad();
    const after = access.judge(WebViewLocalAccessTests.page(2, WebViewLocalAccessTests.PAGE), false, WebViewLocalAccessTests.SITES);

    Assert.areEqual(`${expected},${WebViewLocalAccessTests.ROUTER}`, `${judged},${after}`);
  }

  @TestMethod
  public letsNoOvertakenPageLoadReplaceThePersonsAddress(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const judge = (id: number, url: string, isRedirect: boolean): string | null => access.judge(WebViewLocalAccessTests.page(id, url), isRedirect, WebViewLocalAccessTests.SITES);
    judge(1, "https://example.com/", false);
    access.expect(WebViewLocalAccessTests.PAGE, WebViewLocalAccessTests.PERSON);

    const late = judge(1, "http://127.0.0.1:1455/", true);
    const own = judge(2, WebViewLocalAccessTests.PAGE, false);
    const later = judge(1, "http://127.0.0.1:1455/", true);
    access.noteShown(WebViewLocalAccessTests.PAGE);

    Assert.areEqual("null,http://192.168.1.1,null", [late, own, later].map(String).join(","));
    Assert.areEqual(WebViewLocalAccessTests.ROUTER, access.pageOrigins.join(","));
  }

  @TestMethod
  public givesALocalAddressItsOwnGrantAfterAName(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const request = WebViewLocalAccessTests.page(1, "http://127.0.0.1:1455/");
    access.noteFound("http://nas", ["192.168.1.20"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    access.judge(WebViewLocalAccessTests.page(1, "http://nas/"), false, WebViewLocalAccessTests.SITES);

    const led = access.judge(request, true, WebViewLocalAccessTests.SITES);

    Assert.areEqual("http://127.0.0.1:1455,false", `${led},${access.isNamed(request)}`);
  }

  @TestMethod
  public letsOnlyItsOwnPagesLeadAFrameToTheLocalSite(): void {
    const access = WebViewLocalAccessTests.showing(WebViewLocalAccessTests.PAGE);
    const own = new FakeWebViewFrame(1, WebViewLocalAccessTests.ROUTER);
    const other = new FakeWebViewFrame(2, WebViewLocalAccessTests.SITE, own);
    const url = "http://192.168.1.1/next";

    const found = [
      new FakeFrameNavigation(url, true, own, own), new FakeFrameNavigation(url, true, own, other), new FakeFrameNavigation(url, true, own, null),
      new FakeFrameNavigation(url, false, other, own), new FakeFrameNavigation(url, false, other, other), new FakeFrameNavigation("https://192.168.1.1/", true, own, own),
      new FakeFrameNavigation("https://example.com/", true, own, own), new FakeFrameNavigation(url, false, other, new CrashedWebViewFrame())
    ].map(t => access.findNavigation(t, WebViewLocalAccessTests.SITES));
    access.noteShown("https://example.com/");
    const left = access.findNavigation(new FakeFrameNavigation(url, false, other, own), WebViewLocalAccessTests.SITES);

    Assert.areEqual("http://192.168.1.1,http://192.168.1.1,http://192.168.1.1,http://192.168.1.1,null,https://192.168.1.1,null,null", found.map(String).join(","));
    Assert.isNull(left);
    Assert.areEqual(0, access.pageOrigins.length);
  }

  @TestMethod
  public opensAFramesPageOnceAndItsRedirectWithinTheSite(): void {
    const access = WebViewLocalAccessTests.showing(WebViewLocalAccessTests.PAGE);
    const own = new FakeWebViewFrame(1, WebViewLocalAccessTests.ROUTER);
    const frame = new FakeWebViewFrame(2, "null", own);
    const url = "http://192.168.1.1/menu";
    const start = (address: string, target: IWebViewFrame | null): void => {
      const navigation = new FakeFrameNavigation(address, false, target, own);
      access.startNavigation(navigation, access.findNavigation(navigation, WebViewLocalAccessTests.SITES));
    };
    const judge = (id: number, address: string, target: IWebViewFrame | null = frame, isRedirect: boolean = false): string | null =>
      access.judge({ id, url: address, resourceType: "subFrame", frame: target }, isRedirect, WebViewLocalAccessTests.SITES);

    const unannounced = judge(2, url);
    start(url, null);
    start(url, frame);
    const other = judge(3, "http://192.168.1.1/other");
    start(url, frame);
    const shown = judge(4, url);
    const again = judge(5, url);
    const redirected = judge(4, "http://192.168.1.1/menu/2", frame, true);
    const away = judge(4, "https://example.com/", frame, true);
    const back = judge(4, url, frame, true);
    start(url, frame);
    start("https://example.com/", frame);
    const replaced = judge(6, url);
    const nobody = judge(7, url, null);

    Assert.areEqual("null,null,http://192.168.1.1,null,http://192.168.1.1,null,null,null,null",
      [unannounced, other, shown, again, redirected, away, back, replaced, nobody].map(String).join(","));
  }

  @TestMethod
  public keepsARequestsAnswerUntilItEnds(): void {
    const access = WebViewLocalAccessTests.expecting(WebViewLocalAccessTests.PAGE);
    const page = WebViewLocalAccessTests.page(1, WebViewLocalAccessTests.PAGE);
    access.judge(page, false, WebViewLocalAccessTests.SITES);

    const asked = access.find(page);
    access.endRequest(1);

    Assert.areEqual(WebViewLocalAccessTests.ROUTER, asked);
    Assert.isNull(access.find(page));
  }

  @TestMethod
  public keepsThePersonsLoadWhileAnOlderPageStillShowsAndForgetsItOnceItEnded(): void {
    const access = WebViewLocalAccessTests.expecting(WebViewLocalAccessTests.PAGE);

    access.noteShown("https://example.com/");
    const later = access.judge(WebViewLocalAccessTests.page(1, WebViewLocalAccessTests.PAGE), false, WebViewLocalAccessTests.SITES);
    access.endLoad();
    const ended = access.judge(WebViewLocalAccessTests.part(2, "http://192.168.1.1/a.js", WebViewLocalAccessTests.ROUTER), false, WebViewLocalAccessTests.SITES);

    Assert.areEqual(WebViewLocalAccessTests.ROUTER, later);
    Assert.isNull(ended);
  }

  @TestMethod
  public knowsWhetherItShowsAnAddressUntilItIsCleared(): void {
    const access = WebViewLocalAccessTests.showing(WebViewLocalAccessTests.PAGE);

    const shows = [access.shows("http://192.168.1.1/next"), access.shows("http://192.168.1.2/"), access.shows("https://example.com/"), access.shows(undefined)];
    access.expect(null, WebViewLocalAccessTests.PERSON);
    access.clear();

    Assert.areEqual("true,false,false,false", shows.join(","));
    Assert.isFalse(access.shows(WebViewLocalAccessTests.PAGE));
  }

  @TestMethod
  public opensANameOnlyAtTheAddressesOfItsOpening(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const page = WebViewLocalAccessTests.page(1, "http://nas/");
    const part = WebViewLocalAccessTests.part(2, "http://nas/a.js", "http://nas");

    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    const unknown = [access.judge(page, false, WebViewLocalAccessTests.SITES), access.opensName];
    access.noteFound("http://nas", ["192.168.1.20", "fd00:0:0:0:0:0:0:20"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    const opened = [access.judge(page, false, WebViewLocalAccessTests.SITES), access.opensName, access.isNamed(page)];
    const reached = [["192.168.1.20"], ["192.168.1.20", "fd00:0:0:0:0:0:0:20"], ["192.168.1.20", "192.168.1.21"], []].map(t => access.reaches(page, t));
    access.noteShown("http://nas/");
    const shown = [access.opensName, access.judge(part, false, WebViewLocalAccessTests.SITES), access.isNamed(part), access.holds(part), access.pageOrigins.length];
    access.noteShown("https://example.com/");
    const left = [access.reaches(part, ["192.168.1.20"]), access.holds(part), access.holds(WebViewLocalAccessTests.page(9, "http://nas/"))];

    Assert.areEqual("null,false", unknown.map(String).join(","));
    Assert.areEqual("http://nas,true,true", opened.join(","));
    Assert.areEqual("true,true,false,false", reached.join(","));
    Assert.areEqual("false,http://nas,true,true,0", shown.join(","));
    Assert.areEqual("true,false,false", left.join(","));
  }

  @TestMethod
  public knowsNoAddressesForANumber(): void {
    const access = WebViewLocalAccessTests.showing(WebViewLocalAccessTests.PAGE);
    const part = WebViewLocalAccessTests.part(2, "http://192.168.1.1/a.js", WebViewLocalAccessTests.ROUTER);

    access.judge(part, false, WebViewLocalAccessTests.SITES);

    Assert.areEqual("false,false", [access.isNamed(part), access.reaches(part, ["192.168.1.1"])].join(","));
  }

  @TestMethod
  public givesTheNewPagesRequestsItsOwnAddressesOnceItsAnswerCame(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const judge = (id: number): string => {
      const part = WebViewLocalAccessTests.part(id, "http://nas/a.js", "http://nas");
      access.judge(part, false, WebViewLocalAccessTests.SITES);
      return [access.reaches(part, ["192.168.1.20"]), access.reaches(part, ["192.168.1.30"])].join(" ");
    };
    access.noteFound("http://nas", ["192.168.1.20"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    access.judge(WebViewLocalAccessTests.page(1, "http://nas/"), false, WebViewLocalAccessTests.SITES);
    access.noteAnswer(1);
    access.noteShown("http://nas/");

    access.noteFound("http://nas", ["192.168.1.30"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    access.judge(WebViewLocalAccessTests.page(2, "http://nas/"), false, WebViewLocalAccessTests.SITES);
    access.noteAnswer(1);
    const before = judge(3);
    access.noteAnswer(2);
    const after = judge(4);
    access.endLoad();
    access.noteAnswer(2);
    const ended = judge(5);

    Assert.areEqual("true false,false true,true false", [before, after, ended].join(","));
  }

  @TestMethod
  public holdsARequestOnlyWhileItsPageIsShownOrLoading(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    const part = WebViewLocalAccessTests.part(2, "http://nas/a.js", "http://nas");
    access.noteFound("http://nas", ["192.168.1.20"]);
    access.expect("http://nas/", WebViewLocalAccessTests.PERSON);
    access.judge(part, false, WebViewLocalAccessTests.SITES);

    const loading = access.holds(part);
    access.endLoad();
    const ended = access.holds(part);

    Assert.areEqual("true,false", [loading, ended].join(","));
  }

  @TestMethod
  @TestData("same page", true)
  @TestData("listed", true)
  @TestData("withdrawn", false)
  @TestData("reapproved", false)
  @TestData("replaced", false)
  @TestData("unlisted target", false)
  @TestData("invalid target", false)
  @TestData("unsupported scheme", false)
  @TestData("no first request", false)
  public checksTheOriginalApprovalAndDocumentOnEachNetworkResourceRedirect(way: string, expected: boolean): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), false);
    const origin = "https://office.example.com";
    const reports = "https://reports.example.com";
    const policy = new WebViewNavigationPolicy([], Symbol(), false, false, null, null, new Map([[reports, Symbol()]]));
    const show = (id: number): void => {
      const page = WebViewLocalAccessTests.page(id, origin + "/");
      access.expect(page.url, policy, new WebViewLocalGrant(origin, new Set(["192.168.1.21"]), true));
      Assert.areEqual(origin, access.judge(page, false, policy));
      access.noteAnswer(id);
      access.noteShown(page.url);
    };
    show(1);
    const first = way === "same page" ? origin : reports;
    const part = { id: 2, url: first + "/first", resourceType: "image", initiatorOrigin: origin, frame: new FakeWebViewFrame(1, origin) };
    if (way !== "no first request")
      Assert.areEqual(first, access.judge(part, false, policy));
    if (way === "replaced")
      show(3);
    const current = way === "withdrawn" ? WebViewLocalAccessTests.SITES
      : way === "reapproved" ? new WebViewNavigationPolicy([], Symbol(), false, false, null, null, new Map([[reports, Symbol()]])) : policy;
    const url = way === "invalid target" ? "invalid" : way === "unlisted target" ? "https://other.example.com/"
      : way === "unsupported scheme" ? "ftp://office.example.com/" : origin + "/last";

    Assert.areEqual(expected ? origin : null, access.judge({ ...part, url }, true, current));
  }

  @TestMethod
  @TestData("no response", false, false)
  @TestData("own frame", true, true)
  @TestData("listed frame", true, true)
  @TestData("unlisted frame", true, false)
  @TestData("invalid address", true, false)
  public checksFrameDestinationsOnlyAfterTheNetworkPageAnswers(way: string, answered: boolean, allowed: boolean): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), false);
    const origin = "https://office.example.com";
    const reports = "https://reports.example.com";
    const policy = new WebViewNavigationPolicy([], Symbol(), false, false, null, null, new Map([[reports, Symbol()]]));
    const page = WebViewLocalAccessTests.page(1, origin + "/");
    access.expect(page.url, policy, new WebViewLocalGrant(origin, new Set(["192.168.1.21"]), true));
    Assert.isTrue(access.requiresReopen(policy));
    Assert.areEqual(origin, access.judge(page, false, policy));
    if (answered)
      access.noteAnswer(1);
    access.noteShown(page.url);
    const target = way === "listed frame" ? reports : way === "unlisted frame" ? "https://other.example.com" : origin;
    const url = way === "invalid address" ? "invalid" : target + "/frame";
    const navigation = new FakeFrameNavigation(url, false, null, new FakeWebViewFrame(1, origin));

    Assert.areEqual(answered ? origin : null, access.networkOrigin);
    Assert.areEqual(allowed ? target : null, access.findNavigation(navigation, policy));
  }

  @TestMethod
  public checksTheOriginalSiteApprovalOnThePendingAndShownDocument(): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), false);
    const origin = "https://office.example.com";
    const approval = Symbol();
    const policy = new WebViewNavigationPolicy([], Symbol(), false, false, null, null, new Map([[origin, approval]]));
    const page = WebViewLocalAccessTests.page(1, origin + "/");
    access.expect(page.url, policy, new WebViewLocalGrant(origin, new Set(["192.168.1.21"]), true, approval));
    Assert.isTrue(access.reliesOn(new Set([origin])));
    Assert.isTrue(access.requiresReopen(WebViewLocalAccessTests.SITES));
    Assert.areEqual(origin, access.judge(page, false, policy));
    access.noteAnswer(1);
    access.noteShown(page.url);

    Assert.isFalse(access.requiresReopen(policy));
    Assert.isTrue(access.requiresReopen(WebViewLocalAccessTests.SITES));
    Assert.isTrue(access.reliesOn(new Set([origin])));
    Assert.isFalse(access.reliesOn(new Set(["https://other.example.com"])));
  }

  @TestMethod
  @TestData("http://example.com/login", "https://office.example.com")
  @TestData("https://example.com/login", "https://other.example.com")
  public refusesAReturnAfterAnUnverifiedDeparture(url: string, sender: string): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), false);
    const policy = WebViewLocalAccessTests.SITES;
    const origin = "https://office.example.com";
    const page = WebViewLocalAccessTests.page(1, origin + "/");
    access.expect(page.url, policy, new WebViewLocalGrant(origin, new Set(["192.168.1.21"]), true));
    access.judge(page, false, policy);
    access.noteAnswer(1);
    access.noteShown(page.url);
    access.startNavigation(new FakeFrameNavigation(url, true, null, new FakeWebViewFrame(1, sender)), null, false, true);
    access.judge({ ...WebViewLocalAccessTests.page(2, url), method: "GET", initiatorOrigin: sender }, false, policy);

    Assert.areEqual(null, access.judge({ ...page, id: 2, method: "GET" }, true, policy));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public requiresTheSignInPageToHaveAnIdentifiableInitiator(isKnown: boolean): void {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), false);
    const policy = WebViewLocalAccessTests.SITES;
    const origin = "https://office.example.com";
    const provider = "https://example.com";
    const page = WebViewLocalAccessTests.page(1, origin + "/");
    const login = WebViewLocalAccessTests.page(1, provider + "/login");
    access.expect(page.url, policy, new WebViewLocalGrant(origin, new Set(["192.168.1.21"]), true));
    access.judge(page, false, policy);
    access.noteAnswer(1);
    access.noteForward(page);
    access.judge(login, true, policy);
    access.noteProvider({ ...login, statusCode: 200, ip: "93.184.216.34" });
    access.noteShown(login.url);
    access.endRequest(1);
    access.endLoad();
    const submit = { ...WebViewLocalAccessTests.page(2, provider + "/submit"), method: "POST", initiatorOrigin: provider };
    const initiator = isKnown ? new FakeWebViewFrame(1, provider) : null;

    access.startNavigation(new FakeFrameNavigation(submit.url, true, null, initiator), null, true);
    access.judge(submit, false, policy);

    Assert.areEqual(isKnown ? origin : null, access.judge({ ...page, id: 2, method: "GET" }, true, policy));
  }

  private static expecting(url: string): WebViewLocalAccess {
    const access = new WebViewLocalAccess(new WebViewOriginCheck(), true);
    access.expect(url, WebViewLocalAccessTests.PERSON);
    return access;
  }

  private static showing(url: string): WebViewLocalAccess {
    const access = WebViewLocalAccessTests.expecting(url);
    access.judge(WebViewLocalAccessTests.page(1, url), false, WebViewLocalAccessTests.SITES);
    access.noteShown(url);
    return access;
  }

  private static page(id: number, url: string): IWebViewRequest {
    return { id, url, resourceType: "mainFrame" };
  }

  private static part(id: number, url: string, origin: string | null): IWebViewRequest {
    const request = { id, url, resourceType: "image", frame: new FakeWebViewFrame(1, WebViewLocalAccessTests.ROUTER) };
    return Object.isNull(origin) ? request : { ...request, initiatorOrigin: origin };
  }
}
