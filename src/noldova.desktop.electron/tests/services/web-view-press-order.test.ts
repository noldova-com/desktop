/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import type { IWebViewInput, IWebViewMouseEvent, IWebViewPointerEvent } from "@noldova/desktop.electron";

import { FakePressTarget } from "../fixtures/fake-press-target.fixture.js";
import { WebViewAgentTurn } from "../../src/models/web-view-agent-turn.js";
import { WebViewPressOrder } from "../../src/services/web-view-press-order.js";

@TestClass
export class WebViewPressOrderTests {
  private readonly limits: PromiseWithResolvers<void>[] = [];
  private readonly answers: PromiseWithResolvers<unknown>[] = [];
  private readonly sent: string[] = [];
  private readonly turns: string[] = [];
  private readonly view: FakePressTarget = new FakePressTarget(7, this.sent);
  private readonly order: WebViewPressOrder = new WebViewPressOrder((milliseconds, signal) => {
    if (milliseconds === 0)
      return Promise.resolve();
    const limit = Promise.withResolvers<void>();
    signal.addEventListener("abort", () => limit.reject(new Error("The wait ended.")));
    this.limits.push(limit);
    return limit.promise;
  });

  @TestMethod
  public async sendsAClickInOrderThoughThePageGotItsReleaseFirst(): Promise<void> {
    this.window("mouseDown");
    const isHeld = this.hold("mouseUp");
    this.relay("mouseDown");
    await this.settleAsync();

    Assert.areEqual("true|mouseDown 10,20 left 1 shift,mouseUp 10,20 left 1 shift", [isHeld, this.sent.join(",")].join("|"));
  }

  @TestMethod
  public async sendsADoubleClickInOrderWhenTheWindowGotBothPressesAndThePageBothReleases(): Promise<void> {
    this.window("mouseDown", 1);
    this.hold("mouseUp", 1);
    this.window("mouseDown", 2);
    this.hold("mouseUp", 2);
    this.relay("mouseDown", 1);
    await this.settleAsync();
    const first = this.sent.length;
    this.relay("mouseDown", 2);
    await this.settleAsync();

    Assert.areEqual("2|mouseDown 1,mouseUp 1,mouseDown 2,mouseUp 2", [first, this.sent.map(t => `${t.split(" ")[0]} ${t.split(" ")[3]}`).join(",")].join("|"));
  }

  @TestMethod
  public async sendsADragsMovesAfterItsPressWithTheButtonHeldAndWhatFollowsAfterThem(): Promise<void> {
    this.window("mouseDown");
    const held = [this.hold("mouseMove", 0, "none"), this.hold("mouseMove", 0, "left", 30), this.hold("mouseUp", 1, "left", 40), this.hold("mouseMove", 0, "none", 50), this.hold("mouseEnter")];
    this.relay("mouseDown");
    await this.settleAsync();
    const isHeldAfter = this.hold("mouseMove");

    Assert.areEqual("false,true,true,true,false,false|mouseDown 10,20 left 1 shift,mouseMove 30,20 left 0 shift+leftbuttondown,mouseUp 40,20 left 1 shift,mouseMove 50,20 left 0 shift",
      [[...held, isHeldAfter].join(","), this.sent.join(",")].join("|"));
  }

  @TestMethod
  public async sendsHeldInputAloneOnceTheWindowSaysThePressWasntForAView(): Promise<void> {
    this.window("mouseDown", 1, "right");
    this.hold("mouseDown", 1, "right");
    this.hold("mouseUp", 1, "right");
    this.window("mouseUp", 1, "right");
    this.hold("mouseMove", 0, "middle");
    await this.answerAsync(1);
    const early = this.sent.length;
    await this.answerAsync(0);

    Assert.areEqual("0|mouseDown 10,20 right 1 ,mouseUp 10,20 right 1 ,mouseMove 10,20 middle 0 middlebuttondown", [early, this.sent.join(",")].join("|"));
  }

