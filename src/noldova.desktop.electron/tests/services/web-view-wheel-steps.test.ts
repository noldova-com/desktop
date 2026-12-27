/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewWheelSteps } from "../../src/services/web-view-wheel-steps.js";

@TestClass
export class WebViewWheelStepsTests {
  private static readonly DRAG: readonly number[] = [6, 14, 22, 27, 25, 29, 26, 28, 24, 26];
  private static readonly AFTER: readonly number[] = [26, 25, 24, 22, 21, 20, 19, 18, 18, 17, 16, 15, 14, 14, 13, 12, 12, 11, 11, 10, 10, 9, 9, 8, 8, 8, 7, 7, 7, 6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3];
  private readonly steps: WebViewWheelSteps = new WebViewWheelSteps();
  private time: number = 0;

  @TestMethod
  @TestData(1)
  @TestData(-1)
  public stepsOnceForEachDistanceTheFingersGoAndStopsWhereTheScrollOnlySlows(direction: number): void {
    const counted = [...WebViewWheelStepsTests.DRAG, ...WebViewWheelStepsTests.AFTER].map((t, index) => this.count(t * direction, 1, index === 0));
    const told = counted.map((t, index) => t === 0 ? String.empty : `${index} ${t * direction}`).filter(t => t.length > 0);

    Assert.areEqual("5 -1,8 -1", told.join(","));
  }

  @TestMethod
  @TestData(0.25)
  @TestData(1.1)
  @TestData(5)
  public countsTheSameDistanceAtEveryZoomAndOnEveryScreen(zoom: number): void {
    const counted = [1, 2].map(screen => WebViewWheelStepsTests.DRAG.map((t, index) => this.steps.count({ down: t / zoom, notches: Math.trunc(-3 * t / zoom) / 120, ratio: zoom * screen, time: 16 * index, isNew: index === 0 }, zoom)));

    Assert.areEqual("5,8|5,8", counted.map(t => t.flatMap((step, index) => step === 0 ? [] : [index]).join(",")).join("|"));
  }

  @TestMethod
  public goesOnCountingTheSameWhileItsStepsZoomThePage(): void {
    let zoom = 1;
    const sizes = [...WebViewWheelStepsTests.DRAG, ...WebViewWheelStepsTests.AFTER];
    const told = sizes.flatMap((t, index) => {
      const step = this.steps.count({ down: t / zoom, notches: -3 * t / zoom / 120, ratio: zoom * 2, time: 16 * index, isNew: index === 0 }, zoom);
      zoom = step === 0 ? zoom : zoom === 1 ? 0.9 : 0.8;
      return step === 0 ? [] : [index];
    });

    Assert.areEqual("5,8", told.join(","));
  }

  @TestMethod
  public goesOnWhenTheFingersGetFasterAndStartsAnewTheOtherWay(): void {
    const counted = [60, 50, 40, 30, 41, -60, -61].map((t, index) => this.count(t, 1, index === 0));

    Assert.areEqual("0,-1,0,0,0,0,1", counted.map(t => t + 0).join(","));
  }

  @TestMethod
  @TestData(10, 1)
  @TestData(10, -1)
  @TestData(5, 1)
  @TestData(1, 1)
  public goesOnSteppingWhileTheFingersKeepOneSpeed(size: number, direction: number): void {
    const counted = Array.from({ length: 300 / size }, (_, index) => this.count(size * direction, 1, index === 0));
    const told = counted.flatMap((t, index) => t === 0 ? [] : [`${(index + 1) * size} ${t * direction}`]);

    Assert.areEqual("100 -1,200 -1,300 -1", told.join(","));
  }

  @TestMethod
  public countsEachNewScrollFromItsStart(): void {
    const counted = [60, 90, 60, 90].map((t, index) => this.count(t, 1, index % 2 === 0));

    Assert.areEqual("0,-1,0,-1", counted.join(","));
  }

  @TestMethod
  @TestData(1)
  @TestData(0.33)
  @TestData(1.1)
  @TestData(4.5)
  public stepsOnceForEachNotchOfAMouseWheelHoweverFarItScrolls(zoom: number): void {
    const counted = [4, 4, 4, 40, 104].map((t, index) => this.steps.count({ down: t / zoom, notches: Math.trunc(-120 / zoom) / 120, ratio: zoom, time: 100 * index, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1,-1,-1", counted.join(","));
  }

  @TestMethod
  @TestData(8, 200, "5 -1,30 -1")
  @TestData(16, 200, "5 -1,17 -1")
  @TestData(16, 400, "5 -1,30 -1")
  public stopsAsSoonOnAPageThatIsBusyAfterEachStepAndHearsSeveralTurnsAsOne(interval: number, busy: number, expected: string): void {
    const sizes = [...WebViewWheelStepsTests.DRAG, ...WebViewWheelStepsTests.AFTER];
    const told: string[] = [];
    let free = 0;
    let waiting = 0;
    sizes.forEach((size, index) => {
      waiting += size;
      const time = index * interval;
      if (time <= free && (index + 1) * interval <= free && index < sizes.length - 1)
        return;
      const step = this.steps.count({ down: waiting, notches: -3 * waiting / 120, ratio: 1, time, isNew: index === 0 }, 1);
      waiting = 0;
      if (step === 0)
        return;
      told.push(`${index} ${step}`);
      free = time + busy;
    });

    Assert.areEqual(expected, told.join(","));
  }

  @TestMethod
  public goesOnStepsByNotchesWhileThePageStillHasTheZoomBeforeTheLastStep(): void {
    const counted = [[1, 1], [1, 1.1], [1.1, 1.25]].map(([page = 1, zoom = 1], index) => this.steps.count({ down: 40 / page, notches: Math.trunc(-120 / page) / 120, ratio: page * 2, time: 100 * index, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public endsTheNotchesWithTheFirstTurnThatIsNoneAndCountsTheDistanceFromThere(): void {
    const counted = [40, 45, 50, 60, 41, 40].map((t, index) => this.count(t, 1, index === 0));

    Assert.areEqual("-1,0,0,-1,0,0", counted.map(t => t + 0).join(","));
  }

  private count(down: number, zoom: number, isNew: boolean): number {
    this.time += 16;
    return this.steps.count({ down, notches: -3 * down / 120, ratio: zoom, time: this.time, isNew }, zoom);
  }
}
