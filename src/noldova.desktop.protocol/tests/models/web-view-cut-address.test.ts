/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewCutAddress } from "@noldova/desktop.protocol";

@TestClass
export class WebViewCutAddressTests {
  private static readonly WHOLE: string = "https://user:word@example.com:8443/a%20b?x=1&y=%20+&x=1&z#part?q";

  @TestMethod
  public readsAndWritesTheAddress(): void {
    const address = WebViewCutAddress.fromJson({ url: "https://example.com/" });

    Assert.areEqual("{\"url\":\"https://example.com/\"}", JSON.stringify(address.toJson()));
    Assert.areEqual("url", Assert.throws(() => new WebViewCutAddress(" "), ArgumentException).parameterName);
    Assert.areEqual("$.kind", Assert.throws(() => WebViewCutAddress.fromJson({ url: "https://example.com/", kind: 1 }), JsonException).path);
  }

  @TestMethod
  @TestData("https://user:word@example.com:8443/a%20b?y=%20+&x=1&z#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?x=1&y=%20+#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?z#part?q")
  @TestData("https://user:word@example.com:8443/a%20b#part?q")
  public takesTheAddressWithoutSomeOfItsParameters(cut: string): void {
    Assert.isTrue(new WebViewCutAddress(cut).isCutOf(WebViewCutAddressTests.WHOLE));
  }

  @TestMethod
  @TestData("https://user:word@example.com:8443/a%20b?x=1&y=%20+&x=1&z#part?q")
  @TestData("http://user:word@example.com:8443/a%20b?x=1#part?q")
  @TestData("https://other:word@example.com:8443/a%20b?x=1#part?q")
  @TestData("https://example.com:8443/a%20b?x=1#part?q")
  @TestData("https://user:word@example.net:8443/a%20b?x=1#part?q")
  @TestData("https://user:word@example.com/a%20b?x=1#part?q")
  @TestData("https://user:word@example.com:8443/a?x=1#part?q")
  @TestData("https://user:word@example.com:8443/a b?x=1#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?x=1")
  @TestData("https://user:word@example.com:8443/a%20b?x=1#other")
  @TestData("https://user:word@example.com:8443/a%20b?x=2#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?x=1&w=1#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?z&x=1#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?x=1&x=1&x=1#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?y=++#part?q")
  @TestData("https://user:word@example.com:8443/a%20b?#part?q")
  @TestData("file:///a")
  public refusesAnAddressThatDiffersInAnythingElse(other: string): void {
    Assert.isFalse(new WebViewCutAddress(other).isCutOf(WebViewCutAddressTests.WHOLE));
  }

  @TestMethod
  @TestData("https://example.com/path?", "https://example.com/path", false)
  @TestData("https://example.com/path?a=1&", "https://example.com/path?a=1", false)
  @TestData("https://example.com/path?a=1&&b=2", "https://example.com/path?a=1&b=2", false)
  @TestData("https://example.com/path?key=", "https://example.com/path", true)
  @TestData("https://example.com/path?a=1&key=", "https://example.com/path?a=1", true)
  @TestData("https://example.com/path?a=1&&b=2", "https://example.com/path?b=2", true)
  public countsAParameterWithAnEmptyValueButNoEmptySeparatorAsRemoved(whole: string, cut: string, isCut: boolean): void {
    Assert.areEqual(isCut, new WebViewCutAddress(cut).isCutOf(whole));
  }

  @TestMethod
  public cutsNothingFromAnAddressWithoutParametersOrOfAnotherScheme(): void {
    Assert.isFalse(new WebViewCutAddress("https://example.com/").isCutOf("https://example.com/"));
    Assert.isFalse(new WebViewCutAddress("ws://example.com/").isCutOf("ws://example.com/?a=1"));
  }
}