  @TestMethod
  public async waitsForNoAnswerForeverAndDropsWhatItThenHasNoPlaceForThoughItKnewOneForAnEarlierPress(): Promise<void> {
    this.window("mouseDown");
    this.hold("mouseUp");
    this.relay("mouseDown");
    await this.settleAsync();
    this.window("mouseDown");
    this.hold("mouseDown");
    this.hold("mouseUp");
    this.limits.at(-1)?.resolve();
    await this.settleAsync();
    this.window("mouseDown");
    this.hold("mouseUp");
    await this.answerAsync(1);
    this.answers.at(2)?.reject(new Error("The window is gone."));
    await this.settleAsync();
    const isHeldAfter = this.hold("mouseUp");
    this.relay("mouseDown");

    Assert.areEqual("false|mouseDown 10,20 left 1 shift,mouseUp 10,20 left 1 shift,mouseDown 10,20 left 1 shift", [isHeldAfter, this.sent.join(",")].join("|"));
  }

  @TestMethod
  @TestData("held", 0)
  @TestData("live", 0)
  @TestData("none", 1)
  public async dropsAPressTheWindowSendsOnAfterItsTimeUnlessItsReleaseIsStillToCome(release: string, expected: number): Promise<void> {
    this.window("mouseDown", 1, "right");
    this.window("mouseDown");
    if (release === "held")
      this.hold("mouseUp");
    this.limits.forEach(t => t.resolve());
    await this.settleAsync();
    if (release === "live")
      this.hold("mouseUp");
    this.relay("mouseDown");

    Assert.areEqual(expected, this.sent.length);
  }

  @TestMethod
  public async dropsAPressThatWaitsBehindAnotherWithItsReleaseOnceItsViewForgetsThem(): Promise<void> {
    this.window("mouseUp", 1, "right");
    this.window("mouseDown");
    this.relay("mouseDown");
    this.hold("mouseUp");
    this.order.forget(this.view);
    this.order.hold(new FakePressTarget(8, this.sent), WebViewPressOrderTests.input("mouseUp", 1, "left", 60));
    await this.answerAsync(0);

    Assert.areEqual("mouseUp 60,20 left 1 ", this.sent.join(","));
  }

  @TestMethod
  public async givesThePageTheReleaseOfAPressOfItsOwnWhereItWasMadeWhenTheWindowDoesntAnswer(): Promise<void> {
    this.window("mouseDown", 1, "right");
    this.hold("mouseMove", 0);
    this.hold("mouseUp");
    this.order.forget(this.view);
    this.limits.at(0)?.resolve();
    await this.settleAsync();

    Assert.areEqual("mouseUp 10,20 left 1 ", this.sent.join(","));
  }

  @TestMethod
  public async dropsAPressWithAReleaseThatCameWhileThePressWaitedBehindAnother(): Promise<void> {
    this.window("mouseUp", 1, "right");
    this.window("mouseDown");
    this.relay("mouseDown");
    this.order.hold(new FakePressTarget(8, this.sent), WebViewPressOrderTests.input("mouseUp", 1, "left", 60));
    this.hold("mouseUp");
    this.order.forget(this.view);
    await this.answerAsync(0);

    Assert.areEqual("mouseUp 60,20 left 1 ", this.sent.join(","));
  }

  @TestMethod
  public async letsAClickOnAnotherViewWaitForTheAnswerThatSaysWhereThatViewIs(): Promise<void> {
    const other = new FakePressTarget(8, this.sent);
    this.window("mouseDown", 1, "right");
    this.order.hold(other, WebViewPressOrderTests.input("mouseDown", 1, "left", 60));
    this.order.hold(other, WebViewPressOrderTests.input("mouseUp", 1, "left", 60));
    this.window("mouseDown");
    this.hold("mouseUp");
    this.relay("mouseDown");
    const early = this.sent.length;
    await this.answerAsync(0, [{ id: 8, x: 110, y: 200 }]);

    Assert.areEqual("0|mouseDown 50,20 left 1 ,mouseDown 10,20 left 1 shift,mouseUp 50,20 left 1 shift,mouseUp 10,20 left 1 shift", [early, this.sent.join(",")].join("|"));
  }

