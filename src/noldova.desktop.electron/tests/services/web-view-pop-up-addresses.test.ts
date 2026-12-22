/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewPopUpAddresses } from "../../src/services/web-view-pop-up-addresses.js";

@TestClass
export class WebViewPopUpAddressesTests {
  private static readonly MAIN_FRAME: string = "main";
  private static readonly PAGE: string = "https://example.com/app?tab=2";
  private static readonly POP_UP: string = "https://example.net/back?code=secret#part";

  @TestMethod
  public givesOnlyTheOriginAPageAskedAWindowFor(): void {
    const addresses = new WebViewPopUpAddresses();

    Assert.areEqual(JSON.stringify({ url: "https://example.net", windowName: "sign-in" }),
      WebViewPopUpAddressesTests.show(addresses, "Page.windowOpen", { url: WebViewPopUpAddressesTests.POP_UP, windowName: "sign-in" }));
    Assert.areEqual(JSON.stringify({ url: "null" }), WebViewPopUpAddressesTests.show(addresses, "Page.windowOpen", { url: "nowhere" }));
    Assert.areEqual(JSON.stringify({ url: "null" }), WebViewPopUpAddressesTests.show(addresses, "Page.windowOpen", {}));
  }

  @TestMethod
  public leavesEveryEventAsItIsWithoutAPopUp(): void {
    const addresses = new WebViewPopUpAddresses();
    const fields = { entry: { text: `Seen ${WebViewPopUpAddressesTests.POP_UP}`, url: WebViewPopUpAddressesTests.POP_UP } };

    Assert.areEqual(JSON.stringify(fields), WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", fields));
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", fields));
    addresses.clear();
    Assert.areEqual(JSON.stringify(fields), WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", fields));
  }

  @TestMethod
  public dropsAReportThatNamesAPopUpsPageAnywhereInIt(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    const reports: readonly [string, JsonObject][] = [
      ["Log.entryAdded", { entry: { text: "Blocked", url: "https://example.net/back?code=secret" } }],
      ["Runtime.consoleAPICalled", { args: [{ type: "string", value: "at 'https://example.net/back?code=secret'." }] }],
      ["Runtime.exceptionThrown", { exceptionDetails: { stackTrace: { callFrames: [{ url: WebViewPopUpAddressesTests.POP_UP }] } } }],
      ["Audits.issueAdded", { issue: { details: ["https://example.net/back?code=secret&more=1"] } }]
    ];

    Assert.areEqual("null,null,null,null", reports.map(([method, fields]) => WebViewPopUpAddressesTests.show(addresses, method, fields)).join(","));
    Assert.areEqual(JSON.stringify({ text: "https://example.net/back" }),
      WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "https://example.net/back?code=secretly" }));
  }

  @TestMethod
  public dropsAnEventOfAnyDomainThatNamesAPopUpsPageInAnyField(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    const address = "https://example.net/back?code=secret";
    const events: readonly [string, JsonObject][] = [
      ["Network.requestWillBeSent", { requestId: "1", request: { url: "https://example.com/api", headers: { Referer: address } } }],
      ["Network.requestWillBeSent", { requestId: "2", initiator: { type: "script", stack: { callFrames: [{ url: address }] } } }],
      ["Network.requestWillBeSentExtraInfo", { requestId: "1", headers: { Referer: address } }],
      ["Page.frameAttached", { frameId: "f", stack: { callFrames: [{ url: address }] } }],
      ["Debugger.scriptParsed", { scriptId: "9", stackTrace: { callFrames: [{ url: address }] } }],
      ["Future.happened", { anything: [{ deep: `from ${address}` }] }]
    ];

    Assert.areEqual("null,null,null,null,null,null", events.map(([method, fields]) => WebViewPopUpAddressesTests.show(addresses, method, fields)).join(","));
  }

  @TestMethod
  public cutsTheDetailsOfEveryOtherAddressInAnyEventAndKeepsTheRest(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    const fields = { args: [{ value: "Hello? #1" }, 1, null], stack: { callFrames: [{ url: "https://example.net/new?code=other#part", lineNumber: 1 }] }, text: "Went to 'https://example.net/new?code=other', then on" };

    for (const method of ["Runtime.consoleAPICalled", "Network.requestWillBeSent"])
      Assert.areEqual(JSON.stringify({ args: [{ value: "Hello? #1" }, 1, null], stack: { callFrames: [{ url: "https://example.net/new", lineNumber: 1 }] }, text: "Went to 'https://example.net/new', then on" }),
        WebViewPopUpAddressesTests.show(addresses, method, fields));
  }

