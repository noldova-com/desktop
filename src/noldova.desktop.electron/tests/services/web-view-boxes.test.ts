/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { type IWebViewBoxRequest, WebViewBoxKind } from "@noldova/desktop.electron";

import { WebViewBoxOutcome } from "../../src/enums/web-view-box-outcome.js";
import type { WebViewBox } from "../../src/models/web-view-box.js";
import { WebViewBoxes } from "../../src/services/web-view-boxes.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { WebViewBoxRequestFixture } from "../fixtures/web-view-box-request.fixture.js";

@TestClass
export class WebViewBoxesTests {
  private static readonly PAGE: string = WebViewBoxRequestFixture.PAGE;

  private readonly clock: FakeClock = new FakeClock();
  private readonly shown: WebViewBox[] = [];
  private readonly hidden: number[] = [];
  private readonly refused: (string | null)[] = [];
  private readonly answers: string[] = [];
  private readonly boxes: WebViewBoxes = new WebViewBoxes(t => this.shown.push(t), t => this.hidden.push(t), t => this.refused.push(t),
    (t, signal) => this.clock.waitAsync(t, signal), () => this.clock.now());

  @TestMethod
  public givesThePageThePersonsAnswerAndTakesOneOnlyForTheOpenBoxOnceItIsShown(): void {
    this.ask(new WebViewBoxRequestFixture(WebViewBoxKind.Prompt, WebViewBoxesTests.PAGE, true, "x".repeat(20_000)));
    const [box] = this.shown;

    const early = this.boxes.receive(1, WebViewBoxOutcome.Accepted, "early", false);
    const other = this.boxes.receive(2, WebViewBoxOutcome.Shown, String.empty, false);
    const shown = [1, 1].map(t => this.boxes.receive(t, WebViewBoxOutcome.Shown, String.empty, false));
    const accepted = this.boxes.receive(1, WebViewBoxOutcome.Accepted, "Ideas", true);
    const late = this.boxes.receive(1, WebViewBoxOutcome.Dismissed, String.empty, false);
    this.show();
    this.boxes.receive(2, WebViewBoxOutcome.Dismissed, String.empty, false);

    Assert.areEqual("false,false,true,true,true,false", [early, other, ...shown, accepted, late].join(","));
    Assert.areEqual("true Ideas|false ", this.answers.join("|"));
    Assert.areEqual(10_240, box?.preset.length);
    Assert.areEqual(JSON.stringify([{ id: 2, kind: "Confirm", host: "example.com", text: "Go on?", preset: "", offersStop: true }]), JSON.stringify(this.shown.slice(1).map(t => t.toJson())));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public keepsABoxThatWaitsForItsPageToBeSeenAndTakesNoAnswerBeforeItIsShown(): void {
    this.ask(new WebViewBoxRequestFixture(WebViewBoxKind.Confirm, WebViewBoxesTests.PAGE, true));

    const waiting = this.boxes.receive(1, WebViewBoxOutcome.Waiting, String.empty, false);
    const pending = this.clock.pending;
    const early = this.boxes.receive(1, WebViewBoxOutcome.Accepted, String.empty, false);
    const isOpen = this.boxes.isOpen;
    this.boxes.receive(1, WebViewBoxOutcome.Shown, String.empty, false);
    this.boxes.receive(1, WebViewBoxOutcome.Accepted, String.empty, false);

    Assert.areEqual("true,0,false,true", [waiting, pending, early, isOpen].join(","));
    Assert.areEqual("true ", this.answers.join("|"));
    Assert.areEqual(0, this.refused.length);
  }

  @TestMethod
  public endsABoxThatWaitsForItsPageToBeSeen(): void {
    this.ask(new WebViewBoxRequestFixture(WebViewBoxKind.Confirm, WebViewBoxesTests.PAGE, true));
    this.boxes.receive(1, WebViewBoxOutcome.Waiting, String.empty, false);

    this.boxes.end();

    Assert.areEqual("false ", this.answers.join("|"));
    Assert.areEqual("1", this.hidden.join(","));
  }

  @TestMethod
  @TestData("https://example.com", "https://example.com", false, true, "example.com")
  @TestData("https://example.net", "https://example.com", false, false, null)
  @TestData("null", "null", false, false, null)
  @TestData(null, null, false, false, null)
  @TestData("null", "null", true, true, null)
  @TestData(null, null, true, true, null)
  @TestData("https://example.com:8443", "https://example.com:8443", true, true, "example.com:8443")
  @TestData("file://", "file://", true, true, null)
  public showsABoxOnlyOfThePageAndOfAFrameWithItsOrigin(origin: string | null, page: string | null, isMainFrame: boolean, isShown: boolean, host: string | null): void {
    this.ask(new WebViewBoxRequestFixture(WebViewBoxKind.Message, origin, isMainFrame), page);

    Assert.areEqual(isShown ? 1 : 0, this.shown.length);
    Assert.areEqual(isShown ? String.empty : "false ", this.answers.join("|"));
    Assert.areEqual(isShown ? 0 : 1, this.refused.length);
    Assert.areEqual(host, this.shown[0]?.host ?? null);
  }

  @TestMethod
  public refusesASecondBoxWhileOneIsOpenAndOneThatIsNotAllowed(): void {
    this.show();
    this.ask();
    this.boxes.receive(1, WebViewBoxOutcome.Accepted, String.empty, false);
    this.boxes.ask(new WebViewBoxRequestFixture(), WebViewBoxesTests.PAGE, false, isAccepted => this.answers.push(`not allowed ${isAccepted}`));

    Assert.areEqual("false |true |not allowed false", this.answers.join("|"));
    Assert.areEqual(1, this.shown.length);
    Assert.areEqual("https://example.com,https://example.com", this.refused.join(","));
  }

  @TestMethod
  public async endsABoxThatNobodySaysIsShown(): Promise<void> {
    this.ask();
    await this.advanceAsync(2999);
    const before = this.answers.length;
    await this.advanceAsync(1);
    this.show();
    await this.advanceAsync(60_000);

    Assert.areEqual(0, before);
    Assert.areEqual("false ", this.answers.join("|"));
    Assert.areEqual("1", this.hidden.join(","));
  }

  @TestMethod
  public answersNoForABoxOfAPageOutOfViewAndCountsItAsRefused(): void {
    this.ask();
    this.boxes.receive(1, WebViewBoxOutcome.Hidden, String.empty, false);
    this.show();
    this.boxes.receive(2, WebViewBoxOutcome.Hidden, String.empty, false);

    Assert.areEqual("false |false ", this.answers.join("|"));
    Assert.areEqual(2, this.refused.length);
    Assert.areEqual(false, this.shown[1]?.offersStop);
    Assert.areEqual(0, this.hidden.length);
  }

  @TestMethod
  public showsNoMoreBoxesOnceThePersonSaidSoInABoxThatOffersIt(): void {
    this.show();
    this.boxes.receive(1, WebViewBoxOutcome.Accepted, String.empty, true);
    this.show();
    this.boxes.receive(2, WebViewBoxOutcome.Accepted, String.empty, true);
    this.ask();
    this.boxes.noteDocument();
    this.ask();

    Assert.areEqual("false,true", this.shown.map(t => t.offersStop).join(","));
    Assert.areEqual("true |true |false |false ", this.answers.join("|"));
  }

  @TestMethod
  @TestData("person", true)
  @TestData("link", true)
  @TestData("page", false)
  @TestData("page after link", false)
  @TestData("agent", false)
  @TestData("refused", false)
  @TestData("stopped", false)
  public startsAfreshOnlyWithADocumentThePersonAskedFor(way: string, isAfresh: boolean): void {
    this.silence();
    if (["person", "agent", "refused", "stopped"].includes(way))
      this.boxes.leave(way !== "agent", null);
    if (way === "refused")
      this.boxes.stay();
    if (way === "link" || way === "page after link")
      this.boxes.notePageLoad(true);
    if (way === "page" || way === "page after link")
      this.boxes.notePageLoad(false);
    this.boxes.noteStart();
    if (way === "stopped")
      this.boxes.noteStop();
    this.boxes.noteDocument();
    this.ask();

    Assert.areEqual(isAfresh ? 3 : 2, this.shown.length);
    Assert.areEqual(isAfresh ? "false" : "true", String(this.shown.at(-1)?.offersStop));
  }

  @TestMethod
  public async answersTheOpenBoxBeforeALoadAndRefusesEveryOtherOneAtOnceUntilTheLoadHasEnded(): Promise<void> {
    this.show();
    this.boxes.noteStart();
    this.boxes.leave(true, null);
    const isAway = this.boxes.isAway;
    for (let index = 0; index < 30; index++)
      this.ask();
    this.boxes.noteStop();
    this.ask();
    const whileLeaving = this.answers.length;
    this.boxes.noteStart();
    this.boxes.noteStop();
    this.boxes.noteStop();
    this.ask();
    await this.advanceAsync(0);

    Assert.areEqual("true,1,32,2", [isAway, this.hidden.join(","), whileLeaving, this.shown.length].join(","));
    Assert.isFalse(this.boxes.isAway);
  }

  @TestMethod
  public async answersFromTheTenthRefusalInARowOnOnlyAfterAWaitUntilTheRowEnds(): Promise<void> {
    for (let index = 0; index < 9; index++)
      this.refuse();
    const free = this.answers.length;
    this.refuse();
    await this.advanceAsync(99);
    const held = this.answers.length;
    await this.advanceAsync(1);
    const afterWait = this.answers.length;
    this.refuse();
    const stillInRow = this.answers.length;
    await this.advanceAsync(1000);
    this.refuse();
    const afterPause = this.answers.length;
    for (let index = 0; index < 9; index++)
      this.refuse();
    const again = this.answers.length;
    this.boxes.noteDocument();
    this.refuse();

    Assert.areEqual("9,9,10,10,12,20,22", [free, held, afterWait, stillInRow, afterPause, again, this.answers.length].join(","));
  }

  @TestMethod
  @TestData("leave")
  @TestData("leave as the wait ends")
  @TestData("close")
  @TestData("end")
  @TestData("document")
  public async answersAWaitingRefusalOnceWhenItsPageGoes(way: string): Promise<void> {
    for (let index = 0; index < 11; index++)
      this.refuse();
    const before = this.answers.length;
    if (way === "leave as the wait ends")
      this.clock.advance(100);
    if (way.startsWith("leave"))
      this.boxes.leave(true, null);
    else if (way === "close")
      this.boxes.close();
    else if (way === "end")
      this.boxes.end();
    else
      this.boxes.noteDocument();
    const after = `${this.answers.length} ${this.clock.pending}`;
    await this.advanceAsync(1000);

    Assert.areEqual("9|11 0|11", [before, after, this.answers.length].join("|"));
  }

  @TestMethod
  public endsItsOpenBoxWhenItClosesAndRefusesEveryLaterOneAtOnce(): void {
    this.show();
    this.boxes.close();
    for (let index = 0; index < 20; index++)
      this.ask();

    Assert.areEqual(21, this.answers.length);
    Assert.isTrue(this.answers.every(t => t === "false "));
    Assert.areEqual("1", this.hidden.join(","));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  @TestData(WebViewBoxOutcome.Accepted, true, 0)
  @TestData(WebViewBoxOutcome.Dismissed, false, 0)
  @TestData(WebViewBoxOutcome.Hidden, false, 1)
  public async asksWhetherToSendAFormAgainThoughThePageMayShowNoBoxesAndReportsAQuestionOutOfView(outcome: WebViewBoxOutcome, expected: boolean,
    reported: number): Promise<void> {
    this.silence();
    const asked = this.boxes.askToSendAgainAsync(WebViewBoxesTests.PAGE);
    const box = JSON.stringify(this.shown.at(-1)?.toJson());
    this.boxes.receive(3, WebViewBoxOutcome.Shown, String.empty, false);
    this.boxes.receive(3, outcome, String.empty, false);
    const isSent = await asked;
    const refused = this.refused.length;
    this.ask();

    Assert.areEqual(expected, isSent);
    Assert.areEqual(JSON.stringify({ id: 3, kind: "SendAgain", host: "example.com", text: "", preset: "", offersStop: false }), box);
    Assert.areEqual("true |true |false ", this.answers.join("|"));
    Assert.areEqual(reported, refused);
    Assert.areEqual(new Array<string>(reported + 1).fill("https://example.com").join(","), this.refused.join(","));
  }

  @TestMethod
  public async endsThePagesBoxAndAnEarlierQuestionBeforeItAsksAndCountsNoQuestionAsThePagesBox(): Promise<void> {
    this.ask();
    const first = this.boxes.askToSendAgainAsync(null);
    const second = this.boxes.askToSendAgainAsync(null);
    this.boxes.receive(3, WebViewBoxOutcome.Shown, String.empty, false);
    this.boxes.receive(3, WebViewBoxOutcome.Accepted, String.empty, false);
    this.ask();
    const offersStop = this.shown.at(-1)?.offersStop;
    this.boxes.close();
    const closed = await this.boxes.askToSendAgainAsync(null);

    Assert.areEqual("false,true,false", [await first, await second, closed].join(","));
    Assert.areEqual("1,2,4", this.hidden.join(","));
    Assert.areEqual(false, offersStop);
    Assert.areEqual(4, this.shown.length);
  }

  private ask(request: IWebViewBoxRequest = new WebViewBoxRequestFixture(), page: string | null = WebViewBoxesTests.PAGE): void {
    this.boxes.ask(request, page, true, (isAccepted, text) => this.answers.push(`${isAccepted} ${text}`));
  }

  private show(): void {
    this.ask();
    this.boxes.receive(this.shown.at(-1)?.id ?? 0, WebViewBoxOutcome.Shown, String.empty, false);
  }

  private refuse(): void {
    this.ask(new WebViewBoxRequestFixture(WebViewBoxKind.Confirm, "https://example.net", false));
  }

  private silence(): void {
    this.show();
    this.boxes.receive(1, WebViewBoxOutcome.Accepted, String.empty, false);
    this.show();
    this.boxes.receive(2, WebViewBoxOutcome.Accepted, String.empty, true);
  }

  private async advanceAsync(milliseconds: number): Promise<void> {
    this.clock.advance(milliseconds);
    await yieldTurn();
  }
}