  @TestMethod
  @TestData("back")
  @TestData("forward")
  public leavesAButtonToThePageThatItCouldntSendOnAsItWasAndAnInputWithoutAPlaceOnTheScreen(button: string): void {
    this.window("mouseDown");
    const held = [this.hold("mouseUp"), this.hold("mouseDown", 1, button), this.hold("mouseUp", 1, button), this.hold("mouseMove", 0, button),
      this.order.hold(this.view, { type: "mouseUp", button: "left", clickCount: 1, x: 10, y: 20 }), this.order.hold(this.view, { type: "mouseUp", button: "left", clickCount: 1, x: 10, y: 20, globalX: 510 })];

    Assert.areEqual("true,false,false,false,false,false", held.join(","));
  }

  @TestMethod
  public async sendsHeldInputWithTheKeysThatWereDownAsThePersonMadeIt(): Promise<void> {
    this.key("keyDown", "Control");
    this.key("keyDown", "Control", ["control"]);
    this.window("mouseDown", 1, "right");
    this.hold("mouseDown");
    this.hold("mouseUp");
    this.key("keyDown", "a", ["control", "shift"]);
    this.hold("mouseMove", 0, "left");
    this.key("keyUp", "Control", ["control"]);
    this.hold("mouseMove", 0, "none");
    this.key("keyDown", "Meta");
    this.order.forgetKeys();
    this.hold("mouseUp", 2);
    await this.answerAsync(0);

    Assert.areEqual("mouseDown 10,20 left 1 control,mouseUp 10,20 left 1 control,mouseMove 10,20 left 0 shift+control+leftbuttondown,mouseMove 10,20 left 0 ,mouseUp 10,20 left 2 ",
      this.sent.join(","));
  }

  @TestMethod
  public async takesTheKeysOfThePressTheWindowSentOnUntilTheyChange(): Promise<void> {
    this.window("mouseDown");
    this.hold("mouseMove", 0, "left");
    this.key("keyDown", "Alt");
    this.hold("mouseUp");
    this.relay("mouseDown");
    await this.settleAsync();

    Assert.areEqual("mouseDown 10,20 left 1 shift,mouseMove 10,20 left 0 shift+leftbuttondown,mouseUp 10,20 left 1 alt", this.sent.join(","));
  }

  @TestMethod
  public async sendsInputHeldInAFrameToItsPlaceInThePage(): Promise<void> {
    this.window("mouseDown");
    this.holdInFrame(this.view);
    this.relay("mouseDown");
    await this.settleAsync();
    this.window("mouseDown");
    this.holdInFrame(this.view);
    await this.answerAsync(1, [{ id: 7, x: 90, y: 180 }]);
    const unattached = new FakePressTarget(null, this.sent);
    this.window("mouseDown");
    this.holdInFrame(unattached);
    this.order.relay(unattached, WebViewPressOrderTests.press("mouseDown", 1));
    await this.settleAsync();
    this.window("mouseDown");
    this.holdInFrame(this.view);
    await this.answerAsync(3, "none");

    Assert.areEqual("mouseDown 10,20,mouseUp 15,65,mouseUp 25,85,mouseDown 10,20,mouseUp 15,65", this.sent.map(t => t.split(" ").slice(0, 2).join(" ")).join(","));
  }

