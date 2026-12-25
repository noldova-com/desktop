/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewFocusedFrame } from "../../src/services/web-view-focused-frame.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FocusPathFixture } from "../fixtures/focus-path.fixture.js";

@TestClass
export class WebViewFocusedFrameTests {
  private static readonly RELEASE: string = "Runtime.releaseObjectGroup";
  private static readonly SESSIONS: ReadonlyMap<string, string> = new Map([["a", "session-a"], ["b", "session-b"]]);

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);

  @TestMethod
  @TestData("none", [])
  @TestData("none", [{ nodeName: "INPUT", shadowRoots: [{ shadowRootType: "user-agent", backendNodeId: 1 }] }])
  @TestData("none", [{ nodeName: "HTML", frameId: "main" }])
  @TestData("none", [{ nodeName: "IFRAME", frameId: "same-site" }, { nodeName: "INPUT" }])
  @TestData("session-a", [{ nodeName: "IFRAME", frameId: "a" }])
  @TestData("session-a", [{ nodeName: "IFRAME", frameId: "a" }, { nodeName: "IFRAME", frameId: "same-site" }, { nodeName: "INPUT" }])
  @TestData("session-b", [{ nodeName: "IFRAME", frameId: "a" }, { nodeName: "IFRAME", frameId: "b" }, { nodeName: "INPUT" }])
  @TestData("session-a", [{ nodeName: "DIV", shadowRoots: [{ shadowRootType: "closed", backendNodeId: 1 }] }, { nodeName: "IFRAME", frameId: "a" }, { nodeName: "INPUT" }])
  public async findsTheSessionOfTheFrameThatHoldsThePagesFocus(expected: string, path: readonly JsonObject[]): Promise<void> {
    FocusPathFixture.install(this.guest.debugger, path);

    const session = await WebViewFocusedFrame.findSessionAsync(this.guest, WebViewFocusedFrameTests.SESSIONS, new AbortController().signal);

    Assert.areEqual(expected, session ?? "none");
  }

  @TestMethod
  public async releasesWhatItReadInEverySessionAlsoWhenTheSearchFails(): Promise<void> {
    FocusPathFixture.install(this.guest.debugger, [{ nodeName: "IFRAME", frameId: "a" }]);
    this.guest.debugger.replies.set("Runtime.evaluate", (_, session) =>
      String.isNullOrWhitespace(session ?? String.empty) ? Promise.resolve({ result: { objectId: "1" } }) : Promise.reject(new Error("Session with given id not found.")));
    this.guest.debugger.replies.set("DOM.describeNode", () => Promise.resolve({ node: { frameId: "a" } }));
    this.guest.debugger.replies.set(WebViewFocusedFrameTests.RELEASE, () => Promise.reject(new Error("target closed")));

    const failure = await WebViewFocusedFrame.findSessionAsync(this.guest, WebViewFocusedFrameTests.SESSIONS, new AbortController().signal).then(() => "found", String);

    Assert.areEqual("Error: Session with given id not found.", failure);
    Assert.areEqual(2, this.guest.debugger.methods().filter(t => t === WebViewFocusedFrameTests.RELEASE).length);
    Assert.isTrue(this.guest.debugger.framed.includes(`session-a ${WebViewFocusedFrameTests.RELEASE}`));
  }
}
