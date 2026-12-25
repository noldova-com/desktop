/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewPressRule } from "../../src/services/web-view-press-rule.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPressRuleTests {
  private static readonly TREE: object = {
    frame: { id: "page", url: "https://example.com/" },
    childFrames: [{ frame: { id: "inner", url: "https://example.com/" }, childFrames: [{ frame: { id: "deep", url: "https://deep.example/" } }] }]
  };

  private readonly contents: FakeWebViewContents = new FakeWebViewContents(41);
  private readonly worlds: string[] = [];

  @TestMethod
  @TestData(true, "https://example.com/", "page", true)
  @TestData(true, "https://example.com/", "inner", false)
  @TestData(false, "https://example.com/#part", "inner", true)
  @TestData(false, "https://example.com/", "page", false)
  @TestData(false, "https://deep.example/", "deep", true)
  @TestData(false, "https://deep.example/", "inner", false)
  @TestData(false, "https://elsewhere.example/", "deep", false)
  public async findsAPressOnlyInTheFrameThatAsks(isMainFrame: boolean, requestingUrl: string, pressed: string, expected: boolean): Promise<void> {
    this.answer({ frameTree: WebViewPressRuleTests.TREE }, pressed);

    Assert.areEqual(expected, await WebViewPressRule.wasPressedAsync(this.contents, { requestingUrl, isMainFrame }, []));
  }

  @TestMethod
  public async looksInTheFramesOfAnotherProcessOnlyForAFrameThatAsks(): Promise<void> {
    this.answer({ frameTree: { frame: { id: "other", url: "https://other.example/" } } }, "other");

    Assert.isTrue(await WebViewPressRule.wasPressedAsync(this.contents, { requestingUrl: "https://other.example/", isMainFrame: false }, ["session-1"]));
    Assert.isTrue(this.contents.debugger.framed.includes("session-1 Runtime.evaluate"));
    const count = this.contents.debugger.framed.length;
    await WebViewPressRule.wasPressedAsync(this.contents, { requestingUrl: "https://other.example/", isMainFrame: true }, ["session-1"]);

    Assert.areEqual(count, this.contents.debugger.framed.length);
  }

  @TestMethod
  @TestData("Page.getFrameTree")
  @TestData("Page.createIsolatedWorld")
  @TestData("Runtime.evaluate")
  public async findsNoPressInAPageThatHasGone(method: string): Promise<void> {
    this.answer({ frameTree: WebViewPressRuleTests.TREE }, "page");
    this.contents.debugger.replies.set(method, () => Promise.reject(new Error("target closed while handling command")));

    Assert.isFalse(await WebViewPressRule.wasPressedAsync(this.contents, { requestingUrl: "https://example.com/", isMainFrame: true }, []));
  }

  private answer(tree: object, pressed: string): void {
    const { replies } = this.contents.debugger;
    replies.set("Page.getFrameTree", () => Promise.resolve(tree));
    replies.set("Page.createIsolatedWorld", params => {
      this.worlds.push(String(Reflect.get(params, "frameId")));
      return Promise.resolve({ executionContextId: this.worlds.length });
    });
    replies.set("Runtime.evaluate", params => Promise.resolve({ result: { value: this.worlds[Number(Reflect.get(params, "contextId")) - 1] === pressed } }));
  }
}