  @TestMethod
  public async dropsWhatWaitsForAViewThatIsGoneOrInAClosedWindowAndKeepsAnothersOrder(): Promise<void> {
    const other = new FakePressTarget(8, this.sent);
    this.window("mouseDown");
    this.hold("mouseUp");
    this.order.hold(other, WebViewPressOrderTests.input("mouseUp", 1, "left", 60));
    this.order.forget(this.view);
    await this.answerAsync(0);
    this.window("mouseDown");
    this.hold("mouseUp");
    this.order.clear();
    await this.answerAsync(1);

    Assert.areEqual("mouseUp 60,20 left 1 ", this.sent.join(","));
  }

  @TestMethod
  @TestData("ended")
  @TestData("failed")
  @TestData("unanswered")
  public async holdsWhatFollowsInAViewUntilWhatItSentThereHasGoneInAndNothingInAnotherView(end: string): Promise<void> {
    const ending = Promise.withResolvers<void>();
    this.view.ending = ending.promise;
    this.window("mouseDown");
    this.hold("mouseUp");
    this.relay("mouseDown");
    const alone = this.sent.length;
    this.view.sources[0]?.takes(WebViewPressOrderTests.input("mouseDown", 1, "left", 10));
    await this.settleAsync();
    const held = [this.hold("mouseDown", 1, "left", 30), this.hold("mouseUp", 1, "left", 30),
      this.order.hold(new FakePressTarget(8, this.sent), WebViewPressOrderTests.input("mouseUp", 1, "left", 60))];
    this.view.sources[1]?.takes(WebViewPressOrderTests.input("mouseUp", 1, "left", 10));
    this.window("mouseUp", 1, "right");
    await this.answerAsync(1);
    const early = this.sent.length;
    this.view.sources[2]?.takes(WebViewPressOrderTests.input("mouseDown", 1, "left", 30));
    if (end === "ended")
      ending.resolve();
    else if (end === "failed")
      ending.reject(new Error("The page is gone."));
    else
      await this.elapseAsync();
    await this.elapseAsync();
    const isHeldAfter = this.hold("mouseUp");

    Assert.areEqual("true,true,false|1,3|mouseDown 10,mouseUp 10,mouseDown 30,mouseUp 30|false",
      [held.join(","), `${alone},${early}`, this.sent.map(t => t.split(",")[0]).join(","), isHeldAfter].join("|"));
  }

  @TestMethod
  @TestData("ended")
  @TestData("unanswered")
  public async letsWhatFollowsGoStraightToThePageOnceNothingLacksItsReportAndSendsNothingOnALateAnswer(end: string): Promise<void> {
    const ending = Promise.withResolvers<void>();
    this.view.ending = ending.promise;
    this.window("mouseDown");
    const held = [this.hold("mouseMove", 0, "left", 20)];
    this.relay("mouseDown");
    this.view.sources[0]?.takes(WebViewPressOrderTests.input("mouseDown", 1, "left", 10));
    await this.settleAsync();
    held.push(this.hold("mouseMove", 0, "left", 30));
    this.view.sources[1]?.takes(WebViewPressOrderTests.input("mouseMove", 0, "left", 20));
    await this.settleAsync();
    this.view.sources[2]?.takes(WebViewPressOrderTests.input("mouseMove", 0, "left", 30));
    held.push(this.hold("mouseMove", 0, "left", 40), this.hold("mouseUp", 1, "left", 40));
    if (end === "ended")
      ending.resolve();
    else
      await this.elapseAsync();
    await this.settleAsync();
    held.push(this.hold("mouseDown", 1, "left", 40));

    Assert.areEqual("true,true,false,false,false|mouseDown 10,mouseMove 20,mouseMove 30", [held.join(","), this.sent.map(t => t.split(",")[0]).join(",")].join("|"));
  }

