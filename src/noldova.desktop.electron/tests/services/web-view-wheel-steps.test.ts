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
  private static readonly HARD: readonly number[] = [4, 9, 14, 17, 16, 14, 12, 10, 8, 7, 5, 4, 3, 2, 2, 1, 1, 1];
  private readonly steps: WebViewWheelSteps = new WebViewWheelSteps();

  @TestMethod
  @TestData("plain", "0 turns, 0 in, 0 out")
  @TestData("slow", "107 turns, 0 in, 14 out")
  @TestData("fast", "170 turns, 63 in, 34 out")
  @TestData("uneven", "324 turns, 92 in, 56 out")
  @TestData("short", "136 turns, 0 in, 22 out")
  @TestData("rest", "155 turns, 82 in, 0 out")
  @TestData("join", "206 turns, 63 in, 12 out")
  @TestData("coast", "108 turns, 30 in, 40 out")
  @TestData("touch", "266 turns, 123 in, 44 out")
  public zoomsAsFarAsARecordedMouseWheelGoesWithCmdAndWithoutAStopWhileItMoves(name: string, expected: string): void {
    const counted = this.play(name);
    const stops = counted.filter(t => t.step === 0 && Math.abs(t.down) >= Resources.wheelZoomDistance);

    Assert.areEqual(expected, `${counted.length} turns, ${counted.filter(t => t.step > 0).length} in, ${counted.filter(t => t.step < 0).length} out`);
    Assert.areEqual(0, stops.length);
    Assert.isTrue(counted.every(t => t.step === 0 || Math.sign(t.step) === -Math.sign(t.down)));
  }

  @TestMethod
  public stepsAtOnceForEachNotchOfARecordedWheelThatTurnsSlowly(): void {
    const told = this.play("slow").filter(t => t.step !== 0).map(t => t.time);

    Assert.areEqual("0,254,387,453,921,1156,1337,1953,2403,3003,3220,3387,3567,3634", told.join(","));
  }

  @TestMethod
  @TestData("1,1,1,1", "-1,0,0,0")
  @TestData("1,7,10,68", "-1,0,0,0")
  @TestData("1,1,1,6,4,3", "-1,0,0,-1,0,0")
  @TestData("18,15,13,20,16", "-1,0,0,-1,0")
  @TestData("18,15,13,19,16", "-1,0,0,0,0")
  @TestData("2,1,1,3,2", "-1,0,0,0,0")
  @TestData("2,1,1,4,2", "-1,0,0,-1,0")
  public takesAClearRiseAfterAFallAsTheNextNotch(sizes: string, expected: string): void {
    Assert.areEqual(expected, this.countAll(sizes, 16));
  }

  @TestMethod
  @TestData(55, "-1,0,0")
  @TestData(56, "-1,-1,-1")
  public takesATurnAfterAPauseAsTheNextNotch(pause: number, expected: string): void {
    Assert.areEqual(expected, this.countAll("1,1,1", pause));
  }

  @TestMethod
  @TestData("5,4,-1,-1,-1", "-1,0,0,1,0")
  @TestData("5,4,-3,-2", "-1,0,1,0")
  @TestData("5,4,-1,4,3", "-1,0,0,0,0")
  @TestData("6,4,3,2,1,-1,8,6,4", "-1,0,0,0,0,0,-1,0,0")
  @TestData("6,4,3,2,1,-1,-1,8", "-1,0,0,0,0,0,1,-1")
  public stepsBackAtOnceButForASmallTurnOnlyWithTheSecondOne(sizes: string, expected: string): void {
    Assert.areEqual(expected, this.countAll(sizes, 16));
  }

  @TestMethod
  public stepsOnceForANotchThatBeginsWithASmallTurnTheOtherWay(): void {
    this.count(5, 0, true);

    Assert.areEqual("0,-1,0", [-1, 18, 15].map((t, index) => this.count(t, 500 + index * 32, false) + 0).join(","));
  }

  @TestMethod
  @TestData(0.25)
  @TestData(1.1)
  @TestData(5)
  public countsTheSameDistanceAtEveryZoomAndOnEveryScreen(zoom: number): void {
    const counted = [1, 2].map(screen => {
      const steps = new WebViewWheelSteps();
      return WebViewWheelStepsTests.DRAG.map((t, index) => steps.count({ down: t / zoom, notches: Math.trunc(-3 * t / zoom) / 120, ratio: zoom * screen, time: index * 16, busy: 0, isLate: false, isNew: index === 0 }, zoom));
    });

    Assert.areEqual("0,5,9|0,5,9", counted.map(t => t.flatMap((step, index) => step === 0 ? [] : [index]).join(",")).join("|"));
  }

  @TestMethod
  public goesOnCountingTheSameWhileItsStepsZoomThePage(): void {
    let zoom = 1;
    const told = WebViewWheelStepsTests.DRAG.flatMap((t, index) => {
      const step = this.steps.count({ down: t / zoom, notches: -3 * t / zoom / 120, ratio: zoom * 2, time: index * 16, busy: 0, isLate: false, isNew: index === 0 }, zoom);
      zoom = step === 0 ? zoom : zoom === 1 ? 0.9 : 0.8;
      return step === 0 ? [] : [index];
    });

    Assert.areEqual("0,5,9", told.join(","));
  }

  @TestMethod
  @TestData(10, 1)
  @TestData(10, -1)
  @TestData(5, 1)
  @TestData(1, 1)
  public stepsAtOnceAndThenOnceForEachWholeStepAtOneSpeed(size: number, direction: number): void {
    const counted = Array.from({ length: 300 / size }, (_, index) => this.count(size * direction, index * 16, index === 0));
    const told = counted.flatMap((t, index) => t === 0 ? [] : [`${index * size} ${t * direction}`]);

    Assert.areEqual("0 -1,100 -1,200 -1", told.join(","));
  }

  @TestMethod
  public takesOneStepForATurnThatABusyPageHeardLate(): void {
    Assert.areEqual("-1,-1,0,0", this.countAll("5,340,5,5", 16));
  }

  @TestMethod
  @TestData(0, 16)
  @TestData(60, 12)
  @TestData(80, 11)
  public zoomsNoFurtherOnAPageThatIsBusyAfterEachStep(busy: number, least: number): void {
    const spin = Array.from({ length: 120 }, (_, index) => Math.round(48 * 0.97 ** index));
    const slow = Array.from({ length: 8 * 15 }, (_, index) => index % 15 < 4 ? 1 : 0);
    const spun = this.scroll(spin, busy);

    Assert.areEqual(2, this.scroll(WebViewWheelStepsTests.HARD, busy));
    Assert.areEqual(8, this.scroll(slow, busy));
    Assert.isTrue(spun >= least && spun <= 16, String(spun));
  }

  @TestMethod
  @TestData(17, "8,8,8")
  @TestData(40, "7,8,8")
  @TestData(50, "7,8,8")
  public stepsForEachNotchOnAPageThatAlwaysDrawsSlowlyOnceItsPaceIsKnown(frame: number, expected: string): void {
    const soft = [7, 9, 12].map(t => Array.from({ length: 8 * t }, (_, index) => index % t < 4 ? 5 : 0));

    Assert.areEqual(expected, soft.map(t => this.scroll(t, 0, frame)).join(","));
    Assert.areEqual(2, this.scroll(WebViewWheelStepsTests.HARD, 0, frame));
  }

  @TestMethod
  public zoomsNoFurtherForAHardNotchOnAPageThatDrawsLessOftenThanItsQuietLasts(): void {
    Assert.areEqual(2, this.scroll(WebViewWheelStepsTests.HARD, 0, 60));
  }

  @TestMethod
  @TestData(1)
  @TestData(0.33)
  @TestData(1.1)
  @TestData(4.5)
  public stepsOnceForEachNotchOfAMouseWheelHoweverFarItScrolls(zoom: number): void {
    const counted = [4, 4, 4, 40, 104].map((t, index) => this.steps.count({ down: t / zoom, notches: Math.trunc(-120 / zoom) / 120, ratio: zoom, time: index * 16, busy: 0, isLate: false, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public goesOnStepsByNotchesWhileThePageStillHasTheZoomBeforeTheLastStep(): void {
    const counted = [[1, 1], [1, 1.1], [1.1, 1.25]].map(([page = 1, zoom = 1], index) => this.steps.count({ down: 40 / page, notches: Math.trunc(-120 / page) / 120, ratio: page * 2, time: index * 16, busy: 0, isLate: false, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public endsTheNotchesWithTheFirstTurnThatIsNoneAndCountsTheDistanceFromThere(): void {
    Assert.areEqual("-1,0,0,-1,0,-1", this.countAll("40,45,50,60,41,40", 16));
  }

  private count(down: number, time: number, isNew: boolean): number {
    return this.steps.count({ down, notches: -3 * down / 120, ratio: 1, time, busy: 0, isLate: false, isNew }, 1);
  }

  private countAll(sizes: string, pause: number): string {
    return sizes.split(",").map((t, index) => this.count(Number(t), index * pause, index === 0) + 0).join(",");
  }

  private scroll(sizes: readonly number[], busy: number, frame: number = 17): number {
    const page = new FakeWheelPage();
    const steps = new WebViewWheelSteps();
    page.hold(true);
    let left = sizes.map((down, index) => ({ down, time: 1000 + index * 17 })).filter(t => t.down > 0);
    let at = 1000;
    let told = 0;
    while (left.length > 0) {
      page.block(at);
      const heard = left.filter(t => t.time <= at);
      left = left.slice(heard.length);
      const zoom = 1.1 ** told;
      const down = heard.reduce((sum, t) => sum + t.down, 0) / zoom;
      if (down > 0)
        page.turn(heard.at(-1)?.time ?? at, { deltaY: down, wheelDeltaY: -3 * down });
      page.draw();
      at += frame;
      if (down === 0)
        continue;
      const turn: IWebViewWheelTurn = JSON.parse(page.told.at(-1) ?? String.empty);
      if (steps.count(turn, zoom) === 0)
        continue;
      told += 1;
      page.zoom(1.1 ** told);
      at += busy;
    }
    return told;
  }

  private play(name: string): readonly CountedWheelTurn[] {
    const page = new FakeWheelPage();
    page.hold(true);
    let last = 0;
    return WheelRecording.read(name).flatMap(({ time, down, hasCmd, isFree }) => {
      if (time - last > Resources.wheelZoomEndTime)
        page.rest();
      page.pass(time);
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
