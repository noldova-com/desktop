/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewFrameLoads } from "../../src/services/web-view-frame-loads.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class WebViewFrameLoadsTests {
  private static readonly FRAMES: readonly number[] = [1, 2, 3];

  private readonly loads: WebViewFrameLoads = new WebViewFrameLoads();

  @TestMethod
  public endsOnlyTheLoadARequestBelongsToAndNotTheOneThatTookItsPlace(): void {
    this.start(2, 3);
    this.ask(10, 2, "subFrame", "/a");
    this.ask(11, 3, "object", "/b");
    this.ask(12, 2, "image", "/picture");
    this.ask(13, 9, "subFrame", "/gone");
    this.ask(14, null, "subFrame", "/removed");

    const unknown = [12, 13, 14].map(t => this.loads.endRequest(t, WebViewFrameLoadsTests.FRAMES));
    this.start(2);
    const replaced = this.loads.endRequest(10, WebViewFrameLoadsTests.FRAMES);
    this.ask(15, 2, "subFrame", "/c");
    const own = [15, 11].map(t => this.loads.endRequest(t, WebViewFrameLoadsTests.FRAMES));

    Assert.areEqual("false,false,false,false,true,true", [...unknown, replaced, ...own].join(","));
    Assert.isFalse(this.loads.isLoading(WebViewFrameLoadsTests.FRAMES));
  }

  @TestMethod
  public endsALoadByItsFrameItsDownloadOrTheLossOfItsFrame(): void {
    this.start(1, 2, 3);
    this.ask(10, 2, "subFrame", "/a");

    const answers = [this.loads.end(null), this.loads.end(9), this.loads.end(1), this.loads.end(1), this.loads.noteDownload("https://example.com/b"), this.loads.noteDownload("https://example.com/a")];
    const before = this.loads.isLoading([1, 2, 3]);
    const gone = this.loads.isLoading([1, 2]);
    const isOver = this.loads.endRequest(99, [1, 2]);

    Assert.areEqual("false,false,true,false,false,true", answers.join(","));
    Assert.areEqual("true,false,true,false", [before, gone, isOver, this.loads.isLoading([1, 2, 3])].join(","));
  }

  @TestMethod
  public endsEveryLoadOfADownloadsAddressWithoutItsPageAndCountsOneAgainOnceItsPageComes(): void {
    this.start(1, 2, 3, 4);
    for (const [index, path] of ["/a", "/a", "/a", "/b"].entries())
      this.ask(10 + index, index + 1, "subFrame", path);
    const describe = (): string => [1, 2, 3, 4].map(t => this.loads.isLoading([t])).join(",");

    this.loads.noteDocument(1);
    this.loads.noteDocument(null);
    const isEnded = this.loads.noteDownload("https://example.com/a");
    const during = describe();
    const isEndedAgain = this.loads.noteDownload("https://example.com/a");
    this.loads.noteDocument(3);

    Assert.areEqual("true,false", [isEnded, isEndedAgain].join(","));
    Assert.areEqual("true,false,false,true|true,false,true,true", [during, describe()].join("|"));
  }

  @TestMethod
  public forgetsEveryLoad(): void {
    this.start(1, 2);

    this.loads.clear();

    Assert.isFalse(this.loads.isLoading(WebViewFrameLoadsTests.FRAMES));
  }

  private start(...frames: readonly number[]): void {
    for (const frame of frames)
      this.loads.start(new FakeWebViewFrame(frame));
  }

  private ask(id: number, frame: number | null, resourceType: string, path: string): void {
    const request: IWebViewRequest = { id, url: `https://example.com${path}`, resourceType, ...Object.isNull(frame) ? {} : { frame: new FakeWebViewFrame(frame) } };
    this.loads.noteRequest(request);
  }
}