  @TestMethod
  @TestData("relayed", 10, "mouseDown,mouseUp")
  @TestData("relayed", 50, "mouseDown")
  @TestData("held", 10, "mouseDown,mouseUp")
  @TestData("held", 50, "mouseDown")
  public async dropsAReleaseThatCameWhileItsPressWasOnItsWayWhenThePressCameToAnotherPoint(press: string, x: number, expected: string): Promise<void> {
    const ending = Promise.withResolvers<void>();
    this.view.ending = ending.promise;
    this.window("mouseDown", 1, press === "held" ? "right" : "left");
    if (press === "held")
      this.hold("mouseDown");
    else
      this.hold("mouseMove", 0);
    if (press === "held")
      await this.answerAsync(0);
    else
      this.relay("mouseDown");
    this.hold("mouseUp");
    this.view.sources[0]?.takes(WebViewPressOrderTests.input("mouseDown", 1, "left", x));
    ending.resolve();
    await this.settleAsync();

    Assert.areEqual(expected, this.sent.map(t => t.split(" ")[0]).filter(t => t !== "mouseMove").join(","));
  }

  @TestMethod
  @TestData("window's", "none", "mouseDown 10,mouseDown 10,mouseUp 10")
  @TestData("window's", "own", "mouseDown 10,mouseDown 5,mouseUp 10")
  @TestData("held", "none", "mouseDown 10")
  public async takesWhatCameInTheMeantimeForTheReportOfWhatItSentOnlyWhenThatHadNoneAndSendsItOnceMoreAtMost(press: string, report: string, expected: string): Promise<void> {
    const ending = Promise.withResolvers<void>();
    this.view.ending = ending.promise;
    this.window("mouseDown", 1, press === "held" ? "right" : "left");
    if (press === "held") {
      this.hold("mouseDown");
      await this.answerAsync(0);
    }
    else
      this.relay("mouseDown");
    const held = [this.order.hold(this.view, { ...WebViewPressOrderTests.input("mouseDown", 1, "left", 5), globalX: 505 }),
      this.order.hold(this.view, { ...WebViewPressOrderTests.input("mouseUp", 1, "left", 5), globalX: 510 })];
    if (report === "own")
      this.view.sources[0]?.takes(WebViewPressOrderTests.input("mouseDown", 1, "left", 10));
    ending.resolve();
    await this.settleAsync();
    const second = this.view.sources[1];
    const isTold = second?.hasPlace === false && second.isReportedAt(WebViewPressOrderTests.input("mouseDown", 1, "left", 400));

    Assert.areEqual(`true,true|${press !== "held" && report === "none"}|${expected}`,
      [held.join(","), isTold, this.sent.map(t => t.split(",")[0]).join(",")].join("|"));
  }

  @TestMethod
  public async letsAnAgentsInputTakeItsTurnOnceNothingWaitsInItsView(): Promise<void> {
    const other = new FakePressTarget(8, this.sent);
    const ending = Promise.withResolvers<void>();
    this.view.ending = ending.promise;
    this.turn(this.view, "free");
    this.window("mouseDown", 1, "right");
    this.hold("mouseDown");
    this.turn(this.view, "mine");
    this.turn(other, "others");
    this.hold("mouseUp");
    await this.answerAsync(0);
    this.turn(other, "later");
    const early = this.turns.join(",");
    ending.resolve();
    await this.settleAsync();

    Assert.areEqual("free,others,later|free,others,later,mine|mouseDown,mouseUp", [early, this.turns.join(","), this.sent.map(t => t.split(" ")[0]).join(",")].join("|"));
  }

  @TestMethod
  public async sendsOnOnlyTheMovesOfAPassedPressEachOnceInTheViewThatGotIt(): Promise<void> {
    const other = new FakePressTarget(8, this.sent);
    this.relayMove(510);
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    this.pass("mouseMove", 530);
    this.relayMove(530);
    this.relayPassed();
    await this.answerAsync(0);
    this.relayMove(530, "right");
    this.relayMove(560);
    this.relayMove(530, "left", other);
    const refused = this.sent.splice(0).length;
    this.relayMove(531);
    this.relayMove(530);
    this.pass("mouseMove", 540);
    this.pass("mouseMove", 550);
    this.relayMove(550);
    this.relayMove(540);
    this.pass("mouseUp", 550);
    this.pass("mouseMove", 570);
    this.relay("mouseUp");
    this.relayMove(570);

    Assert.areEqual("1|mouseMove 30,20 left 1 alt+leftbuttondown,mouseMove 50,20 left 1 alt+leftbuttondown,mouseUp 10,20 left 1 shift", [refused, this.sent.join(",")].join("|"));
  }

