/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { ScreenArea, WindowState } from "@noldova/desktop.electron";

@TestClass
export class WindowStateTests {
  private static readonly PRIMARY: ScreenArea = new ScreenArea(0, 0, 1920, 1040);

  @TestMethod
  public keepsAPositionSizeAndMaximizedState(): void {
    const state = new WindowState(-200, 40, 900, 600, true);

    Assert.areEqual(-200, state.x);
    Assert.areEqual(40, state.y);
    Assert.areEqual(900, state.width);
    Assert.areEqual(600, state.height);
    Assert.isTrue(state.isMaximized);
  }

  @TestMethod
  @TestData(100, 80, 1280, 800, "132,112,1280,800")
  @TestData(640, 240, 1280, 800, "0,0,1280,800")
  @TestData(608, 80, 1280, 800, "640,112,1280,800")
  @TestData(100, 208, 1280, 800, "132,240,1280,800")
  @TestData(2560, 200, 1280, 800, "1920,232,1280,800")
  @TestData(1920, 0, 2400, 1300, "1920,0,1920,1040")
  @TestData(-5000, -5000, 1280, 800, "-4968,-4968,1280,800")
  public cascadesANewWindowFromItsSourceWithinTheSourcesDisplay(x: number, y: number, width: number, height: number, expected: string): void {
    const displays = [WindowStateTests.PRIMARY, new ScreenArea(1920, 0, 1920, 1040)];

    const state = WindowState.cascadeFrom(new ScreenArea(x, y, width, height), displays, WindowStateTests.PRIMARY);

    Assert.areEqual(expected, [state.x, state.y, state.width, state.height].join(","));
    Assert.isFalse(state.isMaximized);
  }

  @TestMethod
  public cascadesANewWindowFromASmallerDisplayAtTheLeastSize(): void {
    const state = WindowState.cascadeFrom(new ScreenArea(0, 0, 640, 480), [new ScreenArea(0, 0, 600, 400)], WindowStateTests.PRIMARY);

    Assert.areEqual("0,0,640,480", [state.x, state.y, state.width, state.height].join(","));
  }

  @TestMethod
  public defaultsTo1280By800WithoutAPosition(): void {
    const state = WindowState.createDefault(new ScreenArea(0, 0, 1920, 1040));

    Assert.isNull(state.x);
    Assert.isNull(state.y);
    Assert.areEqual(1280, state.width);
    Assert.areEqual(800, state.height);
    Assert.isFalse(state.isMaximized);
  }

  @TestMethod
  @TestData(1024, 743, 921, 668)
  @TestData(1024, 728, 921, 655)
  @TestData(1366, 728, 1229, 655)
  @TestData(1400, 900, 1260, 800)
  @TestData(1280, 800, 1152, 720)
  @TestData(600, 460, 640, 480)
  public defaultsToNoMoreThanNineTenthsOfTheWorkAreaOnEachSide(areaWidth: number, areaHeight: number, width: number, height: number): void {
    const state = WindowState.createDefault(new ScreenArea(0, 25, areaWidth, areaHeight));

    Assert.areEqual(`,,${width},${height},false`, [state.x, state.y, state.width, state.height, state.isMaximized].join(","));
  }

  @TestMethod
  public needsBothCoordinatesOrNeither(): void {
    Assert.throws(() => new WindowState(10, null, 1280, 800, false), ArgumentException);
    Assert.throws(() => new WindowState(null, 10, 1280, 800, false), ArgumentException);
  }

  @TestMethod
  @TestData(10.5, 0, 1280, 800)
  @TestData(0, 0.5, 1280, 800)
  @TestData(0, 0, 639, 800)
  @TestData(0, 0, 1280, 479)
  @TestData(0, 0, 1280.5, 800)
  @TestData(0, 0, 1280, 800.5)
  public rejectsFractionalCoordinatesAndSizesBelowTheMinimum(x: number, y: number, width: number, height: number): void {
    Assert.throws(() => new WindowState(x, y, width, height, false), ArgumentOutOfRangeException);
  }

