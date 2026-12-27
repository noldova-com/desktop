/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewWheelTurn } from "../../src/interfaces/i-web-view-wheel-turn.js";
import { Resources } from "../../src/resources.js";
import { WebViewWheelSteps } from "../../src/services/web-view-wheel-steps.js";
import { CountedWheelTurn } from "../fixtures/counted-wheel-turn.fixture.js";
import { FakeWheelPage } from "../fixtures/fake-wheel-page.fixture.js";
import { WheelRecording } from "../fixtures/wheel-recording.fixture.js";

@TestClass
export class WebViewWheelStepsTests {
  private static readonly DRAG: readonly number[] = [6, 14, 22, 27, 25, 29, 26, 28, 24, 26];
  private readonly steps: WebViewWheelSteps = new WebViewWheelSteps();

  @TestMethod
  @TestData("plain", "0 turns, 0 in, 0 out")
  @TestData("slow", "107 turns, 0 in, 3 out")
  @TestData("fast", "170 turns, 63 in, 32 out")
  @TestData("uneven", "324 turns, 88 in, 53 out")
  @TestData("short", "136 turns, 0 in, 19 out")
  @TestData("rest", "155 turns, 81 in, 0 out")
  @TestData("join", "206 turns, 63 in, 11 out")
  @TestData("coast", "108 turns, 29 in, 40 out")
  @TestData("touch", "266 turns, 121 in, 41 out")
  public zoomsAsFarAsARecordedMouseWheelGoesWithCmdAndWithoutAStopWhileItMoves(name: string, expected: string): void {
    const counted = this.play(name);
    const stops = counted.filter(t => t.step === 0 && Math.abs(t.down) >= Resources.wheelZoomDistance);

    Assert.areEqual(expected, `${counted.length} turns, ${counted.filter(t => t.step > 0).length} in, ${counted.filter(t => t.step < 0).length} out`);
    Assert.areEqual(0, stops.length);
    Assert.isTrue(counted.every(t => t.step === 0 || Math.sign(t.step) === -Math.sign(t.down)));
  }

  @TestMethod
  public zoomsOnThroughASlowScrollWithPauses(): void {
    const told = this.play("slow").filter(t => t.step !== 0).map(t => t.time);

    Assert.areEqual("1187,2003,3950", told.join(","));
  }

  @TestMethod
  @TestData(0.25)
  @TestData(1.1)
  @TestData(5)
  public countsTheSameDistanceAtEveryZoomAndOnEveryScreen(zoom: number): void {
    const counted = [1, 2].map(screen => {
      const steps = new WebViewWheelSteps();
      return WebViewWheelStepsTests.DRAG.map((t, index) => steps.count({ down: t / zoom, notches: Math.trunc(-3 * t / zoom) / 120, ratio: zoom * screen, isNew: index === 0 }, zoom));
    });

    Assert.areEqual("3,7|3,7", counted.map(t => t.flatMap((step, index) => step === 0 ? [] : [index]).join(",")).join("|"));
  }

  @TestMethod
  public goesOnCountingTheSameWhileItsStepsZoomThePage(): void {
    let zoom = 1;
    const told = WebViewWheelStepsTests.DRAG.flatMap((t, index) => {
      const step = this.steps.count({ down: t / zoom, notches: -3 * t / zoom / 120, ratio: zoom * 2, isNew: index === 0 }, zoom);
      zoom = step === 0 ? zoom : zoom === 1 ? 0.9 : 0.8;
      return step === 0 ? [] : [index];
    });

    Assert.areEqual("3,7", told.join(","));
  }

  @TestMethod
  @TestData("60,-1,-48,-1", "-1,0,0,1")
  @TestData("30,-60,-20", "0,0,1")
  @TestData("60,40,10,50", "-1,0,0,-1")
  public stepsBackOnlyAfterHalfAStepTheOtherWayAndLosesNothingItHasntUsed(sizes: string, expected: string): void {
    const counted = sizes.split(",").map((t, index) => this.count(Number(t), 1, index === 0));

    Assert.areEqual(expected, counted.map(t => t + 0).join(","));
  }

  @TestMethod
  @TestData(10, 1)
  @TestData(10, -1)
  @TestData(5, 1)
  @TestData(1, 1)
  public stepsAfterHalfAStepAndThenOnceForEachWholeOneAtOneSpeed(size: number, direction: number): void {
    const counted = Array.from({ length: 300 / size }, (_, index) => this.count(size * direction, 1, index === 0));
    const told = counted.flatMap((t, index) => t === 0 ? [] : [`${(index + 1) * size} ${t * direction}`]);

    Assert.areEqual("50 -1,150 -1,250 -1", told.join(","));
  }

  @TestMethod
  public addsShortScrollsUp(): void {
    const counted = [20, 20, 20, 90].map(t => this.count(t, 1, true));

    Assert.areEqual("0,0,-1,-1", counted.join(","));
  }

  @TestMethod
  public takesOneStepForATurnThatABusyPageHeardLate(): void {
    const counted = [340, 5, 5].map((t, index) => this.count(t, 1, index === 0));

    Assert.areEqual("-1,0,-1", counted.join(","));
  }

  @TestMethod
  @TestData(1)
  @TestData(0.33)
  @TestData(1.1)
  @TestData(4.5)
  public stepsOnceForEachNotchOfAMouseWheelHoweverFarItScrolls(zoom: number): void {
    const counted = [4, 4, 4, 40, 104].map((t, index) => this.steps.count({ down: t / zoom, notches: Math.trunc(-120 / zoom) / 120, ratio: zoom, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public goesOnStepsByNotchesWhileThePageStillHasTheZoomBeforeTheLastStep(): void {
    const counted = [[1, 1], [1, 1.1], [1.1, 1.25]].map(([page = 1, zoom = 1], index) => this.steps.count({ down: 40 / page, notches: Math.trunc(-120 / page) / 120, ratio: page * 2, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public endsTheNotchesWithTheFirstTurnThatIsNoneAndCountsTheDistanceFromThere(): void {
    const counted = [40, 45, 50, 60, 41, 40].map((t, index) => this.count(t, 1, index === 0));

    Assert.areEqual("-1,0,-1,-1,0,0", counted.map(t => t + 0).join(","));
  }

  private count(down: number, zoom: number, isNew: boolean): number {
    return this.steps.count({ down, notches: -3 * down / 120, ratio: zoom, isNew }, zoom);
  }

  private play(name: string): readonly CountedWheelTurn[] {
    const page = new FakeWheelPage();
    page.hold(true);
    let last = 0;
    return WheelRecording.read(name).flatMap(({ time, down, hasCmd, isFree }) => {
      if (time - last > Resources.wheelZoomEndTime)
        page.rest();
      last = time;
      const heard = page.told.length;
      page.turn(time, { deltaY: down, wheelDeltaY: -3 * down, metaKey: hasCmd, cancelable: isFree });
      return page.told.slice(heard).map(t => {
        const turn: IWebViewWheelTurn = JSON.parse(t);
        return new CountedWheelTurn(time, down, this.steps.count(turn, 1));
      });
    });
  }
}