  @TestMethod
  @TestData("another place", 400, 1)
  @TestData("another button", 510, 1)
  @TestData("another count", 510, 1)
  @TestData("sent on without its place", 510, 1)
  @TestData("sent on after its time", 510, 1)
  @TestData("forgotten", 510, 1)
  @TestData("forgotten before", 510, 0)
  @TestData("cleared", 510, 1)
  public async sendsNoMoveOnForAPressThatIsNotThePassedOneOrThatThePageDidNotGet(reason: string, x: number, downs: number): Promise<void> {
    this.window("mouseDown");
    this.pass("mouseDown", x, reason === "another button" ? "right" : "left");
    this.pass("mouseMove", 530);
    if (reason === "forgotten before")
      this.order.forget(this.view);
    else if (reason === "sent on after its time")
      await this.elapseAsync();
    if (reason === "sent on without its place")
      this.relay("mouseDown");
    else
      this.relayPassed(reason === "another count" ? 2 : 1);
    const early = this.sent.length;
    await this.answerAsync(0);
    if (reason === "forgotten")
      this.order.forget(this.view);
    else if (reason === "cleared")
      this.order.clear();
    this.relayMove(530);
    this.relayMove(530, "right");
    await this.settleAsync();

    Assert.areEqual(`${downs},${downs}`, [early, this.sent.length].join(","));
  }

  @TestMethod
  public async sendsAQueuedMoveOfAPassedPressAfterThePressWithTheKeysAndButtonsItHadAndByItsPlaceInTheWindowWhenTheScreensIsUnknown(): Promise<void> {
    this.window("mouseUp", 1, "right");
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    this.order.notePassed({ type: "mouseMove", x: 530, y: 620, button: "left", clickCount: 1, modifiers: ["alt", "leftbuttondown"] });
    this.key("keyDown", "Control", ["control"]);
    this.relayPassed();
    this.relayMove(530);
    const waiting = this.sent.length;
    await this.answerAsync(0);
    await this.answerAsync(1);

    Assert.areEqual("0|mouseDown 10,20 left 1 shift,mouseMove 30,20 left 1 alt+leftbuttondown", [waiting, this.sent.join(",")].join("|"));
  }

  @TestMethod
  public async sendsTheMovesOfAPassedPressTheWindowAnsweredForBeforeItSentItOn(): Promise<void> {
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    await this.answerAsync(0);
    this.relayPassed();
    this.pass("mouseMove", 530);
    this.relayMove(530);
    await this.elapseAsync();
    this.pass("mouseMove", 540);
    this.relayMove(540);

    Assert.areEqual("mouseDown 10,20,mouseMove 30,20,mouseMove 40,20", this.sent.map(t => t.split(" ").slice(0, 2).join(" ")).join(","));
  }

  @TestMethod
  public async takesAPressTheWindowCountedNoClicksForAsASingleOne(): Promise<void> {
    this.order.noteWindow({ type: "mouseDown", button: "left", x: 110, y: 220, globalX: 510, globalY: 620 }, () => Promise.resolve([{ id: 7, x: 100, y: 200 }]));
    this.pass("mouseDown", 510);
    this.pass("mouseMove", 530);
    this.relayPassed();
    this.relayMove(530);
    await this.settleAsync();

    Assert.areEqual("mouseDown 10,20,mouseMove 30,20", this.sent.map(t => t.split(" ").slice(0, 2).join(" ")).join(","));
  }

