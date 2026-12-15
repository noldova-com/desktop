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
import { WebViewFrameCommits } from "../../src/services/web-view-frame-commits.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewFrameCommitsTests {
  private static readonly XHR: IWebViewRequest = { id: 9, url: "https://example.com/a", resourceType: "xhr" };

  private readonly clock: FakeClock = new FakeClock();
  private readonly commits: WebViewFrameCommits = new WebViewFrameCommits((t, signal) => this.clock.waitAsync(t, signal), true);

  @TestMethod
  public async holdsOnlyTheFrameThatMovesUntilItsDocumentOrThePagesIsShownAndSaysItIsntAtABlockingRequestsLimit(): Promise<void> {
    const { clock, commits } = this;

    const still = await this.askAsync(1);
    commits.start(1, WebViewFrameCommitsTests.load(1), [1, 2]);
    commits.start(2, WebViewFrameCommitsTests.load(2), [1, 2]);
    const first = this.askAsync(1);
    const second = this.askAsync(2);
    const other = await this.askAsync(3);
    commits.end(1);
    commits.end(3);
    const shown = await first;
    commits.clear();
    const cleared = await second;
    commits.start(1, WebViewFrameCommitsTests.load(1), [1]);
    const blocking = this.askAsync(1);
    clock.advance(1_000);
    const late = await blocking;
    commits.end(1);

    Assert.areEqual("true,true,true,true,false,true", [still, other, shown, cleared, late, await this.askAsync(1)].join(","));
    Assert.areEqual(0, clock.pending);
  }

  @TestMethod
  public async countsOnlyForTheFrameWhoseLoadEndedAndFindsEachFrameThatLoadsAnAddress(): Promise<void> {
    const { commits } = this;
    for (const frame of [1, 2, 3])
      commits.start(frame, WebViewFrameCommitsTests.load(frame === 3 ? 2 : frame), [1, 2, 3]);
    const settled: string[] = [];
    const asked = [1, 2, 3].map(async t => settled.push(`${t} ${await this.askAsync(t, "image")}`));

    const found = ["1", "2", "4"].map(t => commits.findFrames(`https://example.com/${t}`).join(","));
    commits.endRequest(1);
    this.clock.advance(10_000);
    await asked[0];
    const ended = settled.join(",");
    commits.clear();
    await Promise.all(asked);

    Assert.areEqual("1|2,3|", found.join("|"));
    Assert.areEqual("1 false|1 false,2 true,3 true", [ended, settled.join(",")].join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async letsGoOfAFrameThatIsGoneOnceAnotherMovesAndKeepsOneThatIsStillThereAndUnknown(): Promise<void> {
    const { clock, commits } = this;

    for (const frame of [1, 2]) {
      commits.start(frame, WebViewFrameCommitsTests.load(frame), [1, 2]);
      commits.endRequest(frame);
    }
    clock.advance(10_000);
    const before = [await this.askAsync(1), await this.askAsync(2)];
    commits.start(3, WebViewFrameCommitsTests.load(3), [2, 3]);
    const after = [await this.askAsync(1), await this.askAsync(2)];
    commits.clear();

    Assert.areEqual("false,false,true,false", [...before, ...after].join(","));
    Assert.areEqual(0, clock.pending);
  }

  private static load(id: number): IWebViewRequest {
    return { id, url: `https://example.com/${id}`, resourceType: "subFrame", statusCode: 200 };
  }

  private async askAsync(frame: number, resourceType: string = "xhr"): Promise<boolean> {
    return await this.commits.isShownAsync(frame, { ...WebViewFrameCommitsTests.XHR, resourceType });
  }
}
