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

import { WebViewFocusHold } from "../../src/services/web-view-focus-hold.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFocusHoldTests {
  private static readonly EMULATION: string = "Emulation.setFocusEmulationEnabled";

  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(1);
  private readonly focus: WebViewFocusHold = new WebViewFocusHold((t, signal) => this.clock.waitAsync(t, signal));

  @TestMethod
  public async letsALoadGoAtOnceWithNoHoldAndOtherwiseOnceThePageAnsweredThatItEnded(): Promise<void> {
    await this.focus.endForLoadAsync(this.guest);
    const withoutHold = this.read();
    this.focus.noteStop(this.guest);
    await this.focus.holdAsync(this.guest);
    const answer = this.holdAnswers();
    let gone = 0;
    const first = this.focus.endForLoadAsync(this.guest).then(() => gone += 1);
    const second = this.focus.endForLoadAsync(this.guest).then(() => gone += 1);
    await yieldTurn();
    const beforeAnswer = gone;
    answer();
    await Promise.all([first, second]);

    Assert.areEqual(String.empty, withoutHold);
    Assert.areEqual("0 2", `${beforeAnswer} ${gone}`);
    Assert.areEqual("true,false", this.read());
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async letsALoadGoAfterAQuarterOfASecondWhenThePageDoesNotAnswer(): Promise<void> {
    await this.focus.holdAsync(this.guest);
    this.holdAnswers();
    let isGone = false;
    const going = this.focus.endForLoadAsync(this.guest).then(() => {
      isGone = true;
    });
    this.clock.advance(249);
    await yieldTurn();
    const early = isGone;
    this.clock.advance(1);
    await going;

    Assert.areEqual("false true", `${early} ${isGone}`);
  }

  @TestMethod
  public async holdsForACallDuringALoadOnlyOnceTheLoadAskedForLastIsShown(): Promise<void> {
    this.focus.noteStart(this.guest);
    this.focus.noteLoader("earlier");
    this.focus.want();
    this.focus.noteStart(this.guest);
    this.focus.noteLoader("last");
    this.focus.noteShown(this.guest, "earlier");
    const onEarlier = `${this.read()} ${this.focus.isOpen}`;
    this.focus.noteShown(this.guest, "last");
    const onLast = `${this.read()} ${this.focus.isOpen}`;
    this.focus.want();
    this.focus.noteShown(this.guest, "last");

    Assert.areEqual(" false", onEarlier);
    Assert.areEqual("true false", onLast);
    Assert.areEqual("true", this.read());
  }

  @TestMethod
  public async endsALoadWhoseNameIsUnknownWithTheNextPageShownAndAnyLoadOnceThePageStoppedOrIsGone(): Promise<void> {
    const states: string[] = [];
    this.focus.noteStart(this.guest);
    this.focus.noteShown(this.guest, undefined);
    states.push(String(this.focus.isOpen));
    this.focus.noteStart(this.guest);
    this.focus.noteLoader("1");
    this.guest.loading = true;
    this.focus.noteStop(this.guest);
    states.push(String(this.focus.isOpen));
    this.guest.loading = false;
    this.focus.noteStop(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteStart(this.guest);
    this.guest.loading = true;
    this.guest.destroyed = true;
    this.focus.noteStop(this.guest);
    states.push(String(this.focus.isOpen));

    Assert.areEqual("true,false,true,true", states.join(","));
  }

  @TestMethod
  public async endsTheHostsLoadWithAMoveWithinThePageThatStillLoadsButNoLoadToAnotherDocument(): Promise<void> {
    const states: string[] = [];
    this.guest.loading = true;
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteMove(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteStart(this.guest);
    this.focus.noteLoader("1");
    this.focus.noteMove(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteShown(this.guest, "1");
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteMove(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteStart(this.guest);
    this.guest.loading = false;
    this.focus.noteStop(this.guest);
    this.guest.loading = true;
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteMove(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteStart(this.guest);
    this.focus.reset();
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteMove(this.guest);
    states.push(String(this.focus.isOpen));

    Assert.areEqual("true,false,true,true,true", states.join(","));
  }

  @TestMethod
  public async endsARefusedLoadOfAPageThatStillLoadsOnlyWhenNoOtherLoadWasUnderWay(): Promise<void> {
    const states: string[] = [];
    this.guest.loading = true;
    this.focus.noteStart(this.guest);
    this.focus.noteRefused(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteStart(this.guest);
    this.focus.want();
    this.focus.noteRefused(this.guest);
    states.push(`${this.focus.isOpen} ${this.read()}`);
    this.focus.noteStart(this.guest);
    this.focus.noteStart(this.guest);
    this.focus.noteRefused(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteShown(this.guest, undefined);
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteStart(this.guest);
    this.focus.noteRefused(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteShown(this.guest, undefined);
    this.focus.noteStart(this.guest);
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteRefused(this.guest);
    states.push(String(this.focus.isOpen));
    this.focus.noteShown(this.guest, undefined);
    this.focus.noteStart(this.guest);
    this.focus.noteRefused(this.guest);
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteMove(this.guest);
    states.push(String(this.focus.isOpen));

    Assert.areEqual("true,false true,false,false,false,true", states.join(","));
  }

  @TestMethod
  public async keepsTheHoldOffWhileALoadWaitsForItsEndEvenWhenAnEarlierPageIsShownMeanwhile(): Promise<void> {
    await this.focus.holdAsync(this.guest);
    const answer = this.holdAnswers();
    const going = this.focus.endForLoadAsync(this.guest);
    this.focus.want();
    this.focus.noteShown(this.guest, "earlier");
    this.focus.noteStop(this.guest);
    const meanwhile = `${this.read()} ${this.focus.isOpen}`;
    answer();
    await going;
    this.focus.noteStop(this.guest);

    Assert.areEqual("true,false false", meanwhile);
    Assert.areEqual("true,false,true", this.read());
  }

  @TestMethod
  public async forgetsACallThatWantedTheHoldOnAReleaseAndOnALoadOfTheHosts(): Promise<void> {
    this.focus.noteStart(this.guest);
    this.focus.want();
    this.focus.release(this.guest);
    this.focus.noteStop(this.guest);
    const afterRelease = this.read();
    this.focus.noteStart(this.guest);
    this.focus.want();
    await this.focus.endForLoadAsync(this.guest);
    this.focus.noteStop(this.guest);

    Assert.areEqual("|", `${afterRelease}|${this.read()}`);
  }

  @TestMethod
  public async opensAgainAfterARefusedHoldButKeepsANewerOneAndANewPagesState(): Promise<void> {
    const failure = Promise.withResolvers<unknown>();
    this.guest.debugger.replies.set(WebViewFocusHoldTests.EMULATION, () => failure.promise);
    const refused = this.focus.holdAsync(this.guest);
    this.focus.reset();
    this.guest.debugger.replies.delete(WebViewFocusHoldTests.EMULATION);
    await this.focus.holdAsync(this.guest);
    failure.reject(new Error("The page is gone."));
    await refused;
    const newer = this.focus.isOpen;
    this.focus.reset();
    this.guest.debugger.replies.set(WebViewFocusHoldTests.EMULATION, () => Promise.reject(new Error("Not supported.")));
    await this.focus.holdAsync(this.guest);

    Assert.areEqual("false true", `${newer} ${this.focus.isOpen}`);
  }

  @TestMethod
  public async keepsTheNewPagesEndWhenTheOldPagesEndAnswersLate(): Promise<void> {
    await this.focus.holdAsync(this.guest);
    const answerOld = this.holdAnswers();
    const old = this.focus.endForLoadAsync(this.guest);
    this.focus.reset();
    this.guest.debugger.replies.delete(WebViewFocusHoldTests.EMULATION);
    await this.focus.holdAsync(this.guest);
    const answerNew = this.holdAnswers();
    let isGone = false;
    const going = this.focus.endForLoadAsync(this.guest).then(() => {
      isGone = true;
    });
    answerOld();
    await old;
    const late = this.focus.endForLoadAsync(this.guest);
    await yieldTurn();
    const beforeNew = isGone;
    answerNew();
    await Promise.all([going, late]);

    Assert.areEqual("false true", `${beforeNew} ${isGone}`);
  }

  private holdAnswers(): () => void {
    const answer = Promise.withResolvers<unknown>();
    this.guest.debugger.replies.set(WebViewFocusHoldTests.EMULATION, () => answer.promise);
    return () => answer.resolve({});
  }

  private read(): string {
    return this.guest.debugger.sent.map(t => String(Reflect.get(t.params, "enabled"))).join(",");
  }
}
