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
    Assert.areEqual(JSON.stringify({ text: "https://example.net/back?code=secretly" }),
      WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "https://example.net/back?code=secretly" }));
  }

  @TestMethod
  public cutsTheDetailsOfEveryOtherAddressInAReportAndKeepsItsText(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);

    const shown = WebViewPopUpAddressesTests.show(addresses, "Runtime.consoleAPICalled",
      { args: [{ value: "Hello?" }, 1, null], stackTrace: { callFrames: [{ url: "https://example.net/new?code=other#part", lineNumber: 1 }] }, url: 4 });

    Assert.areEqual(JSON.stringify({ args: [{ value: "Hello?" }, 1, null], stackTrace: { callFrames: [{ url: "https://example.net/new", lineNumber: 1 }] }, url: 4 }), shown);
  }

  @TestMethod
  public keepsAReportAboutTheViewsOwnPageThoughAPopUpShowsTheSameOne(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.PAGE);

    Assert.areEqual(JSON.stringify({ text: "Slow", url: "https://example.com/app" }),
      WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "Slow", url: WebViewPopUpAddressesTests.PAGE }));
  }

  @TestMethod
  public leavesTheInitiatorOutOfAnotherEventWhenItNamesAPopUpsPage(): void {
    const addresses = new WebViewPopUpAddresses();
    addresses.note(WebViewPopUpAddressesTests.POP_UP);
    const send = (fields: JsonObject): string => WebViewPopUpAddressesTests.show(addresses, "Network.requestWillBeSent", fields);

    Assert.areEqual(JSON.stringify({ requestId: "1" }), send({ requestId: "1", initiator: { type: "script", url: WebViewPopUpAddressesTests.POP_UP } }));
    Assert.areEqual(JSON.stringify({ requestId: "2", initiator: { type: "script", url: "https://example.com/app.js" } }),
      send({ requestId: "2", initiator: { type: "script", url: "https://example.com/app.js?v=1" } }));
    Assert.areEqual(JSON.stringify({ requestId: "3" }), send({ requestId: "3" }));
  }

  @TestMethod
  public dropsEveryReportOnceItHoldsAsManyAddressesAsItMay(): void {
    const addresses = new WebViewPopUpAddresses();
    for (let index = 0; index <= 1_000; index += 1)
      addresses.note(`https://example.net/${String(index)}`);

    Assert.areEqual("null", WebViewPopUpAddressesTests.show(addresses, "Log.entryAdded", { text: "Hello" }));
    Assert.areEqual(JSON.stringify({ requestId: "1" }), WebViewPopUpAddressesTests.show(addresses, "Network.requestWillBeSent", { requestId: "1", initiator: { type: "parser" } }));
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
    return JSON.stringify(addresses.leaveOut(method, fields, WebViewPopUpAddressesTests.PAGE));
  }
}
