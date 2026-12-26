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

@TestClass
export class WebViewHistorySwipeTests {
  private readonly told: string[] = [];
  private readonly missing: Set<WebViewAction> = new Set();
  private readonly swipe: WebViewHistorySwipe = new WebViewHistorySwipe(t => !this.missing.has(t), t => this.told.push(`show ${t ?? "nothing"}`), t => this.told.push(`go ${t}`), () => this.at);
  private at: number = 0;

  @TestMethod
  @TestData(-1, WebViewAction.Back)
  @TestData(1, WebViewAction.Forward)
  public goesOnceWhenTheFingersLiftPastTheDistance(direction: number, action: WebViewAction): void {
    this.swipe.beginInPage(true);
    this.move(100 * direction, 90 * direction);
    Assert.areEqual("", this.told.join(","));

    this.move(110 * direction);
    Assert.areEqual(`show ${action}`, this.told.join(","));

    this.swipe.endInPage();
    this.move(300 * direction);
    this.swipe.endInPage();
    Assert.areEqual(`show ${action},show nothing,go ${action}`, this.told.join(","));
  }

  @TestMethod
  public staysWhenTheFingersMoveBackUnderTheDistanceBeforeTheyLift(): void {
    this.swipe.beginInPage(true);
    this.move(-120, -130);
    this.move(40, 30);
    this.swipe.endInPage();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public goesDuringTheScrollThatFollowsTheLiftOnceItOnlyGetsSlower(): void {
    this.swipe.beginInPage(true);
    this.move(-120, -140, -130, -120, -110, -100, -90, -80, -70, -60, -50, -40);
    const goes = this.told.filter(t => t.startsWith("go"));
    this.swipe.endInPage();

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
  public staysWhenThePageScrollsItselfTheScrollGoesDownOrTheMacsSettingIsOff(isAllowed: boolean, isFree: boolean, down: number): void {
    this.swipe.beginInPage(isAllowed);
    this.swipe.move({ sideways: 0, down, at: 0, isFree, isNew: true });
    this.move(-300, -300);
    this.swipe.endInPage();

    Assert.areEqual("", this.told.join(","));
  }

  @TestMethod
  public hidesTheArrowWhenThePageTakesTheScrollLater(): void {
    this.swipe.beginInPage(true);
    this.move(-300);
    this.swipe.move({ sideways: -10, down: 0, at: 100, isFree: false, isNew: false });
    this.swipe.endInPage();

    Assert.areEqual("show Back,show nothing", this.told.join(","));
  }

  @TestMethod
  public staysWhereThereIsNoPageToGoToAndStartsAnewWithTheNextSwipe(): void {
    this.missing.add(WebViewAction.Back);
    this.swipe.beginInPage(true);
    this.move(-300);
    this.swipe.endInPage();
    this.swipe.beginInPage(true);
    this.move(300);
    this.swipe.endInPage();

    Assert.areEqual("show Forward,show nothing,go Forward", this.told.join(","));
  }

  private move(...amounts: readonly number[]): void {
    for (const sideways of amounts) {
      this.at += 16;
      this.swipe.move({ sideways, down: 0, at: this.at, isFree: true, isNew: false });
    }
  }
}
