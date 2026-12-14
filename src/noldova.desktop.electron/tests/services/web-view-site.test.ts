/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewSite } from "../../src/services/web-view-site.js";

@TestClass
export class WebViewSiteTests {
  @TestMethod
  @TestData("https://www.example.com/a", "http://cdn.example.com:8080/", true)
  @TestData("https://example.com/", "wss://example.com/", true)
  @TestData("https://example.com/", "https://example.org/", false)
  @TestData("http://localhost/", "http://localhost:1/", true)
  @TestData("http://10.0.0.1/", "http://11.0.0.1/", false)
  @TestData("http://[2001:db8::1.2.3.4]/", "http://[2001:db8::1]/", false)
  @TestData("not an address", "https://example.com/", false)
  public takesTheLastTwoLabelsOfAHostAsItsSiteAndAnAddressWhole(first: string, second: string, isSame: boolean): void {
    Assert.areEqual(isSame, WebViewSite.isSame(first, second));
  }

  @TestMethod
  @TestData("https://example.com/", true)
  @TestData("https://a.b.example.com/", true)
  @TestData("https://badexample.com/", false)
  @TestData("not an address", false)
  public exemptsAListedSiteAndTheHostsUnderIt(url: string, isExempt: boolean): void {
    Assert.areEqual(isExempt, WebViewSite.isExempt(url, ["other.org", "example.com"]));
  }
}
