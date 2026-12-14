/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewFrameDocument } from "../../src/models/web-view-frame-document.js";
import { FakeWebViewMenuFrame } from "../fixtures/fake-web-view-menu-frame.fixture.js";

@TestClass
export class WebViewFrameDocumentTests {
  @TestMethod
  public listsTheFramesDocumentAndThoseAroundItFromTheInside(): void {
    const page = new FakeWebViewMenuFrame(1, 2);
    const inner = new FakeWebViewMenuFrame(3, 4, page);

    const listed = WebViewFrameDocument.list(inner);

    Assert.areEqual("true,true", [listed[0]?.isIn(3, 4), listed[1]?.isIn(1, 2)].join(","));
    Assert.areEqual("2,0", [listed.length, WebViewFrameDocument.list(null).length].join(","));
    Assert.areEqual("false,false", [listed[0]?.isIn(3, 2), listed[0]?.isIn(1, 4)].join(","));
  }

  @TestMethod
  public isCurrentUntilItsFrameMovesLeavesThePageOrGoes(): void {
    const frames = [new FakeWebViewMenuFrame(), new FakeWebViewMenuFrame(), new FakeWebViewMenuFrame(), new FakeWebViewMenuFrame()] as const;
    const documents = frames.map(t => new WebViewFrameDocument(t));

    frames[1].moveTo(1, 2);
    frames[2].detached = true;
    frames[3].destroyed = true;

    Assert.areEqual("true,false,false,false", documents.map(t => t.isCurrent).join(","));
  }
}