  @TestMethod
  public acceptsTheMinimumSize(): void {
    Assert.areEqual(640, new WindowState(null, null, 640, 480, false).width);
  }

  @TestMethod
  public writesAndReadsItsJson(): void {
    const json = new WindowState(-1, 2, 1000, 700, true).toJson();

    Assert.areEqual(JSON.stringify({ x: -1, y: 2, width: 1000, height: 700, maximized: true }), JSON.stringify(json));
    Assert.areEqual(JSON.stringify(json), JSON.stringify(WindowState.fromJson(json).toJson()));
    Assert.isNull(WindowState.fromJson({ x: null, y: null, width: 1280, height: 800, maximized: false }).x);
  }

  @TestMethod
  public growsASavedSizeBelowTheMinimumToIt(): void {
    const state = WindowState.fromJson({ x: 10, y: 20, width: 600, height: 400, maximized: false });

    Assert.areEqual("10,20,640,480", [state.x, state.y, state.width, state.height].join(","));
  }

  @TestMethod
  public refusesSavedJsonThatIsNotAState(): void {
    Assert.areEqual("$.width", Assert.throws(() => WindowState.fromJson({ x: null, y: null, height: 800, maximized: false }), JsonException).path);
    Assert.areEqual("$.x", Assert.throws(() => WindowState.fromJson({ x: 1.5, y: 0, width: 1280, height: 800, maximized: false }), JsonException).path);
    const invalid = Assert.throws(() => WindowState.fromJson({ x: 1, y: null, width: 1280, height: 800, maximized: false }), JsonException);
    Assert.areEqual("$: The saved window state is not valid.", invalid.message);
    Assert.isInstanceOf(invalid.cause, ArgumentException);
  }

  @TestMethod
  public keepsAPositionThatShowsOnADisplay(): void {
    const state = new WindowState(1700, 900, 1280, 800, false);

    Assert.areEqual("1700,900,1280,800", WindowStateTests.describe(state.placeOn([new ScreenArea(0, 0, 1920, 1040), new ScreenArea(1920, 0, 1920, 1040)], WindowStateTests.PRIMARY)));
    Assert.areEqual("1700,900,1280,800", WindowStateTests.describe(state.placeOn([new ScreenArea(-1920, 0, 1920, 1040), new ScreenArea(0, 0, 1920, 1040)], WindowStateTests.PRIMARY)));
  }

  @TestMethod
  public movesBoundsWhoseTopRowLiesOnNoWorkAreaByTheLeastIntoTheDisplayThatShowsMostOfThemAndKeepsOnesWhoseTopRowLiesOnAnother(): void {
    const areas = [new ScreenArea(0, 25, 1920, 1015), new ScreenArea(1920, 25, 1920, 1015)];

    Assert.areEqual("100,25,1280,800", WindowStateTests.describe(new WindowState(100, -200, 1280, 800, false).placeOn(areas, WindowStateTests.PRIMARY)));
    Assert.areEqual("2400,25,1280,800", WindowStateTests.describe(new WindowState(2400, 10, 1280, 800, false).placeOn(areas, WindowStateTests.PRIMARY)));
    Assert.areEqual("2560,25,1280,800", WindowStateTests.describe(new WindowState(3000, -100, 1280, 800, false).placeOn(areas, WindowStateTests.PRIMARY)));
    const single = [new ScreenArea(0, 0, 1920, 1040)];
    Assert.areEqual("640,100,1280,800", WindowStateTests.describe(new WindowState(1915, 100, 1280, 800, false).placeOn(single, WindowStateTests.PRIMARY)));
    Assert.areEqual("640,100,1280,800", WindowStateTests.describe(new WindowState(1761, 100, 1280, 800, false).placeOn(single, WindowStateTests.PRIMARY)));
    Assert.areEqual("1760,100,1280,800", WindowStateTests.describe(new WindowState(1760, 100, 1280, 800, false).placeOn(single, WindowStateTests.PRIMARY)));
    Assert.areEqual("-1120,100,1280,800", WindowStateTests.describe(new WindowState(-1120, 100, 1280, 800, false).placeOn(single, WindowStateTests.PRIMARY)));
    const stacked = [new ScreenArea(0, 0, 1920, 1040), new ScreenArea(0, 1080, 1920, 1040)];
    Assert.areEqual("200,1000,1280,800", WindowStateTests.describe(new WindowState(200, 1000, 1280, 800, false).placeOn(stacked, WindowStateTests.PRIMARY)));
  }

