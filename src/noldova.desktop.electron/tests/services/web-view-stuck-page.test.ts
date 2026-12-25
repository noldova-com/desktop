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

import { WebViewStuckPage } from "../../src/services/web-view-stuck-page.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewStuckPageTests {
  private static readonly END: string = "Runtime.terminateExecution";

  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(1);
  private readonly page: WebViewStuckPage = new WebViewStuckPage((t, signal) => this.clock.waitAsync(t, signal));
  private isHeld: boolean = true;
  private verdict: boolean | null = null;

  @TestMethod
  public async findsAPageThatHoldsALoadStuckOnlyAfterTwoAndAHalfSecondsWithoutAnAnswer(): Promise<void> {
    this.start(false);

    await this.advanceAsync(2000);
    await this.advanceAsync(499);
    const early = this.verdict;
    await this.advanceAsync(1);

    Assert.isNull(early);
    Assert.isTrue(this.verdict === true);
    Assert.areEqual(1, this.guest.asks);
  }

  @TestMethod
  public async waitsForTheLoadsServerWhilePageDoesNotAnswerAndForHalfASecondAfterTheServerAnswered(): Promise<void> {
    this.isHeld = false;
    this.start(false);
    await this.advanceAsync(2000);
    for (let step = 0; step < 20; step++)
      await this.advanceAsync(500);
    const whileServerIsSlow = this.verdict;
    this.isHeld = true;
    await this.advanceAsync(500);
    const asTheAnswerCame = this.verdict;
    await this.advanceAsync(500);

    Assert.isNull(whileServerIsSlow);
    Assert.isNull(asTheAnswerCame);
    Assert.isTrue(this.verdict === true);
  }

  @TestMethod
  public async asksAPageThatAnswersEveryHalfSecondAndFindsItStuckOnceItStopsAnswering(): Promise<void> {
    this.start(true);
    for (let step = 0; step < 20; step++)
      await this.advanceAsync(500);
    const [asks, healthy] = [this.guest.asks, this.verdict];
    this.guest.onAsk = () => Promise.withResolvers<unknown>().promise;
    for (let step = 0; step < 6; step++)
      await this.advanceAsync(500);

    Assert.areEqual(21, asks);
    Assert.isNull(healthy);
    Assert.isTrue(this.verdict === true);
  }

  @TestMethod
  public async leavesAPageThatAnswersLateOrThatRefusesTheQuestionAlone(): Promise<void> {
    const answer = Promise.withResolvers<unknown>();
    this.guest.onAsk = () => answer.promise;
    this.start(null);
    await this.advanceAsync(2000);
    this.guest.onAsk = () => Promise.reject(new Error("The frame has gone."));
    answer.resolve(0);
    for (let step = 0; step < 10; step++)
      await this.advanceAsync(500);

    Assert.isNull(this.verdict);
    this.page.end();
    await yieldTurn();
    Assert.isTrue(this.verdict === false);
  }

  @TestMethod
  public async stopsAskingOnceTheLoadEndsOrNeverStartsAndForANewerLoad(): Promise<void> {
    this.start(false);
    this.guest.loading = false;
    await this.advanceAsync(2000);
    await this.advanceAsync(500);
    const neverLoaded = this.verdict;
    this.start(true);
    await yieldTurn();
    this.guest.loading = false;
    await this.advanceAsync(500);
    const loaded = this.verdict;
    this.start(false);
    await yieldTurn();
    this.page.end();
    await yieldTurn();
    const ended = this.verdict;
    this.start(false);
    await this.advanceAsync(2000);
    this.page.end();
    await yieldTurn();
    const endedLate = this.verdict;
    const older = this.page.holdsLoadAsync(this.guest, () => true);
    const newer = this.page.holdsLoadAsync(this.guest, () => false);
    const replaced = await older;
    this.page.end();

    Assert.areEqual("false false false false false false", `${neverLoaded} ${loaded} ${ended} ${endedLate} ${replaced} ${await newer}`);
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async endsTheScriptOfAPageThatDoesNotAnswerBeforeItIsLeftAndOfNoOther(): Promise<void> {
    const answered = await this.page.freeAsync(this.guest);
    const untouched = this.guest.debugger.methods().join(",");
    this.guest.onAsk = () => Promise.withResolvers<unknown>().promise;
    const freeing = this.page.freeAsync(this.guest);
    await this.advanceAsync(1999);
    const early = this.guest.debugger.methods().join(",");
    await this.advanceAsync(1);
    const freed = await freeing;
    this.guest.debugger.replies.set(WebViewStuckPageTests.END, () => Promise.withResolvers<unknown>().promise);
    const holding = this.page.freeAsync(this.guest);
    await this.advanceAsync(2000);
    await this.advanceAsync(500);

    Assert.areEqual("false  ", `${answered} ${untouched} ${early}`);
    Assert.areEqual("true true", `${freed} ${await holding}`);
    Assert.areEqual(`${WebViewStuckPageTests.END},${WebViewStuckPageTests.END}`, this.guest.debugger.methods().join(","));
    Assert.areEqual(0, this.clock.pending);
  }

  private start(answers: boolean | null): void {
    this.verdict = null;
    this.guest.loading = true;
    if (!Object.isNull(answers))
      this.guest.onAsk = () => answers ? Promise.resolve(0) : Promise.withResolvers<unknown>().promise;
    void this.page.holdsLoadAsync(this.guest, () => this.isHeld).then(t => {
      this.verdict = t;
    });
  }

  private async advanceAsync(milliseconds: number): Promise<void> {
    await yieldTurn();
    this.clock.advance(milliseconds);
    await yieldTurn();
  }
}
