/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewCommit } from "../../src/services/web-view-commit.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewCommitTests {
  private static readonly PAGE: IWebViewRequest = { id: 1, url: "https://example.com/", resourceType: "mainFrame", statusCode: 200 };
  private static readonly IMAGE: IWebViewRequest = { id: 8, url: "https://example.com/a.png", resourceType: "image" };
  private static readonly XHR: IWebViewRequest = { id: 9, url: "https://example.com/a", resourceType: "xhr" };

  private readonly clock: FakeClock = new FakeClock();
  private readonly commit: WebViewCommit = new WebViewCommit((t, signal) => this.clock.waitAsync(t, signal), true);
  private readonly settled: string[] = [];

  @TestMethod
  public async holdsWhoAsksForAsLongAsThePageTakesToShowAlsoWhenAnotherLoadReplacesIt(): Promise<void> {
    this.ask("before");
    const before = await this.readAsync();
    this.commit.start(WebViewCommitTests.PAGE);
    this.ask("first");
    this.clock.advance(60_000);
    this.commit.start({ ...WebViewCommitTests.PAGE, id: 2 });
    this.ask("second");
    this.clock.advance(60_000);
    const held = await this.readAsync();
    this.commit.end();
    const shown = await this.readAsync();
    this.ask("after");

    Assert.areEqual(["before true", String.empty, "first true,second true", "after true"].join("|"), [before, held, shown, await this.readAsync()].join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async letsGoAfterASecondOnlyOfARequestThatCanBlockItsPage(): Promise<void> {
    this.commit.start(WebViewCommitTests.PAGE);
    this.ask("image");
    this.ask("blocking", WebViewCommitTests.XHR);
    this.clock.advance(999);
    const early = await this.readAsync();
    this.clock.advance(1);
    const late = await this.readAsync();
    this.ask("in time", WebViewCommitTests.XHR);
    this.clock.advance(999);
    this.commit.end();
    const shown = await this.readAsync();

    Assert.areEqual([String.empty, "blocking false", "image true,in time true"].join("|"), [early, late, shown].join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public countsOnlyFromTheEndOfItsOwnLoadAndFindsThatLoadByItsAddressUntilItEnds(): void {
    const before = this.commit.findLoad("https://example.com/");
    this.commit.start(WebViewCommitTests.PAGE);
    this.commit.endRequest(2);
    const other = this.clock.pending;
    this.commit.endRequest(1);
    const own = this.clock.pending;
    const found = [this.commit.findLoad("https://example.com/"), this.commit.findLoad("https://example.com/other")];
    this.commit.end();

    Assert.areEqual("null|0|1|1,null|null|0",
      [String(before), other, own, found.map(String).join(","), String(this.commit.findLoad("https://example.com/")), this.clock.pending].join("|"));
  }

  @TestMethod
  public async saysThePageIsUnknownTenSecondsAfterAnAnswerWhenItsSessionNeverReportsARequestsEnd(): Promise<void> {
    const commit = new WebViewCommit((t, signal) => this.clock.waitAsync(t, signal), false);
    commit.start(WebViewCommitTests.PAGE);
    void commit.isShownAsync(WebViewCommitTests.IMAGE).then(isShown => this.settled.push(`image ${isShown}`));
    this.clock.advance(9_999);
    const early = await this.readAsync();
    this.clock.advance(1);

    Assert.areEqual("|image false", [early, await this.readAsync()].join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async saysThePageIsUnknownTenSecondsAfterAnAnswerThatEndedWithoutOneUntilTheEngineReportsOne(): Promise<void> {
    this.commit.start(WebViewCommitTests.PAGE);
    this.commit.endRequest(1);
    this.ask("waiting");
    this.clock.advance(9_999);
    const early = await this.readAsync();
    this.clock.advance(1);
    const late = await this.readAsync();
    this.ask("unknown");
    const unknown = await this.readAsync();
    this.commit.end();
    this.ask("reported");
    const reported = await this.readAsync();
    this.commit.start(WebViewCommitTests.PAGE);
    this.commit.endRequest(1);
    this.commit.end();
    this.clock.advance(10_000);
    this.ask("shown in time");

    Assert.areEqual([String.empty, "waiting false", "unknown false", "reported true", "shown in time true"].join("|"), [early, late, unknown, reported, await this.readAsync()].join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  private ask(name: string, request: IWebViewRequest = WebViewCommitTests.IMAGE): void {
    void this.commit.isShownAsync(request).then(isShown => this.settled.push(`${name} ${isShown}`));
  }

  private async readAsync(): Promise<string> {
    await yieldTurn();
    return this.settled.splice(0).join(",");
  }
}