  @TestMethod
  public async keepsTheMovesOfTwoHeldButtonsApartAndTakesNoneOfAButtonAfterItCameUp(): Promise<void> {
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    this.relayPassed();
    this.window("mouseDown", 1, "right");
    this.pass("mouseDown", 510, "right");
    this.relayPassed(1, "right");
    this.pass("mouseMove", 530, "right");
    this.pass("mouseUp", 530, "right");
    this.pass("mouseMove", 540);
    await this.answerAsync(0);
    await this.answerAsync(1);
    this.sent.splice(0);
    this.relayMove(530, "right");
    this.relayMove(540, "right");
    this.relayMove(540);

    Assert.areEqual("mouseMove 30,20 right,mouseMove 40,20 left", this.sent.map(t => t.split(" ").slice(0, 3).join(" ")).join(","));
  }

  @TestMethod
  @TestData(0, false, "mouseDown,mouseUp,mouseDown,mouseMove")
  @TestData(1, false, "mouseDown,mouseUp,mouseDown,mouseMove")
  @TestData(2, false, "mouseDown,mouseUp,mouseDown,mouseMove")
  @TestData(3, false, "mouseDown,mouseUp,mouseDown,mouseMove")
  @TestData(1, true, "mouseDown,mouseUp,mouseDown")
  @TestData(3, true, "mouseDown,mouseUp,mouseDown")
  public async keepsTwoAlikePressesInOrderAndGivesTheSecondOnlyItsOwnMovesHoweverManyAnswersComeFirst(early: number, hasMoves: boolean, expected: string): Promise<void> {
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    if (hasMoves)
      this.pass("mouseMove", 530);
    this.pass("mouseUp", 510);
    this.window("mouseUp");
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    this.pass("mouseMove", 530);
    for (let index = 0; index < early; index += 1)
      await this.answerAsync(index);
    this.relayPassed();
    this.relayMove(530);
    this.relay("mouseUp");
    await this.settleAsync();
    this.relayPassed();
    this.relayMove(530);
    for (const index of [0, 1, 2])
      await this.answerAsync(index);

    Assert.areEqual(expected, this.sent.map(t => t.split(" ")[0]).join(","));
  }

  @TestMethod
  @TestData(510, false, true, "mouseDown 10,20")
  @TestData(480, false, true, "mouseDown 10,20,mouseMove 30,20")
  @TestData(480, true, true, "mouseDown 10,20,mouseMove 30,20")
  @TestData(510, true, true, "mouseDown 10,20")
  @TestData(510, true, false, "mouseDown 10,20")
  public async givesAPressItsOwnMovesAfterOneElsewhereThatMetNoViewAndNoneWhenTheTwoCantBeToldApart(firstX: number, hasMoves: boolean, isAnsweredFirst: boolean, expected: string): Promise<void> {
    this.window("mouseDown", 1, "left", firstX);
    this.pass("mouseDown", firstX);
    if (hasMoves)
      this.pass("mouseMove", 530);
    this.pass("mouseUp", firstX);
    this.window("mouseUp", 1, "left", firstX);
    await this.answerAsync(0);
    await this.answerAsync(1);
    this.window("mouseDown");
    this.pass("mouseDown", 510);
    if (isAnsweredFirst)
      await this.answerAsync(2);
    this.relayPassed();
    this.pass("mouseMove", 530);
    this.relayMove(530);
    await this.answerAsync(2);

    Assert.areEqual(expected, this.sent.map(t => t.split(" ").slice(0, 2).join(" ")).join(","));
  }