  @TestMethod
  public keepsAnEventAboutTheViewsOwnPageThoughAPopUpShowsTheSameOne(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.PAGE);
    const fields = { text: "Slow", url: WebViewPopUpAddressesTests.PAGE };

    Assert.areEqual(JSON.stringify(fields), WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", fields));
  }

  @TestMethod
  public keepsTheNavigationsOfTheViewsOwnFramesThoughAPopUpHadTheirAddress(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    const own = { frameId: WebViewPopUpAddressesTests.MAIN_FRAME, url: WebViewPopUpAddressesTests.POP_UP };

    for (const method of ["Page.frameRequestedNavigation", "Page.frameStartedNavigating", "Page.frameNavigated", "Page.navigatedWithinDocument"])
      Assert.areEqual(JSON.stringify(own), WebViewPopUpAddressesTests.show(addresses, method, own));
  }

  @TestMethod
  public dropsTheRequestedNavigationOfAnyFrameButTheViewsMainOneOnlyWithAPopUp(): void {
    const addresses = new WebViewPopUpAddresses();
    const next = { frameId: "pop-up", url: "https://example.org/next?code=new" };
    const own = { ...next, frameId: WebViewPopUpAddressesTests.MAIN_FRAME };
    const method = "Page.frameRequestedNavigation";

    Assert.areEqual(JSON.stringify(next), WebViewPopUpAddressesTests.show(addresses, method, next));
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, method, next));
    Assert.areEqual(JSON.stringify(own), WebViewPopUpAddressesTests.show(addresses, method, own));
    Assert.isNull(addresses.leaveOut(method, own, WebViewPopUpAddressesTests.PAGE, null));
  }

  @TestMethod
  public cutsEachAddressOfALongTextAndDropsAnEventWithALongerOne(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    const listed = Array.from({ length: 2_000 }, (_, index) => `http://example.org/${String(index)}`).join(",");
    const starts = "http://".repeat(300_000);

    Assert.areEqual(JSON.stringify({ text: `${listed} http://example.org/a` }), WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { text: `${listed} http://example.org/a?b#c` }));
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { text: `${listed},https://example.net/back?code=secret` }));
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { args: [{ value: starts }] }));
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { args: ["a".repeat(40_000), "b".repeat(40_000), 1] }));
    addresses.clear();
    Assert.areEqual(JSON.stringify({ text: starts }), WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { text: starts }));
  }

  @TestMethod
  public findsItsAddressesInATextThatRepeatsTheirOrigin(): void {
    const addresses = new WebViewPopUpAddresses();
    const origin = "https://example.com/";
    for (let index = 0; index < 1_000; index += 1)
      addresses.note(`${origin.repeat(12)}${String(index)}`);
    const text = origin.repeat(3_200);

    Assert.areEqual(JSON.stringify({ text }), WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { text }));
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled", { text: `${text}999` }));
  }

  @TestMethod
  public dropsEveryEventWithAnAddressOnceItsAddressesAreAsLongAsTheyMayBeTogether(): void {
    const addresses = new WebViewPopUpAddresses();
    for (let index = 0; index < 9; index += 1)
      addresses.note(`https://example.net/${String(index)}/${"a".repeat(30_000)}`);

    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "at https://example.org/other" }));
    addresses.clear();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    Assert.areEqual(JSON.stringify({ text: "at https://example.org/other" }), WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "at https://example.org/other" }));
  }

  @TestMethod
  public dropsEveryEventWithAnAddressOnceItHoldsAsManyAsItMay(): void {
    const addresses = new WebViewPopUpAddresses();
    for (let index = 0; index <= 1_000; index += 1)
      addresses.note(`https://example.net/${String(index)}`);

    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "at https://example.net/1001" }));
    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Network.requestWillBeSent", { request: { headers: { Referer: "https://example.org/" } } }));
    for (const fields of [{ text: "Hello" }, { context: { origin: "https://example.com" } }, { url: WebViewPopUpAddressesTests.PAGE }])
      Assert.areEqual(JSON.stringify(fields), WebViewPopUpAddressesTests.show(addresses, "Runtime.executionContextCreated", fields));
  }

  @TestMethod
  public cutsAddressesFromAPopUpsFirstDocumentThoughItHasNoAddressOfItsOwn(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note("about:blank");
    addresses.note("nowhere");

    Assert.areEqual(JSON.stringify({ text: "about:blank", url: "https://example.net/a" }),
      WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "about:blank", url: "https://example.net/a?b=1" }));
  }

  private static show(addresses: WebViewPopUpAddresses, method: string, fields: JsonObject): string {
    return JSON.stringify(addresses.leaveOut(method, fields, WebViewPopUpAddressesTests.PAGE, WebViewPopUpAddressesTests.MAIN_FRAME));
  }
}
