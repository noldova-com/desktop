/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewSessionRemoval } from "../../src/models/web-view-session-removal.js";

@TestClass
export class WebViewSessionRemovalTests {
  @TestMethod
  @TestData("https://example.com/a", true)
  @TestData("http://example.com/", true)
  @TestData("https://user:word@example.com/a#part", true)
  @TestData("blob:https://example.com/8c1f", true)
  @TestData("https://sub.example.com/", false)
  @TestData("https://example.com:8443/", false)
  @TestData("https://other.example/?from=example.com", false)
  @TestData("about:blank", false)
  @TestData("no address", false)
  public coversEveryPageOfASiteItNames(address: string, isCovered: boolean): void {
    Assert.areEqual(isCovered, WebViewSessionRemoval.fromJson({ hosts: ["example.com"] }).covers(address));
  }

  @TestMethod
  @TestData("https://example.com/a?b=c", true)
  @TestData("https://example.com/a?b=c#part", true)
  @TestData("https://user:word@example.com/a?b=c", true)
  @TestData("https://example.com/a", false)
  @TestData("https://example.com/", false)
  public coversOnePageWhateverStandsAfterItsHash(address: string, isCovered: boolean): void {
    Assert.areEqual(isCovered, WebViewSessionRemoval.fromJson({ addresses: ["https://example.com/a?b=c#other"] }).covers(address));
  }

  @TestMethod
  @TestData("no address")
  @TestData("https://example.com/")
  public coversNoPageForANameThatIsNoAddress(address: string): void {
    Assert.isFalse(WebViewSessionRemoval.fromJson({ addresses: ["no address"] }).covers(address));
  }

  @TestMethod
  public findsAMarkWhateverItsCase(): void {
    const marks = WebViewSessionRemoval.fromJson({ addresses: ["https://example.com/Path"] }).marks;
    const state = WebViewSessionRemoval.withoutCase(Buffer.from("from HTTPS://Example.com/path"));

    Assert.areEqual("false,true", marks.map(t => state.includes(t)).join(","));
  }

  @TestMethod
  public marksEachPageOfAWholeHistoryOnceAndNoneWithoutASite(): void {
    const marks = WebViewSessionRemoval.ofAll(["https://example.com/a", "about:blank", "https://example.com/a", "no address"]).marks;

    Assert.areEqual("https://example.com/a|https://example.com/a", marks.map((t, index) => t.toString(index === 0 ? "utf16le" : "utf8")).join("|"));
  }
}
