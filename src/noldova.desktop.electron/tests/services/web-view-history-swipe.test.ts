/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { runInNewContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewAction } from "@noldova/desktop.protocol";

import { Resources } from "../../src/resources.js";
import { WebViewHistorySwipe } from "../../src/services/web-view-history-swipe.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewHistorySwipeTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly told: string[] = [];
  private readonly missing: Set<WebViewAction> = new Set();
  private readonly answers: PromiseWithResolvers<boolean>[] = [];
  private isAllowed: boolean = true;
  private readonly swipe: WebViewHistorySwipe = new WebViewHistorySwipe(() => this.isAllowed, t => !this.missing.has(t), t => this.told.push(`show ${t ?? "nothing"}`),
    t => this.told.push(`go ${t}`), (t, signal) => this.clock.waitAsync(t, signal));

  @TestMethod
  @TestData(-1, WebViewAction.Back)
  @TestData(1, WebViewAction.Forward)
  public async goesOnceWhenTheScrollEndsPastTheDistance(direction: number, action: WebViewAction): Promise<void> {
    this.swipe.begin();
    this.move(100 * direction, 90 * direction);
    Assert.areEqual("", this.told.join(","));

    this.move(110 * direction);
    Assert.areEqual(`show ${action}`, this.told.join(","));

    await this.endAsync();
    this.move(300 * direction);
    await this.endAsync();
    Assert.areEqual(`show ${action},show nothing,go ${action}`, this.told.join(","));
  }

  @TestMethod
  @TestData(-1, WebViewAction.Back)
  @TestData(1, WebViewAction.Forward)
  public async staysWhenTheSwipeGetsSlowerRestsAndComesBackUnderTheDistanceBeforeTheScrollEnds(direction: number, action: WebViewAction): Promise<void> {
    this.swipe.begin();
    this.move(...[120, 100, 80, 60, 40, 30, 20, 10, 5, 4, 3, 2, 1].map(t => t * direction));
    this.clock.advance(5000);
    await WebViewHistorySwipeTests.drainAsync();
    const whileItRests = this.told.join(",");
    this.move(...[-100, -120, -100].map(t => t * direction));
    await this.endAsync();

    Assert.areEqual(`show ${action}`, whileItRests);
    Assert.areEqual(`show ${action},show nothing`, this.told.join(","));
  }

  @TestMethod
  public async goesNoOtherWayThanItBegan(): Promise<void> {
    this.swipe.begin();
    this.move(-120, 700);
    await this.endAsync();

    Assert.areEqual("", this.told.join(","));
  }

  @TestMethod
  @TestData(true, false, 0)
  @TestData(true, true, 200)
  @TestData(false, true, 0)
  public async staysWhenThePageScrollsItselfTheScrollGoesDownOrTheMacsSettingIsOff(isAllowed: boolean, isFree: boolean, down: number): Promise<void> {
    this.isAllowed = isAllowed;
    this.swipe.begin();
    this.tell(-10, down, isFree);
    this.move(-300, -300);
    await this.endAsync();

    Assert.areEqual("", this.told.join(","));
  }

  @TestMethod
  public async hidesTheArrowWhenThePageTakesTheScrollLater(): Promise<void> {
    this.swipe.begin();
    this.move(-300);
    this.tell(-10, 0, false);
    await this.endAsync();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public async staysWhereThereIsNoPageToGoToAndStartsAnewWithTheNextSwipe(): Promise<void> {
    this.missing.add(WebViewAction.Back);
    this.swipe.begin();
    this.move(-300);
    await this.endAsync();
    this.swipe.begin();
    this.move(300);
    await this.endAsync();

    Assert.areEqual("show Forward,show nothing,go Forward", this.told.join(","));
  }

  @TestMethod
  public async countsWhatThePageTellsAfterTheScrollsEndAndAScrollThatGoesOnRightAway(): Promise<void> {
    for (const amount of [-90, -90, -90]) {
      this.swipe.begin();
      this.swipe.settle();
      this.clock.advance(20);
      this.move(amount);
    }
    this.swipe.settle();
    this.swipe.settle();
    const beforeTheEnd = this.told.join(",");
    await this.endAsync();

    Assert.areEqual("show Back", beforeTheEnd);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async lastsOverAnotherSitesFrameUntilTheScrollEndsInTheWindowHoweverLongItRests(): Promise<void> {
    this.swipe.begin();
    this.swipe.settle();
    this.swipe.beginInWindow();
    this.swipe.beginInWindow();
    this.inFrame(-300);
    this.answers[0]?.resolve(false);
    this.clock.advance(5000);
    await WebViewHistorySwipeTests.drainAsync();
    const whileItRests = this.told.join(",");
    this.swipe.settleInWindow();
    this.clock.advance(100);
    await WebViewHistorySwipeTests.drainAsync();

    Assert.areEqual("show Back", whileItRests);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  public async takesNoScrollOfTheWindowForAPagesThatItDidntSeeBegin(): Promise<void> {
    this.swipe.beginInWindow();
    this.swipe.settleInWindow();
    this.move(-300);
    this.swipe.begin();
    this.move(-300);
    this.swipe.settleInWindow();
    this.clock.advance(5000);
    await WebViewHistorySwipeTests.drainAsync();

    Assert.areEqual("show Back", this.told.join(","));
  }

  @TestMethod
  @TestData(false, "show Back,show nothing,go Back")
  @TestData(true, "")
  @TestData(null, "")
  public async showsAndDoesNothingInAFrameBeforeThePagesAroundItAnswered(isKept: boolean | null, expected: string): Promise<void> {
    this.swipe.begin();
    this.inFrame(-150);
    this.inFrame(-150);
    const beforeTheAnswer = this.told.join(",");
    if (Object.isNull(isKept))
      this.answers[0]?.reject(new Error("The page has gone."));
    else
      this.answers[0]?.resolve(isKept);
    await WebViewHistorySwipeTests.drainAsync();
    this.inFrame(-150);
    await this.endAsync();

    Assert.areEqual("", beforeTheAnswer);
    Assert.areEqual(1, this.answers.length);
    Assert.areEqual(expected, this.told.join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  @TestData(null)
  public async takesNoAnswerThatComesAfterItsSwipeEndedForTheNextOnes(isKept: boolean | null): Promise<void> {
    this.swipe.begin();
    this.inFrame(-300);
    await this.endAsync();
    const afterTheEnd = this.told.join(",");
    this.swipe.begin();
    this.inFrame(300);
    if (Object.isNull(isKept))
      this.answers[0]?.reject(new Error("The page has gone."));
    else
      this.answers[0]?.resolve(isKept);
    await WebViewHistorySwipeTests.drainAsync();
    const afterTheOldAnswer = this.told.join(",");
    this.answers[1]?.resolve(false);
    await WebViewHistorySwipeTests.drainAsync();
    await this.endAsync();

    Assert.areEqual("|", `${afterTheEnd}|${afterTheOldAnswer}`);
    Assert.areEqual("show Forward,show nothing,go Forward", this.told.join(","));
  }

  @TestMethod
  public async takesNoAnswerThatComesAfterItsSwipeEndedWithNoOtherOpen(): Promise<void> {
    this.swipe.begin();
    this.inFrame(-300);
    await this.endAsync();
    this.answers[0]?.resolve(false);
    await WebViewHistorySwipeTests.drainAsync();

    Assert.areEqual("", this.told.join(","));
  }

  @TestMethod
  @TestData(0, -10, false, false, "auto", "auto", false)
  @TestData(0, 10, false, false, "auto", "auto", true)
  @TestData(500, -10, false, false, "auto", "auto", true)
  @TestData(500, 10, false, false, "auto", "auto", false)
  @TestData(250, -10, false, false, "auto", "auto", true)
  @TestData(0, -10, true, false, "auto", "auto", true)
  @TestData(0, 10, true, false, "auto", "auto", false)
  @TestData(-500, -10, true, false, "auto", "auto", false)
  @TestData(0, 10, false, false, "hidden", "auto", false)
  @TestData(0, 10, false, true, "visible", "auto", false)
  @TestData(0, 10, false, true, "scroll", "auto", true)
  @TestData(0, -10, false, true, "scroll", "none", true)
  @TestData(0, -10, false, true, "visible", "none", false)
  @TestData(0, -10, false, false, "auto", "contain", true)
  public saysWhetherWhatIsAroundAFrameScrollsOnThatWayOrKeepsItsScroll(left: number, delta: number, isRightToLeft: boolean, isInside: boolean, overflow: string, overscroll: string, expected: boolean): void {
    const style = { direction: isRightToLeft ? "rtl" : "ltr", overflowX: overflow, overscrollBehaviorX: overscroll };
    const still = { direction: "ltr", overflowX: "visible", overscrollBehaviorX: "auto" };
    const root = { style: isInside ? still : style, scrollLeft: isInside ? 0 : left, scrollWidth: isInside ? 500 : 1000, clientWidth: 500, parentElement: null, getRootNode: () => ({}) };
    const shadowed = { style, scrollLeft: left, scrollWidth: 1000, clientWidth: 500, parentElement: null, getRootNode: () => ({ host: root }) };
    const slot = { style: still, scrollLeft: 0, scrollWidth: 0, clientWidth: 0, parentElement: isInside ? shadowed : root };
    const frame = { style: still, scrollLeft: 0, scrollWidth: 0, clientWidth: 0, assignedSlot: slot, parentElement: root };

    const answer: unknown = runInNewContext(`${Resources.historySwipeScript}\n(${Resources.formatKeepsSideways(delta)}).call(frame)`, {
      addEventListener: () => undefined,
      document: { scrollingElement: root, body: null },
      frame,
      getComputedStyle: (element: object): unknown => Reflect.get(element, "style")
    });

    Assert.areEqual(expected, answer);
  }

  @TestMethod
  @TestData(false, "{\"sideways\":-30,\"down\":1,\"isFree\":true,\"isInner\":false}")
  @TestData(true, "{\"sideways\":-30,\"down\":1,\"isFree\":true,\"isInner\":true}")
  public tellsWhetherAFrameTookTheScroll(isInner: boolean, expected: string): void {
    const told: string[] = [];
    const listeners: ((event: object) => void)[] = [];
    runInNewContext(Resources.historySwipeScript, {
      addEventListener: (_type: string, listener: (event: object) => void) => listeners.push(listener),
      setTimeout: (action: () => void) => action(),
      noldovaNoteHistory: (report: string) => told.push(report),
      parent: isInner ? "page" : "self",
      self: "self"
    });

    for (const listener of listeners)
      listener({ isTrusted: true, deltaX: -30, deltaY: 1, timeStamp: 1000, defaultPrevented: false, composedPath: () => [] });

    Assert.areEqual(expected, told.join(","));
  }

  private async endAsync(): Promise<void> {
    this.swipe.settle();
    this.clock.advance(100);
    await WebViewHistorySwipeTests.drainAsync();
  }

  private move(...amounts: readonly number[]): void {
    for (const sideways of amounts)
      this.tell(sideways, 0, true);
  }

  private inFrame(sideways: number): void {
    this.tell(sideways, 0, true, true);
  }

  private tell(sideways: number, down: number, isFree: boolean, isInner: boolean = false): void {
    this.swipe.move({ sideways, down, isFree, isInner, session: String.empty, context: 1 }, () => {
      const answer = Promise.withResolvers<boolean>();
      this.answers.push(answer);
      return answer.promise;
    });
  }

  private static async drainAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn++)
      await Promise.resolve();
  }
}
