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

import { WebViewPoint } from "../../src/models/web-view-point.js";
import { WebViewLinkWatch } from "../../src/services/web-view-link-watch.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewLinkWatchTests {
  private static readonly FIRST: string = "https://example.com/first";
  private static readonly SECOND: string = "https://example.com/second";

  private readonly clock: FakeClock = new FakeClock();
  private readonly told: (string | null)[] = [];
  private readonly asked: string[] = [];
  private readonly watch: WebViewLinkWatch = new WebViewLinkWatch(t => this.told.push(t?.address ?? null), (t, u) => this.findAsync(t, u), () => this.reached, (t, signal) => this.clock.waitAsync(t, signal), () => this.time += this.pause);
  private time: number = 0;
  private pause: number = 1000;
  private pointed: string = String.empty;
  private focused: string = String.empty;
  private hold: Promise<void> | null = null;
  private reached: Promise<void> = Promise.resolve();

  @TestMethod
  public async tellsNothingAndWaitsForNothingWhileNobodyWatches(): Promise<void> {
    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.notePerson(null);
    this.watch.end();
    await this.elapseAsync();
    this.watch.follow(true);
    this.watch.follow(false);
    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();

    this.expect([null]);
    Assert.areEqual(0, this.clock.waits.length);
  }

  @TestMethod
  public async tellsOnlyTheNewestAddressAndAtMostOnceAFrame(): Promise<void> {
    this.watch.follow(true);

    this.pointed = WebViewLinkWatchTests.FIRST;
    for (let index = 0; index < 100; index++)
      this.watch.note(`https://example.com/${index}`);
    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.clock.advance(15);
    await yieldTurn();
    const early = this.told.length;
    this.clock.advance(1);
    await yieldTurn();
    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.pointed = WebViewLinkWatchTests.SECOND;
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();
    this.watch.note(String.empty);
    await this.elapseAsync();

    Assert.areEqual(1, early);
    this.expect([null, WebViewLinkWatchTests.FIRST, WebViewLinkWatchTests.SECOND, null]);
    Assert.areEqual("16,16,16", this.clock.waits.filter(t => t < 1000).join(","));
  }

  @TestMethod
  public async tellsNothingWhenTheAddressIsBackAtWhatItToldOnceTheFrameEnds(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.note(String.empty);
    await this.elapseAsync();

    this.expect([null]);
  }

  @TestMethod
  public async tellsNoAddressWhileAnAgentActsAndAfterwardsOnlyTheOneThePersonPointsAt(): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.watch.follow(true);
    await this.pointAsync(FIRST);

    this.watch.noteAgent();
    this.focused = SECOND;
    this.watch.note(SECOND);
    await this.elapseAsync();
    const whileAgent = this.told.length;
    await this.pointAsync(String.empty, false);
    await this.pointAsync(FIRST);
    await this.pointAsync(String.empty);
    await this.pointAsync(SECOND, false);

    Assert.areEqual(3, whileAgent);
    this.expect([null, FIRST, null, FIRST, null, SECOND]);
  }

  @TestMethod
  @TestData("hover")
  @TestData("watched again")
  @TestData("watched later")
  public async tellsNoLinkAnAgentFocusedWhateverCameBetweenUntilThePersonPressesSomething(between: string): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.focused = FIRST;
    if (between !== "watched later")
      this.watch.follow(true);
    this.watch.noteAgent();
    this.watch.note(FIRST);
    if (between === "hover")
      this.watch.note(SECOND);
    if (between === "watched again")
      this.watch.follow(false);
    if (between !== "hover")
      this.watch.follow(true);
    const starts = this.told.length;

    await this.pointAsync(SECOND);
    await this.pointAsync(String.empty);
    await this.pointAsync(String.empty, false);
    const before = this.told.slice(starts);
    this.watch.notePress();
    this.watch.notePerson(null);
    await this.elapseAsync();
    const atPress = this.told.length;
    this.watch.note(SECOND);
    this.watch.note(FIRST);
    await this.elapseAsync();

    Assert.areEqual(JSON.stringify([SECOND, null]), JSON.stringify(before));
    Assert.areEqual(starts + 2, atPress);
    Assert.areEqual(FIRST, String(this.told.at(-1)));
  }

  @TestMethod
  public async keepsTheLinkThePersonPointsAtThroughTheirPressButNotOneItHadNotToldAndAsksNothingMore(): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.watch.follow(true);
    this.watch.noteAgent();
    await this.pointAsync(FIRST);

    this.watch.notePress();
    this.watch.notePerson(null);
    await this.elapseAsync();
    const asked = this.asked.length;
    await this.pointAsync(SECOND);

    this.expect([null, FIRST, SECOND]);
    Assert.areEqual(asked, this.asked.length);
  }

  @TestMethod
  public async asksThePageAgainOnlyEveryTenthOfASecondWhileItsLinkIsNotThePersons(): Promise<void> {
    this.focused = WebViewLinkWatchTests.FIRST;
    this.watch.follow(true);
    this.watch.noteAgent();

    await this.pointAsync(String.empty);
    for (let index = 0; index < 5; index++) {
      this.watch.notePerson(new WebViewPoint(index, 0));
      await this.elapseAsync();
    }

    Assert.areEqual(1, this.asked.length);
    Assert.areEqual("16,1000,100", this.clock.waits.join(","));
    this.expect([null]);
  }

  @TestMethod
  public async takesNoAnswerInASecondForNoLink(): Promise<void> {
    this.hold = new Promise(() => undefined);
    this.watch.follow(true);
    this.watch.noteAgent();
    this.pointed = WebViewLinkWatchTests.FIRST;
    this.watch.notePerson(null);
    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    this.hold = null;
    this.clock.advance(1000);
    await yieldTurn();
    const late = this.told.length;

    await this.pointAsync(WebViewLinkWatchTests.FIRST, false);
    await this.pointAsync(WebViewLinkWatchTests.FIRST, false);

    Assert.areEqual(1, late);
    this.expect([null, WebViewLinkWatchTests.FIRST]);
  }

  @TestMethod
  public async tellsTheNewestLinkWhenItChangedWhileThePageWasAsked(): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    const held = Promise.withResolvers<void>();
    this.hold = held.promise;
    this.watch.follow(true);
    this.watch.noteAgent();
    this.watch.notePerson(null);
    this.watch.note(FIRST);
    await this.elapseAsync();

    this.watch.note(SECOND);
    this.pointed = SECOND;
    this.hold = null;
    held.resolve();
    await yieldTurn();
    await this.elapseAsync();

    this.expect([null, SECOND]);
  }

  @TestMethod
  @TestData("mouse", true)
  @TestData("mouse", false)
  @TestData("agent", true)
  @TestData("agent", false)
  @TestData("frame", true)
  @TestData("frame", false)
  @TestData("document", true)
  @TestData("document", false)
  @TestData("watch", true)
  @TestData("watch", false)
  @TestData("page", true)
  public async takesNoAnswerFromBeforeAChangeForTheSameAddressAndAsksAgain(change: string, isThere: boolean): Promise<void> {
    const { FIRST } = WebViewLinkWatchTests;
    const held = Promise.withResolvers<void>();
    this.hold = held.promise;
    this.focused = FIRST;
    this.pointed = isThere ? String.empty : FIRST;
    this.watch.follow(true);
    this.watch.noteAgent();
    this.watch.notePerson(new WebViewPoint(1, 1));
    this.watch.note(FIRST);
    await this.elapseAsync();

    this.pointed = isThere ? FIRST : String.empty;
    if (change === "mouse")
      this.watch.notePerson(new WebViewPoint(2, 1));
    else if (change === "agent")
      this.watch.noteAgent();
    else if (change === "watch") {
      this.watch.follow(false);
      this.watch.follow(true);
      this.watch.note(FIRST);
    }
    else {
      this.watch.noteDocument(change === "page");
      if (change !== "document")
        this.watch.note(FIRST);
    }
    this.hold = null;
    held.resolve();
    await yieldTurn();
    const atAnswer = this.told.length;
    await this.elapseAsync();
    await this.elapseAsync();

    Assert.areEqual(change === "watch" ? 2 : 1, atAnswer);
    Assert.areEqual(isThere ? FIRST : "null", String(this.told.at(-1)));
    Assert.areEqual(atAnswer + (isThere ? 1 : 0), this.told.length);
  }

  @TestMethod
  public async asksAgainWhenThePointerIsBackWhereItWasBeforeTheAnswerCame(): Promise<void> {
    const { FIRST } = WebViewLinkWatchTests;
    const held = Promise.withResolvers<void>();
    this.focused = FIRST;
    this.pointed = FIRST;
    this.watch.follow(true);
    this.watch.noteAgent();
    this.watch.notePerson(new WebViewPoint(1, 1));
    this.watch.note(FIRST);
    await this.elapseAsync();
    this.hold = held.promise;
    this.watch.notePerson(new WebViewPoint(2, 1));
    await this.elapseAsync();

    this.pointed = String.empty;
    this.watch.notePerson(new WebViewPoint(1, 1));
    this.hold = null;
    held.resolve();
    await yieldTurn();
    await this.elapseAsync();

    this.expect([null, FIRST, null]);
  }

  @TestMethod
  @TestData(true, true)
  @TestData(true, false)
  @TestData(false, true)
  @TestData(false, false)
  public async tellsNoLinkOfADocumentThatWentAlsoWhileAnAgentActs(isMainFrame: boolean, isShown: boolean): Promise<void> {
    const { FIRST } = WebViewLinkWatchTests;
    this.watch.follow(true);
    this.pointed = FIRST;
    this.watch.note(FIRST);
    if (isShown)
      await this.elapseAsync();

    this.watch.noteAgent();
    this.pointed = String.empty;
    this.watch.noteDocument(isMainFrame);
    await this.elapseAsync();
    await this.elapseAsync();

    this.expect(isShown ? [null, FIRST, null] : [null]);
  }

  @TestMethod
  @TestData("mouse", true)
  @TestData("mouse", false)
  @TestData("keyboard", true)
  @TestData("keyboard", false)
  public async keepsTheLinkWhenAnotherFrameShowsAnotherDocumentAndDropsItWithItsOwn(way: string, isOwn: boolean): Promise<void> {
    const { FIRST } = WebViewLinkWatchTests;
    this.watch.follow(true);
    if (way === "mouse")
      this.pointed = FIRST;
    else {
      this.watch.notePress();
      this.focused = FIRST;
    }
    this.watch.note(FIRST);
    await this.elapseAsync();

    if (isOwn) {
      this.pointed = String.empty;
      this.focused = String.empty;
    }
    this.watch.noteDocument(false);
    await this.elapseAsync();
    this.watch.notePerson(null);
    await this.elapseAsync();

    this.expect(isOwn ? [null, FIRST, null] : [null, FIRST]);
    Assert.areEqual(`${FIRST} true`, this.asked.join(","));
  }

  @TestMethod
  public async tellsThatNoAddressIsThereOnceThePageEndsAndForgetsTheOneItHad(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    this.watch.end();
    await this.elapseAsync();
    this.watch.noteAgent();
    this.watch.notePerson(null);
    await this.elapseAsync();

    this.expect([null, WebViewLinkWatchTests.FIRST, null]);
  }

  @TestMethod
  public async tellsNothingOfAnAddressThatWasOnItsWayWhenTheWatchEnded(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.follow(false);
    await this.elapseAsync();
    this.watch.follow(true);
    await this.elapseAsync();

    this.expect([null, null]);
  }

  @TestMethod
  public async tellsTheLinkAgainOnlyOnceThePersonsPointerMovesOverItAndNothingOfAMoveWithoutALink(): Promise<void> {
    const places: string[] = [];
    const watch = new WebViewLinkWatch(t => places.push(JSON.stringify(t?.toJson(new WebViewPoint(10, 20)) ?? null)), () => Promise.resolve(false), () => Promise.resolve(), (t, signal) => this.clock.waitAsync(t, signal), () => this.time += this.pause);
    const moveAsync = (x: number, y: number): Promise<void> => {
      watch.notePerson(new WebViewPoint(x, y));
      return this.elapseAsync();
    };
    watch.follow(true);

    await moveAsync(5, 5);
    const withoutLink = places.length;
    watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    await moveAsync(5, 5);
    await moveAsync(15, 5);
    await moveAsync(15, 25);
    watch.notePerson(null);
    await this.elapseAsync();
    watch.noteAgent();
    watch.note(String.empty);
    await this.elapseAsync();
    await moveAsync(50, 50);

    const link = (x: number, y: number): string => JSON.stringify({ address: WebViewLinkWatchTests.FIRST, pointer: { x, y } });
    Assert.areEqual(1, withoutLink);
    Assert.areEqual(["null", link(-5, -15), link(5, -15), link(5, 5), "null"].join("|"), places.join("|"));
  }

  @TestMethod
  public async cutsAnAddressOfMoreThan4096CharactersInItsMiddle(): Promise<void> {
    const whole = `https://example.com/${"a".repeat(4076)}`;
    this.watch.follow(true);

    this.watch.note(whole);
    await this.elapseAsync();
    this.watch.note(`https://example.com/${"a".repeat(5000)}/end`);
    await this.elapseAsync();
    const cut = String(this.told[2]);

    Assert.areEqual(whole, String(this.told[1]));
    Assert.areEqual(4096, cut.length);
    Assert.isTrue(cut.startsWith("https://example.com/a") && cut.endsWith("a/end") && cut.charAt(2047) === "\u2026");
  }

  @TestMethod
  public async tellsALinkNamedRightAfterAnotherChangeOnlyWhileThePersonIsOnIt(): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.pause = 999;
    this.watch.follow(true);

    this.pointed = FIRST;
    this.watch.note(FIRST);
    await this.elapseAsync();
    this.watch.note(String.empty);
    await this.elapseAsync();
    this.pointed = String.empty;
    this.watch.note(FIRST);
    await this.elapseAsync();
    const whileOff = this.told.length;
    this.pointed = SECOND;
    this.watch.note(SECOND);
    await this.elapseAsync();

    Assert.areEqual(3, whileOff);
    this.expect([null, FIRST, null, SECOND]);
  }

  @TestMethod
  public async dropsALinkNamedRightAfterAnotherChangeWhenTheEngineIsSilentAboutLeavingIt(): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.watch.follow(true);
    this.watch.note(FIRST);
    await this.elapseAsync();
    this.pause = 0;
    this.pointed = SECOND;
    this.watch.note(SECOND);
    await this.elapseAsync();

    this.pointed = String.empty;
    this.watch.notePerson(new WebViewPoint(5, 5));
    await this.elapseAsync(100);

    this.expect([null, FIRST, SECOND, null]);
    Assert.areEqual(2, this.asked.length);
  }

  @TestMethod
  public async asksAboutSuchALinkAfterEveryMoveUntilTheEngineNamesAnotherChangeOneQuestionAtATimeWithAPause(): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.watch.follow(true);
    this.watch.note(FIRST);
    await this.elapseAsync();
    this.pause = 0;
    this.pointed = SECOND;
    this.watch.note(SECOND);
    await this.elapseAsync();

    for (let x = 0; x < 3; x++) {
      this.watch.notePerson(new WebViewPoint(x, 5));
      this.watch.notePerson(new WebViewPoint(x, 6));
      await this.elapseAsync();
      const early = this.asked.length;
      await this.elapseAsync(84);
      Assert.areEqual(`${x + 1},${x + 2}`, [early, this.asked.length].join(","));
    }
    this.pointed = String.empty;
    this.watch.notePerson(null);
    await this.elapseAsync(100);
    const left = this.told.at(-1) ?? null;
    this.watch.notePerson(new WebViewPoint(9, 5));
    await this.elapseAsync(100);

    Assert.isNull(left);
    Assert.areEqual(5, this.asked.length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async asksNothingMoreOnceTheEngineNamesAChangeThePageHadTimeFor(isSameLink: boolean): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    this.pause = 0;
    this.pointed = SECOND;
    this.watch.follow(true);
    this.watch.note(FIRST);
    this.watch.note(SECOND);
    await this.elapseAsync();
    this.pause = 1000;
    this.watch.note(isSameLink ? SECOND : FIRST);
    await this.elapseAsync();
    const asked = this.asked.length;

    this.watch.notePerson(new WebViewPoint(5, 5));
    await this.elapseAsync(100);

    Assert.areEqual("1,1", [asked, this.asked.length].join(","));
  }

  @TestMethod
  @TestData("busy", 1)
  @TestData("gone", 1)
  @TestData("answered late", 0)
  public async asksAboutALinkNamedLongAfterAnotherChangeOnlyWhenThePageWasTooBusyToAnswerSince(page: string, asked: number): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    const answer = Promise.withResolvers<void>();
    this.reached = answer.promise;
    this.watch.follow(true);
    this.watch.note(FIRST);
    await this.elapseAsync();
    if (page === "gone")
      answer.reject(new Error("The page is gone."));
    else if (page === "answered late")
      answer.resolve();
    await yieldTurn();

    this.pointed = SECOND;
    this.watch.note(SECOND);
    await this.elapseAsync();
    answer.resolve();

    this.expect([null, FIRST, SECOND]);
    Assert.areEqual(asked, this.asked.length);
  }

  @TestMethod
  @TestData("moves")
  @TestData("another change")
  public async keepsTheAnswerAboutSuchALinkWhileThePersonMovesAndDropsItOnceTheEngineNamesAnotherChange(what: string): Promise<void> {
    const { FIRST, SECOND } = WebViewLinkWatchTests;
    const hold = Promise.withResolvers<void>();
    this.pause = 0;
    this.watch.follow(true);
    this.watch.note(FIRST);
    this.watch.note(SECOND);
    this.watch.notePerson(new WebViewPoint(4, 5));
    this.pointed = SECOND;
    this.hold = hold.promise;
    await this.elapseAsync();

    if (what === "moves")
      for (let x = 5; x < 10; x++)
        this.watch.notePerson(new WebViewPoint(x, 5));
    else
      this.watch.note(String.empty);
    hold.resolve();
    await yieldTurn();
    await this.elapseAsync(100);

    this.expect(what === "moves" ? [null, SECOND] : [null]);
    Assert.areEqual(what === "moves" ? 2 : 1, this.asked.length);
  }

  private async elapseAsync(milliseconds: number = 16): Promise<void> {
    this.clock.advance(milliseconds);
    await yieldTurn();
  }

  private async pointAsync(address: string, isNamed: boolean = true): Promise<void> {
    this.pointed = address;
    if (isNamed)
      this.watch.note(address === String.empty ? this.focused : address);
    this.watch.notePerson(null);
    this.clock.advance(100);
    await yieldTurn();
  }

  private async findAsync(address: string, isFocusCounted: boolean): Promise<boolean> {
    const isThere = this.pointed === address || isFocusCounted && this.focused === address;
    this.asked.push(`${address} ${isFocusCounted}`);
    await this.hold;
    return isThere;
  }

  private expect(told: readonly (string | null)[]): void {
    Assert.areEqual(JSON.stringify(told), JSON.stringify(this.told));
  }
}
