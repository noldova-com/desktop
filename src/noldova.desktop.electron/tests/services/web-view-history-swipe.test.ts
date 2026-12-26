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

import { WebViewHistorySwipe } from "../../src/services/web-view-history-swipe.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewHistorySwipeTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly told: string[] = [];
  private readonly missing: Set<WebViewAction> = new Set();
  private readonly swipe: WebViewHistorySwipe = new WebViewHistorySwipe(t => !this.missing.has(t), t => this.told.push(`show ${t ?? "nothing"}`), t => this.told.push(`go ${t}`),
    (t, signal) => this.clock.waitAsync(t, signal), () => this.clock.now());
  private at: number = 0;

  @TestMethod
  @TestData(-1, WebViewAction.Back)
  @TestData(1, WebViewAction.Forward)
  public async goesOnceWhenTheFingersLiftPastTheDistance(direction: number, action: WebViewAction): Promise<void> {
    this.swipe.beginInPage(true);
    this.move(100 * direction, 90 * direction);
    Assert.areEqual("", this.told.join(","));

    this.move(110 * direction);
    Assert.areEqual(`show ${action}`, this.told.join(","));

    await this.liftAsync();
    this.move(300 * direction);
    await this.liftAsync();
    Assert.areEqual(`show ${action},show nothing,go ${action}`, this.told.join(","));
  }

  @TestMethod
  public async staysWhenTheFingersMoveBackUnderTheDistanceBeforeTheyLift(): Promise<void> {
    this.swipe.beginInPage(true);
    this.move(-120, -130);
    this.move(40, 30);
    await this.liftAsync();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public async goesDuringTheScrollThatFollowsTheLiftOnceItOnlyGetsSlower(): Promise<void> {
    this.swipe.beginInPage(true);
    this.move(-120, -140, -130, -120, -110, -100, -90, -80, -70, -60, -50, -40);
    const goes = this.told.filter(t => t.startsWith("go"));
    await this.liftAsync();

    Assert.areEqual("go Back", goes.join(","));
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
  }

  @TestMethod
  public staysOpenWhileTheFingersKeepTheirSpeedOrGetFasterAgain(): void {
    this.swipe.beginInPage(true);
    this.move(...Array.from({ length: 20 }, () => -30));
    this.move(...Array.from({ length: 20 }, (_, i) => i % 5 === 0 ? -40 : -20));

    Assert.areEqual("show Back", this.told.join(","));
  }

  @TestMethod
  @TestData(true, false, 0)
  @TestData(true, true, 200)
  @TestData(false, true, 0)
  public async staysWhenThePageScrollsItselfTheScrollGoesDownOrTheMacsSettingIsOff(isAllowed: boolean, isFree: boolean, down: number): Promise<void> {
    this.swipe.beginInPage(isAllowed);
    this.swipe.move({ sideways: 0, down, at: 0, isFree, isNew: true });
    this.move(-300, -300);
    await this.liftAsync();

    Assert.areEqual("", this.told.join(","));
  }

  @TestMethod
  public async hidesTheArrowWhenThePageTakesTheScrollLater(): Promise<void> {
    this.swipe.beginInPage(true);
    this.move(-300);
    this.swipe.move({ sideways: -10, down: 0, at: 100, isFree: false, isNew: false });
    await this.liftAsync();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public async staysWhereThereIsNoPageToGoToAndStartsAnewWithTheNextSwipe(): Promise<void> {
    this.missing.add(WebViewAction.Back);
    this.swipe.beginInPage(true);
    this.move(-300);
    await this.liftAsync();
    this.swipe.beginInPage(true);
    this.move(300);
    await this.liftAsync();

    Assert.areEqual("show Forward,show nothing,go Forward", this.told.join(","));
  }

  @TestMethod
  public async countsWhatThePageTellsAfterTheScrollsEndAndAScrollThatGoesOnRightAway(): Promise<void> {
    for (const amount of [-90, -90, -90]) {
      this.swipe.beginInPage(true);
      this.swipe.endInPage();
      this.clock.advance(20);
      this.move(amount);
    }
    this.swipe.endInPage();
    this.swipe.endInPage();
    const beforeTheEnd = this.told.join(",");
    await this.liftAsync();

    Assert.areEqual("show Back", beforeTheEnd);
    Assert.areEqual("show Back,show nothing,go Back", this.told.join(","));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async leavesASwipeInAnotherSitesFrameOpenWhenThePageAroundItTellsItsScrollsEnd(): Promise<void> {
    this.clock.advance(1);
    this.swipe.moveInFrame({ sideways: -150, down: 0, at: 0, isFree: true, isNew: true }, true);
    this.swipe.beginInPage(false);
    await this.liftAsync();
    this.swipe.moveInFrame({ sideways: -150, down: 0, at: 16, isFree: true, isNew: false }, false);

    Assert.areEqual("show Back", this.told.join(","));
  }

  private async liftAsync(): Promise<void> {
    this.swipe.endInPage();
    this.clock.advance(100);
    for (let turn = 0; turn < 5; turn++)
      await Promise.resolve();
  }

  private move(...amounts: readonly number[]): void {
    for (const sideways of amounts) {
      this.at += 16;
      this.swipe.move({ sideways, down: 0, at: this.at, isFree: true, isNew: false });
    }
  }
}
