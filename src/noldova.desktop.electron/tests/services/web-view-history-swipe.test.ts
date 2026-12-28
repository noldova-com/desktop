/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewAction } from "@noldova/desktop.protocol";

import { ScrollPhase } from "../../src/enums/scroll-phase.js";
import { WebViewHistorySwipe } from "../../src/services/web-view-history-swipe.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeScrollElement } from "../fixtures/fake-scroll-element.fixture.js";
import { FakeScrollPage } from "../fixtures/fake-scroll-page.fixture.js";
import { FakeScrollRoot } from "../fixtures/fake-scroll-root.fixture.js";

@TestClass
export class WebViewHistorySwipeTests {
  private static readonly FINGERS: readonly number[] = [30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  private static readonly COAST: readonly number[] = [30, 29, 27, 26, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 15, 14];
  private readonly clock: FakeClock = new FakeClock();
  private readonly told: string[] = [];
  private readonly missing: Set<WebViewAction> = new Set();
  private readonly answers: PromiseWithResolvers<boolean>[] = [];
  private readonly asked: number[] = [];
  private isAllowed: boolean = true;
  private readonly swipe: WebViewHistorySwipe = new WebViewHistorySwipe(() => this.isAllowed, t => !this.missing.has(t), t => this.told.push(`show ${t ?? "nothing"}`),
    t => this.told.push(`go ${t}`), (t, signal) => this.clock.waitAsync(t, signal), () => this.clock.now());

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
  @TestData("page begins,window begins,page ends")
  @TestData("window begins,page begins,page ends")
  @TestData("page begins,page ends,window begins")
  public async waitsForTheWindowsEndInWhateverOrderTheTwoScrollsBeganAndLetsThePersonComeBack(order: string): Promise<void> {
    const steps: ReadonlyMap<string, () => void> = new Map([
      ["page begins", (): void => this.swipe.begin()],
      ["page ends", (): void => this.swipe.settle()],
      ["window begins", (): void => this.swipe.beginInWindow()]
    ]);
    for (const step of order.split(","))
      steps.get(step)?.();
    this.inFrame(-300);
    this.answers[0]?.resolve(false);
    await WebViewHistorySwipeTests.drainAsync();
    this.clock.advance(5000);
    await WebViewHistorySwipeTests.drainAsync();
    const whileItRests = this.told.join(",");
    this.inFrame(200);
    this.swipe.settleInWindow();
    this.clock.advance(100);
    await WebViewHistorySwipeTests.drainAsync();

    Assert.areEqual("show Back", whileItRests);
    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public async endsOnceWhenTheWindowsScrollEndsBeforeThePages(): Promise<void> {
    this.swipe.begin();
    this.swipe.beginInWindow();
    this.move(-300);
    this.swipe.settleInWindow();
    this.clock.advance(5000);
    await WebViewHistorySwipeTests.drainAsync();
    const beforeThePages = this.told.join(",");
    await this.endAsync();

    Assert.areEqual("show Back", beforeThePages);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  @TestData(-1, WebViewAction.Back)
  @TestData(1, WebViewAction.Forward)
  public async goesOnceRightAfterTheFingersLiftAndNeverForTheScrollThatGoesOnByItself(direction: number, action: WebViewAction): Promise<void> {
    this.touch();
    this.move(...WebViewHistorySwipeTests.FINGERS.map(t => t * direction));
    await this.liftAsync();
    const afterTheLift = this.told.join(",");
    this.swipe.leavePage();
    this.swipe.begin();
    this.move(...WebViewHistorySwipeTests.COAST.map(t => t * direction));
    this.swipe.notePhase(ScrollPhase.End);
    await this.endAsync();

    Assert.areEqual(`show ${action},show nothing,go ${action}`, afterTheLift);
    Assert.areEqual(afterTheLift, this.told.join(","));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async goesForAFlickAsSoonAsTheScrollThatFollowsItIsLongEnough(): Promise<void> {
    this.touch();
    this.move(-25, -25, -25, -25);
    await this.liftAsync();
    this.move(-60);
    const beforeTheDistance = this.told.join(",");
    this.move(-50);

    Assert.areEqual("", beforeTheDistance);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  public async waitsForTheLiftHoweverLongTheFingersRestAndTheScrollEndsMeanwhile(): Promise<void> {
    this.touch();
    this.move(-120);
    this.swipe.settle();
    await this.passAsync(5000);
    this.swipe.begin();
    this.move(-120);
    this.swipe.settle();
    await this.passAsync(5000);
    const whileItRests = this.told.join(",");
    this.swipe.notePhase(ScrollPhase.Lift);
    await this.passAsync(30);

    Assert.areEqual("show Back", whileItRests);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  @TestData(60, "show Back,show nothing")
  @TestData(20, "show Back,show nothing,go Back")
  public async letsTheScrollDecideWhenTheFingersLiftOnTheirWayBack(coast: number, expected: string): Promise<void> {
    this.touch();
    this.move(-330, 90);
    await this.liftAsync();
    const afterTheLift = this.told.join(",");
    this.move(coast);
    this.swipe.notePhase(ScrollPhase.End);
    await this.endAsync();

    Assert.areEqual("show Back", afterTheLift);
    Assert.areEqual(expected, this.told.join(","));
  }

  @TestMethod
  public async staysWhenThePagesLastWordAboutThePullBackComesAfterTheLift(): Promise<void> {
    this.touch();
    this.move(-300);
    this.swipe.notePhase(ScrollPhase.Lift);
    this.move(150);
    await this.passAsync(30);
    await this.endAsync();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public async goesTwoPagesForTwoQuickSwipesEvenWhenThePageChangesDuringTheSecond(): Promise<void> {
    this.touch();
    this.move(...WebViewHistorySwipeTests.FINGERS.map(t => -t));
    await this.liftAsync();
    this.touch();
    this.move(-150);
    this.swipe.leavePage();
    this.swipe.begin();
    this.move(-150);
    const beforeTheLift = this.told.join(",");
    await this.liftAsync();

    Assert.areEqual("show Back,show nothing,go Back,show Back", beforeTheLift);
    Assert.areEqual("show Back,show nothing,go Back,show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  public async goesRightAwayWhenTheNextTouchComesBeforeThePagesLastWord(): Promise<void> {
    this.touch();
    this.move(-300);
    this.swipe.notePhase(ScrollPhase.Lift);
    this.clock.advance(10);
    this.swipe.notePhase(ScrollPhase.Begin);

    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  @TestData(1000, false)
  @TestData(0, true)
  public async dropsTheSwipeWhenThePageIsLeftForAnotherReasonOrItsFrameHasNoAnswerYet(time: number, isInner: boolean): Promise<void> {
    this.touch();
    this.move(-300);
    await this.liftAsync();
    await this.passAsync(time);
    this.touch();
    if (isInner)
      this.inFrame(-300);
    else
      this.move(-300);
    this.told.length = 0;
    this.swipe.leavePage();
    this.answers[0]?.resolve(false);
    await this.liftAsync();

    Assert.areEqual(isInner ? "" : "show nothing", this.told.join(","));
  }

  @TestMethod
  public async staysWhenTheSystemTakesTheFingersForAnotherGesture(): Promise<void> {
    this.touch();
    this.move(-300);
    this.swipe.notePhase(ScrollPhase.Cancel);
    await this.endAsync();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public async goesOnWithASwipeWhenFingersOnlyRestOnTheTrackpadAfterIt(): Promise<void> {
    this.touch();
    this.move(-300);
    this.swipe.notePhase(ScrollPhase.Lift);
    this.swipe.notePhase(ScrollPhase.Cancel);
    await this.passAsync(30);

    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  @TestData(ScrollPhase.Lift)
  @TestData(ScrollPhase.Coast)
  @TestData(ScrollPhase.End)
  public async countsASwipeWhoseScrollBeginsBeforeTheSystemTellsOfItsFingers(before: ScrollPhase): Promise<void> {
    this.swipe.notePhase(before);
    this.clock.advance(1000);
    this.swipe.begin();
    this.swipe.settle();
    this.swipe.notePhase(ScrollPhase.Begin);
    await this.passAsync(5000);
    this.move(-120);
    this.swipe.begin();
    this.move(-120);
    await this.liftAsync();

    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  @TestData(ScrollPhase.Lift)
  @TestData(ScrollPhase.End)
  public async startsAnewForFingersToldAfterTheirScrollBeganRightAfterAShortSwipe(before: ScrollPhase): Promise<void> {
    this.touch();
    this.move(-120);
    this.swipe.notePhase(ScrollPhase.Lift);
    this.swipe.notePhase(before);
    this.swipe.settle();
    await this.passAsync(50);
    this.swipe.begin();
    await this.passAsync(10);
    this.swipe.notePhase(ScrollPhase.Begin);
    this.move(-120);
    await this.passAsync(500);
    const underTheDistance = this.told.join(",");
    this.move(-120);
    await this.passAsync(500);
    const beforeTheLift = this.told.join(",");
    await this.liftAsync();

    Assert.areEqual("|show Back", `${underTheDistance}|${beforeTheLift}`);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  public async goesOnceAFrameAnswersAfterTheLift(): Promise<void> {
    this.touch();
    this.swipe.settle();
    this.inFrame(-300);
    this.swipe.notePhase(ScrollPhase.Lift);
    this.answers[0]?.resolve(false);
    await WebViewHistorySwipeTests.drainAsync();
    const afterTheAnswer = this.told.join(",");
    await this.passAsync(30);

    Assert.areEqual("show Back", afterTheAnswer);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  public async asksThePagesAroundAFrameForWhatScrolledSinceTheSwipeBegan(): Promise<void> {
    this.clock.advance(700);
    this.swipe.begin();
    this.clock.advance(50);
    this.inFrame(-10);

    Assert.areEqual("700", this.asked.join(","));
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
    const root = isInside ? new FakeScrollElement(500, "visible") : new FakeScrollElement(1000, overflow);
    const scroller = isInside ? new FakeScrollElement(1000, overflow, root) : root;
    scroller.direction = isRightToLeft ? "rtl" : "ltr";
    scroller.overscrollBehaviorX = overscroll;
    const page = new FakeScrollPage(root);

    page.scroll(scroller, left, 1000);

    Assert.areEqual(expected, page.keeps(new FakeScrollElement(500, "visible", scroller), delta, 1001));
  }

  @TestMethod
  @TestData(20, 0, -10, 1000, true)
  @TestData(20, 0, -10, 999, true)
  @TestData(480, 500, 10, 1000, true)
  @TestData(20, 0, -10, 1001, false)
  @TestData(480, 500, 10, 1001, false)
  @TestData(0, 0, -10, 1000, false)
  @TestData(500, 500, 10, 1000, false)
  public keepsTheScrollForWhatIsAroundAFrameThatReachedItsEdgeSinceTheSwipeBegan(before: number, after: number, delta: number, since: number, expected: boolean): void {
    for (const isInside of [false, true]) {
      const root = new FakeScrollElement(isInside ? 500 : 1000, "visible");
      const scroller = isInside ? new FakeScrollElement(1000, "auto", root) : root;
      const page = new FakeScrollPage(root);
      page.scroll(scroller, before, 500);

      page.scroll(scroller, after, 1000);

      Assert.areEqual(expected, page.keeps(new FakeScrollElement(500, "visible", scroller), delta, since));
    }
  }

  @TestMethod
  public hearsTheScrollsInAShadowOnceThePointerWasOverIt(): void {
    const host = new FakeScrollElement(500, "visible");
    const shadow = new FakeScrollRoot(host);
    const wrapper = new FakeScrollElement(1000, "auto");
    const slot = new FakeScrollElement(500, "visible", wrapper);
    const frame = new FakeScrollElement(500, "visible", host);
    wrapper.root = shadow;
    slot.root = shadow;
    frame.assignedSlot = slot;
    wrapper.scrollLeft = 20;
    const page = new FakeScrollPage(host);
    page.point([frame, slot, wrapper, shadow, host]);
    page.point([frame, slot, wrapper, shadow, host]);

    page.scroll(wrapper, 0, 1000);

    Assert.areEqual("true false 1", `${String(page.keeps(frame, -10, 1000))} ${String(page.keeps(frame, -10, 1001))} ${shadow.listeners.length}`);
  }

  @TestMethod
  @TestData(20, 0, -10)
  @TestData(480, 500, 10)
  public remembersEachScrollerOfAShadowThePointerComesTo(before: number, after: number, delta: number): void {
    const host = new FakeScrollElement(500, "visible");
    const shadow = new FakeScrollRoot(host);
    const first = new FakeScrollElement(1000, "auto");
    const second = new FakeScrollElement(1000, "auto");
    const frame = new FakeScrollElement(500, "visible", second);
    for (const element of [first, second, frame])
      element.root = shadow;
    second.scrollLeft = before;
    const page = new FakeScrollPage(host);
    page.point([first, shadow, host]);
    page.point([frame, second, shadow, host]);

    page.scroll(second, after, 1000);

    Assert.areEqual("true false 1", `${String(page.keeps(frame, delta, 1000))} ${String(page.keeps(frame, delta, 1001))} ${shadow.listeners.length}`);
  }

  @TestMethod
  @TestData(500, 10)
  @TestData(0, -10)
  public leavesASwipeFreeOverAScrollerOfAShadowThatStoodAtItsEdgeAllAlong(left: number, delta: number): void {
    const host = new FakeScrollElement(500, "visible");
    const shadow = new FakeScrollRoot(host);
    const first = new FakeScrollElement(1000, "auto");
    const second = new FakeScrollElement(1000, "auto");
    first.root = shadow;
    second.root = shadow;
    second.scrollLeft = left;
    const page = new FakeScrollPage(host);
    page.point([first, shadow, host]);
    page.point([second, shadow, host]);

    page.wheel([second, shadow, host], delta, 1000);

    Assert.areEqual("true", page.isFree);
  }

  @TestMethod
  @TestData(20, 0, -90, "false")
  @TestData(480, 500, 90, "false")
  @TestData(0, 0, -90, "true")
  @TestData(500, 500, 90, "true")
  public leavesAScrollToThePageThatReachesItsEdgeWithTheFirstMove(before: number, after: number, delta: number, expected: string): void {
    const root = new FakeScrollElement(1000, "visible");
    const page = new FakeScrollPage(root);
    page.scroll(root, before, 500);

    root.scrollLeft = after;
    page.wheel([root], delta, 1000);

    Assert.areEqual(expected, page.isFree);
  }

  @TestMethod
  @TestData(1, 0, -90, "true")
  @TestData(1, 0, 90, "true")
  @TestData(2, 100, -90, "false")
  @TestData(2, 100, 90, "false")
  @TestData(2, 0, -90, "true")
  @TestData(2, 0, 90, "false")
  @TestData(2, 250, 90, "true")
  @TestData(2, 250, -90, "false")
  public scrollsAMagnifiedPageToItsEdgeFirst(scale: number, left: number, delta: number, expected: string): void {
    const root = new FakeScrollElement(500, "visible");
    const page = new FakeScrollPage(root);
    page.view.scale = scale;
    page.pan(left, 500);

    page.wheel([root], delta, 1000);

    Assert.areEqual(expected, page.isFree);
  }

  @TestMethod
  public keepsASwipeOverAFrameThatBroughtTheMagnifiedPageToItsEdge(): void {
    const root = new FakeScrollElement(500, "visible");
    const page = new FakeScrollPage(root);
    page.view.scale = 2;
    page.pan(0, 700);

    Assert.areEqual("true,false", [600, 800].map(t => page.keeps(root, -90, t)).join(","));
  }

  @TestMethod
  public takesAPlaceItNeverHeardOfForAScrollOnceOnly(): void {
    const root = new FakeScrollElement(1000, "visible");
    const page = new FakeScrollPage(root);
    root.scrollLeft = 500;

    page.wheel([root], 90, 1000);
    page.wheel([root], 90, 2000);

    Assert.areEqual("false,true", page.isFree);
  }

  @TestMethod
  @TestData(false, "{\"sideways\":-30,\"down\":1,\"isFree\":true,\"isInner\":false}")
  @TestData(true, "{\"sideways\":-30,\"down\":1,\"isFree\":true,\"isInner\":true}")
  public tellsWhetherAFrameTookTheScroll(isInner: boolean, expected: string): void {
    const page = new FakeScrollPage(null, isInner);

    page.wheel([], -30, 1000);

    Assert.areEqual(expected, page.told.join(","));
  }

  private async endAsync(): Promise<void> {
    this.swipe.settle();
    this.clock.advance(100);
    await WebViewHistorySwipeTests.drainAsync();
  }

  private touch(): void {
    this.clock.advance(100);
    this.swipe.notePhase(ScrollPhase.Begin);
    this.swipe.begin();
  }

  private async liftAsync(): Promise<void> {
    this.swipe.notePhase(ScrollPhase.Lift);
    this.swipe.notePhase(ScrollPhase.Coast);
    await this.passAsync(30);
  }

  private async passAsync(milliseconds: number): Promise<void> {
    this.clock.advance(milliseconds);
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
    this.swipe.move({ sideways, down, isFree, isInner, session: String.empty, context: 1 }, since => {
      this.asked.push(since);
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
