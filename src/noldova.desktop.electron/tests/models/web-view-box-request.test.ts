/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewBoxKind } from "../../src/enums/web-view-box-kind.js";
import { WebViewBoxRequest } from "../../src/models/web-view-box-request.js";
import { CrashedWebViewFrame } from "../fixtures/crashed-web-view-frame.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class WebViewBoxRequestTests {
  @TestMethod
  @TestData(1, true)
  @TestData(2, false)
  public readsWhatThePageAsksForAndTheFrameThatAsks(id: number, isMainFrame: boolean): void {
    const request = new WebViewBoxRequest(WebViewBoxKind.Prompt,
      { dialogType: "prompt", messageText: "Name?", defaultPromptText: "Untitled", frame: new FakeWebViewFrame(id, "https://example.com") }, 1);

    Assert.areEqual(JSON.stringify({ kind: "Prompt", text: "Name?", preset: "Untitled", origin: "https://example.com", isMainFrame }), JSON.stringify(request));
  }

  @TestMethod
  public namesNoSiteForAFrameThatIsGone(): void {
    const request = new WebViewBoxRequest(WebViewBoxKind.Message, { dialogType: "alert", messageText: "Saved.", defaultPromptText: String.empty, frame: null }, 1);

    Assert.areEqual("null false", `${request.origin} ${request.isMainFrame}`);
  }

  @TestMethod
  public namesNoSiteForAFrameThatCrashed(): void {
    const request = new WebViewBoxRequest(WebViewBoxKind.Message,
      { dialogType: "alert", messageText: "Saved.", defaultPromptText: String.empty, frame: new CrashedWebViewFrame() }, 1);

    Assert.areEqual("null false", `${request.origin} ${request.isMainFrame}`);
  }
}
