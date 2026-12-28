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
      return WebViewWheelStepsTests.DRAG.map((t, index) => steps.count({ down: t / zoom, notches: Math.trunc(-3 * t / zoom) / 120, ratio: zoom * screen, time: index * 16, heard: index * 16, isNew: index === 0 }, zoom));
    });

    Assert.areEqual("0,5,9|0,5,9", counted.map(t => t.flatMap((step, index) => step === 0 ? [] : [index]).join(",")).join("|"));
  }

  @TestMethod
  public goesOnCountingTheSameWhileItsStepsZoomThePage(): void {
    let zoom = 1;
    const told = WebViewWheelStepsTests.DRAG.flatMap((t, index) => {
      const step = this.steps.count({ down: t / zoom, notches: -3 * t / zoom / 120, ratio: zoom * 2, time: index * 16, heard: index * 16, isNew: index === 0 }, zoom);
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
  @TestData(17, 17, 0)
  @TestData(17, 17, 80)
  @TestData(40, 40, 0)
  @TestData(50, 50, 0)
  @TestData(70, 70, 0)
  @TestData(17, 33, 0)
  public zoomsAsFarOnABusyOrSlowPageAsOnALightOne(frame: number, next: number, busy: number): void {
    const spin = Array.from({ length: 70 }, (_, index) => Math.round(25 * 0.96 ** index));

    Assert.areEqual("2,6", [WebViewWheelStepsTests.HARD, spin].map(t => this.scroll(t, [frame, next], busy)).join(","));
  }

  @TestMethod
  @TestData(17, 17, 0, "5,8")
  @TestData(17, 17, 80, "5,6")
  @TestData(40, 40, 0, "5,8")
  @TestData(50, 50, 0, "5,8")
  @TestData(70, 70, 0, "5,4")
  @TestData(17, 33, 0, "5,8")
  public stepsForEachNotchOnABusyOrSlowPageUnlessTheyFollowTooFast(frame: number, next: number, busy: number, expected: string): void {
    const counted = [[5, 10], [8, 7]].map(([notches = 0, pause = 0]) => Array.from({ length: notches * pause }, (_, index) => index % pause < 4 ? 5 : 0));

    Assert.areEqual(expected, counted.map(t => this.scroll(t, [frame, next], busy)).join(","));
  }

  @TestMethod
  @TestData(1)
  @TestData(0.33)
  @TestData(1.1)
  @TestData(4.5)
  public stepsOnceForEachNotchOfAMouseWheelHoweverFarItScrolls(zoom: number): void {
    const counted = [4, 4, 4, 40, 104].map((t, index) => this.steps.count({ down: t / zoom, notches: Math.trunc(-120 / zoom) / 120, ratio: zoom, time: index * 16, heard: index * 16, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public goesOnStepsByNotchesWhileThePageStillHasTheZoomBeforeTheLastStep(): void {
    const counted = [[1, 1], [1, 1.1], [1.1, 1.25]].map(([page = 1, zoom = 1], index) => this.steps.count({ down: 40 / page, notches: Math.trunc(-120 / page) / 120, ratio: page * 2, time: index * 16, heard: index * 16, isNew: index === 0 }, zoom));

    Assert.areEqual("-1,-1,-1", counted.join(","));
  }

  @TestMethod
  public endsTheNotchesWithTheFirstTurnThatIsNoneAndCountsTheDistanceFromThere(): void {
    Assert.areEqual("-1,0,0,-1,0,-1", this.countAll("40,45,50,60,41,40", 16));
  }

  private count(down: number, time: number, isNew: boolean): number {
    return this.steps.count({ down, notches: -3 * down / 120, ratio: 1, time, heard: time, isNew }, 1);
  }

  private countAll(sizes: string, pause: number): string {
    return sizes.split(",").map((t, index) => this.count(Number(t), index * pause, index === 0) + 0).join(",");
  }

  private scroll(sizes: readonly number[], [frame, next]: readonly [number, number], busy: number): number {
    const page = new FakeWheelPage();
    const steps = new WebViewWheelSteps();
    page.hold(true);
    let left = sizes.map((down, index) => ({ down, time: 1000 + index * 17 })).filter(t => t.down > 0);
    let sent: typeof left = [];
    let told = 0;
    for (let at = 1000, round = 0; left.length + sent.length > 0; at += round % 2 === 0 ? frame : next) {
      round += 1;
      const [first, ...rest] = [...sent, ...left.filter(t => t.time < at)];
      left = left.filter(t => t.time >= at);
      sent = rest.length === 0 ? [] : [{ down: rest.reduce((sum, t) => sum + t.down, 0), time: rest.at(-1)?.time ?? at }];
      if (Object.isUndefined(first))
        continue;
      const zoom = 1.1 ** told;
      page.block(at);
      page.turn(first.time, { deltaY: first.down / zoom, wheelDeltaY: -3 * first.down / zoom });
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
