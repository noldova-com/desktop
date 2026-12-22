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
  @TestData("https://a.example.com/", "wss://b.example.com/", true)
  @TestData("https://example.com/", "wss://example.com/", true)
  @TestData("https://example.com/", "https://example.org/", false)
  @TestData("https://one.co.uk/", "wss://two.co.uk/", false)
  @TestData("https://www.one.co.uk/", "wss://api.one.co.uk/", true)
  @TestData("https://alice.github.io/", "wss://bob.github.io/", false)
  @TestData("https://a.alice.github.io/", "wss://b.alice.github.io/", true)
  @TestData("https://a.example.zzzunknown/", "wss://b.example.zzzunknown/", false)
  @TestData("http://localhost/", "http://localhost:1/", true)
  @TestData("http://a.localhost/", "http://b.localhost/", false)
  @TestData("http://intranet/", "http://other/", false)
  @TestData("http://10.0.0.1/", "http://10.0.0.1:8080/", true)
  @TestData("http://10.0.0.1/", "http://10.0.0.2/", false)
  @TestData("http://[2001:db8::1.2.3.4]/", "http://[2001:db8::1]/", false)
  @TestData("not an address", "https://example.com/", false)
  @TestData("not an address", "also not one", false)
  public takesARegistrableDomainUnderAKnownSuffixAsASiteAndTellsOnlyTheSameHostWithoutOne(first: string, second: string, isSame: boolean): void {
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

  @TestMethod
  @TestData("https://www.one.co.uk/a", ".one.co.uk")
  @TestData("https://alice.github.io/", ".alice.github.io")
  @TestData("https://github.io/", null)
  @TestData("http://10.0.0.1/", null)
  @TestData("not an address", null)
  public namesTheEndingOfASitesHostsOnlyForARegistrableDomain(url: string, suffix: string | null): void {
    Assert.areEqual(suffix, WebViewSite.suffixOf(url));
  }
}
