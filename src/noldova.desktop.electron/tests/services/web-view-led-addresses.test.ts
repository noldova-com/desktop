/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewLedAddresses } from "../../src/services/web-view-led-addresses.js";

@TestClass
export class WebViewLedAddressesTests {
  private static readonly TOOL: string = "http://127.0.0.1:1455";

  @TestMethod
  public findsAnAddressWithoutItsFragmentAndThoseOfAKeptHistory(): void {
    const led = new WebViewLedAddresses(new WebViewHistory([
      { url: `${WebViewLedAddressesTests.TOOL}/kept`, title: String.empty, isLed: true }, { url: `${WebViewLedAddressesTests.TOOL}/own`, title: String.empty }
    ], 0));

    led.note(`${WebViewLedAddressesTests.TOOL}/callback#a`);
    led.note(String.empty);
    const found = ["/kept", "/own", "/callback", "/callback#b"].map(t => !Object.isNull(led.findLead(`${WebViewLedAddressesTests.TOOL}${t}`)));

    Assert.areEqual("true,false,true,true", found.join(","));
    Assert.isNull(led.findLead(String.empty));
  }

  @TestMethod
  public givesEachReturnALeadOfItsOwnWithoutAForm(): void {
    const url = `${WebViewLedAddressesTests.TOOL}/callback`;
    const led = new WebViewLedAddresses(null);
    led.note(url);

    const [first, second] = [led.findLead(url), led.findLead(url)];

    Assert.isFalse(first === second);
    Assert.isNull(first?.form);
  }

  @TestMethod
  public marksOnlyTheAddressesOfAHistoryThatItKeeps(): void {
    const led = new WebViewLedAddresses(null);
    led.note(`${WebViewLedAddressesTests.TOOL}/site`);

    const marked = led.mark(new WebViewHistory(["/site", "/other"].map(t => ({ url: `${WebViewLedAddressesTests.TOOL}${t}`, title: String.empty })), 1));

    Assert.areEqual("true,undefined 1", `${marked.entries.map(t => String(t.isLed)).join(",")} ${marked.index}`);
  }

  @TestMethod
  public keepsTheNewestAddressesOnly(): void {
    const led = new WebViewLedAddresses(null);

    for (let index = 0; index <= 500; index++)
      led.note(`${WebViewLedAddressesTests.TOOL}/${index}`);

    Assert.areEqual("true,false,false", [0, 1, 500].map(t => Object.isNull(led.findLead(`${WebViewLedAddressesTests.TOOL}/${t}`))).join(","));
  }
}
