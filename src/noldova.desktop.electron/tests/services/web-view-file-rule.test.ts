/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewFileRule } from "../../src/services/web-view-file-rule.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFileRuleTests {
  @TestMethod
  public async refusesDropsFromAWorldOfItsOwnInThePageOrTheFrameItIsAskedFor(): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];

    await WebViewFileRule.refuseDropsAsync(contents, t => notes.push(t));
    await WebViewFileRule.refuseDropsAsync(contents, t => notes.push(t), "frame-1");

    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument", contents.debugger.methods().join(","));
    Assert.areEqual("frame-1 Runtime.addBinding,frame-1 Page.addScriptToEvaluateOnNewDocument", contents.debugger.framed.join(","));
    Assert.areEqual("noldova.files,noldova.files", contents.debugger.sent.slice(0, 2).map(t => Reflect.get(t.params, "executionContextName") ?? Reflect.get(t.params, "worldName")).join(","));
    Assert.areEqual(String.empty, notes.join("|"));
  }

  @TestMethod
  @TestData("The engine refused the script.", "Error: The engine refused the script.")
  @TestData("target closed while handling command", "")
  public async tellsWhenThePageTakesDropsUnlessItHasGone(failure: string, expected: string): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];
    contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => Promise.reject(new Error(failure)));

    await WebViewFileRule.refuseDropsAsync(contents, t => notes.push(t));

    Assert.areEqual(expected, notes.join("|"));
  }

  @TestMethod
  @TestData("Page.createIsolatedWorld", "No frame for given id found", "")
  @TestData("Runtime.evaluate", "Cannot find context with specified id", "")
  @TestData("Runtime.evaluate", "target closed while handling command", "")
  @TestData("Runtime.evaluate", "The engine refused the script.", "Error: The engine refused the script.")
  public async tellsNothingOfAPageThatWentWhileItsRuleStarted(method: string, failure: string, expected: string): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];
    contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    contents.debugger.replies.set(method, () => Promise.reject(new Error(failure)));

    await WebViewFileRule.refuseDropsOnPageAsync(contents, t => notes.push(t), "main", false);

    Assert.areEqual(expected, notes.join("|"));
  }

  @TestMethod
  public async runsNothingOutsideItsOwnWorldWhenThePageGivesNone(): Promise<void> {
    const contents = new FakeWebViewContents(41);
    const notes: string[] = [];

    await WebViewFileRule.refuseDropsOnPageAsync(contents, t => notes.push(t), "main", false);

    Assert.areEqual("Page.createIsolatedWorld", contents.debugger.methods().join(","));
    Assert.areEqual(String.empty, notes.join("|"));
  }
}
