/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewFrameWorld } from "../../src/services/web-view-frame-world.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFrameWorldTests {
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);

  @TestMethod
  public async listsAPagesFramesAndTheFramesInThemInTheSessionItIsGiven(): Promise<void> {
    this.guest.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({
      frameTree: { frame: { id: "main" }, childFrames: [{ frame: { id: "child" }, childFrames: [{ frame: { id: "inner" } }] }, { frame: { id: 7 } }, 3] }
    }));

    const frames = await WebViewFrameWorld.listFramesAsync(this.guest, "a");
    this.guest.debugger.replies.set("Page.getFrameTree", () => Promise.reject(new Error("Not attached.")));
    const none = await WebViewFrameWorld.listFramesAsync(this.guest);

    Assert.areEqual("main,child,inner|", `${frames.join(",")}|${none.join(",")}`);
    Assert.areEqual("a Page.getFrameTree", this.guest.debugger.framed.join(","));
  }

  @TestMethod
  public async evaluatesInItsOwnWorldOfAFrameAndGivesNothingWhenTheEngineCant(): Promise<void> {
    const world = new WebViewFrameWorld("made up");
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 4 }));
    this.guest.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { value: "said" } }));

    const value = await world.evaluateAsync(this.guest, "main", "1 + 1", "a");
    const sent = this.guest.debugger.sent.map(t => t.params);
    this.guest.debugger.replies.set("Runtime.evaluate", () => Promise.resolve([]));
    const unreadable = await world.evaluateAsync(this.guest, "main", "1 + 1");
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.reject(new Error("No frame with that id.")));
    const gone = await world.evaluateAsync(this.guest, "main", "1 + 1");

    Assert.areEqual("said", value);
    Assert.areEqual(JSON.stringify([
      { frameId: "main", worldName: "made up" }, { contextId: 4, expression: "1 + 1", awaitPromise: true, returnByValue: true }
    ]), JSON.stringify(sent));
    Assert.areEqual("a Page.createIsolatedWorld,a Runtime.evaluate", this.guest.debugger.framed.join(","));
    Assert.isTrue(Object.isUndefined(unreadable) && Object.isUndefined(gone));
  }
}