  @TestMethod
  @TestData(1760, 100, true)
  @TestData(1761, 100, false)
  @TestData(100, -1, false)
  @TestData(null, null, false)
  public isInReachWhenEnoughOfTheTopRowLiesOnOneDisplay(x: number | null, y: number | null, expected: boolean): void {
    Assert.areEqual(expected, new WindowState(x, y, 1280, 800, false).isInReach([new ScreenArea(0, 0, 1920, 1040)]));
  }

  @TestMethod
  public centersAPositionThatNoDisplayShowsOnThePrimaryDisplay(): void {
    const placed = new WindowState(4000, 100, 1000, 700, true).placeOn([new ScreenArea(0, 0, 1920, 1040)], WindowStateTests.PRIMARY);

    Assert.areEqual("460,170,1000,700", WindowStateTests.describe(placed));
    Assert.areEqual("460,170,1000,700", WindowStateTests.describe(new WindowState(0, 0, 1000, 700, false).placeOn([], WindowStateTests.PRIMARY)));
  }

  @TestMethod
  public centersAStateWithoutAPositionOnThePrimaryDisplay(): void {
    const state = WindowState.createDefault(WindowStateTests.PRIMARY);

    Assert.areEqual("320,120,1280,800", WindowStateTests.describe(state.placeOn([], WindowStateTests.PRIMARY)));
  }

  @TestMethod
  public keepsASavedSizeThatFitsItsDisplayEvenAboveNineTenths(): void {
    const state = new WindowState(10, 30, 1000, 700, true);

    Assert.areEqual("10,30,1000,700", WindowStateTests.describe(state.placeOn([new ScreenArea(0, 25, 1024, 743)], new ScreenArea(0, 25, 1024, 743))));
  }

  @TestMethod
  public shrinksASavedSizeLargerThanItsDisplayAndCentersItThere(): void {
    const small = new ScreenArea(1920, 25, 1024, 743);
    const placed = new WindowState(1900, 30, 1280, 800, true).placeOn([new ScreenArea(0, 0, 1920, 1040), small], WindowStateTests.PRIMARY);

    Assert.areEqual("1971,62,921,668", WindowStateTests.describe(placed));
  }

  @TestMethod
  public keepsASideAlreadyWithinNineTenthsWhenItShrinks(): void {
    const placed = new WindowState(0, 25, 900, 800, false).placeOn([new ScreenArea(0, 25, 1024, 743)], WindowStateTests.PRIMARY);

    Assert.areEqual("62,62,900,668", WindowStateTests.describe(placed));
  }

  @TestMethod
  public shrinksASizeWithoutAPositionAndCentersItOnThePrimaryDisplay(): void {
    const primary = new ScreenArea(0, 25, 1024, 743);
    const unplaced = new WindowState(null, null, 1280, 800, false).placeOn([primary], primary);
    const lost = new WindowState(4000, 100, 1280, 800, true).placeOn([primary], primary);

    Assert.areEqual("51,62,921,668", WindowStateTests.describe(unplaced));
    Assert.areEqual("51,62,921,668", WindowStateTests.describe(lost));
  }

  private static describe(area: ScreenArea): string {
    return [area.x, area.y, area.width, area.height].join(",");
  }
}