  @TestMethod
  public tellsTheHeldKeysOfTheLastKeyEventAsANewSetEachTimeAndKeepsThemWhenTheWindowsAreForgotten(): void {
    const before = this.order.heardKeys;
    this.key("keyDown", "Shift", ["shift"]);
    const first = this.order.heardKeys;
    this.key("keyDown", "a", ["shift"]);
    const second = this.order.heardKeys;
    this.order.forgetKeys();

    Assert.areEqual("|shift|shift", [before, first, second].map(t => t.join("+")).join("|"));
    Assert.isFalse(first === second, "another key event is told apart");
    Assert.isTrue(this.order.heardKeys === second, "a window that comes to the front is no key event");
  }

  @TestMethod
  public holdsNothingWhileTheWindowOnlyHeardThePointerMove(): void {
    this.window("mouseMove");

    Assert.areEqual("false,0", [this.hold("mouseUp"), this.answers.length].join(","));
  }

  private window(type: string, clickCount: number = 1, button: string = "left", globalX: number = 510): void {
    this.order.noteWindow({ ...WebViewPressOrderTests.input(type, clickCount, button, globalX - 400), y: 220, globalX, globalY: 620 }, () => {
      const answer = Promise.withResolvers<unknown>();
      this.answers.push(answer);
      return answer.promise;
    });
  }

  private pass(type: IWebViewMouseEvent["type"], x: number, button: IWebViewMouseEvent["button"] = "left"): void {
    this.order.notePassed({ type, x: x - 400, y: 220, globalX: x, globalY: 620, button, clickCount: 1, modifiers: ["alt", "leftbuttondown"] });
  }

  private relayMove(x: number, button: IWebViewMouseEvent["button"] = "left", view: FakePressTarget = this.view): void {
    this.order.relay(view, { ...WebViewPressOrderTests.press("mouseMove", 1), x: 1, y: 1, globalX: x, globalY: 620, button });
  }

  private hold(type: string, clickCount: number = 1, button: string = "left", x: number = 10): boolean {
    return this.order.hold(this.view, WebViewPressOrderTests.input(type, clickCount, button, x));
  }

  private holdInFrame(view: FakePressTarget): void {
    this.order.hold(view, { ...WebViewPressOrderTests.input("mouseUp", 1, "left", 5), y: 5, globalX: 515, globalY: 665 });
  }

  private async elapseAsync(): Promise<void> {
    this.limits.forEach(t => t.resolve());
    await this.settleAsync();
  }

  private turn(view: FakePressTarget, name: string): void {
    this.order.takeTurn(new WebViewAgentTurn(view, true, () => void this.turns.push(name), () => void this.turns.push(`refused ${name}`)));
  }

  private relay(type: IWebViewMouseEvent["type"], clickCount: number = 1): void {
    this.order.relay(this.view, WebViewPressOrderTests.press(type, clickCount));
  }

  private relayPassed(clickCount: number = 1, button: IWebViewMouseEvent["button"] = "left"): void {
    this.order.relay(this.view, { ...WebViewPressOrderTests.press("mouseDown", clickCount), button, globalX: 510, globalY: 620 });
  }

  private key(type: string, key: string, held: readonly string[] = []): void {
    const input: IWebViewInput = { type, key, code: key, isAutoRepeat: false, shift: held.includes("shift"), control: held.includes("control"), alt: held.includes("alt"), meta: held.includes("meta") };
    this.order.noteKey(input);
  }

  private async answerAsync(index: number, places: unknown = [{ id: 7, x: 100, y: 200 }, { id: 8, x: 100, y: 200 }]): Promise<void> {
    this.answers.at(index)?.resolve(places);
    await this.settleAsync();
  }

  private settleAsync(): Promise<void> {
    return new Promise(resolve => {
      setImmediate(resolve);
    });
  }

  private static input(type: string, clickCount: number, button: string, x: number): IWebViewPointerEvent {
    return { type, clickCount, button, x, y: 20, globalX: 500 + x, globalY: 620 };
  }

  private static press(type: IWebViewMouseEvent["type"], clickCount: number): IWebViewMouseEvent {
    return { type, x: 10, y: 20, button: "left", clickCount, modifiers: ["shift"] };
  }
}
