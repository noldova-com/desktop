/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import type { JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { type IWindowStateStore, PageFullScreen, WindowBoundsKeeper, WindowState } from "@noldova/desktop.electron";

import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

class LastStateStore implements IWindowStateStore {
  public value: JsonObject | null = null;

  public readAsync(): Promise<JsonObject | null> {
    return Promise.resolve(this.value);
  }

  public writeAsync(value: JsonObject): Promise<void> {
    this.value = value;
    return Promise.resolve();
  }
}

class FullScreenWindow {
  public readonly window: FakeMainProcessWindow = new FakeMainProcessWindow({}, 1);
  public readonly bounds: WindowBoundsKeeper = new WindowBoundsKeeper(this.window, new FakeDisplayHost(), 1, new FakeMainProcessLog(), false);
  public readonly full: PageFullScreen;

  public constructor(platform: string) {
    this.window.isShown = true;
    this.full = new PageFullScreen(this.window, this.bounds, platform);
  }
}

@TestClass
export class PageFullScreenTests {
  @TestMethod
  @TestData("linux", "setFullScreen true|setFullScreen false")
  @TestData("win32", "setFullScreen true|setFullScreen false")
  @TestData("darwin", "setSimpleFullScreen true|setSimpleFullScreen false")
  public fillsTheDisplayForAPageAndPutsTheWindowBackOnceInItsOwnSpaceOnMacos(platform: string, calls: string): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow(platform);

      full.leave();
      full.enter(() => undefined);
      full.enter(() => undefined);
      full.leave();
      full.leave();

      Assert.areEqual(calls, window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("will-resize,resized", true, false, 1, false)
  @TestData("moved,resized,will-resize,resized", true, false, 1, false)
  @TestData("will-resize,resized,will-resize,resized", true, false, 1, false)
  @TestData("will-resize,wait,resized", true, false, 1, false)
  @TestData("will-resize,resized", true, true, 0, true)
  @TestData("will-resize,resized", false, false, 0, false)
  @TestData("resized", true, false, 0, false)
  @TestData("resized,maximize", true, false, 0, true)
  @TestData("maximize,will-resize,resized", true, false, 0, true)
  @TestData("will-resize,moved,resized", true, false, 0, true)
  @TestData("will-move,will-resize,resized", true, false, 0, true)
  @TestData("wait,will-resize,resized", true, false, 0, true)
  public async putsAWindowBackThatMacosMaximizesAsItGoesBackAndLeavesAndSavesWhatThePersonDoesWithItAsync(events: string, isMaximized: boolean, isFullScreen: boolean, times: number, isSavedMaximized: boolean): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, bounds } = new FullScreenWindow("darwin");
      const store = new LastStateStore();
      bounds.begin(store, new WindowState(10, 20, 800, 600, false));
      full.enter(() => undefined);
      full.leave();
      window.calls.length = 0;
      window.isMaximizedNow = isMaximized;
      window.isFullScreenNow = isFullScreen;

      for (const event of events.split(","))
        if (event === "wait")
          mock.timers.tick(2000);
        else
          window.change(event);

      Assert.areEqual(Array.from({ length: times }, () => "setBounds {\"x\":10,\"y\":20,\"width\":800,\"height\":600}").join("|"), window.calls.join("|"));
      window.isMaximizedNow = isMaximized && times === 0;
      await bounds.saveAsync();
      Assert.areEqual(isSavedMaximized, store.value?.["maximized"]);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async savesAWindowThatGoesBackOnMacosAsItWasUntilItHasSettledAndThenAsItIsAsync(): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, bounds } = new FullScreenWindow("darwin");
      const store = new LastStateStore();
      bounds.begin(store, new WindowState(10, 20, 800, 600, false));
      full.enter(() => undefined);
      full.leave();
      window.bounds = { x: 0, y: 30, width: 1920, height: 960 };
      const widths: unknown[] = [];

      for (const step of [1999, 1, 1]) {
        mock.timers.tick(step);
        await bounds.saveAsync();
        widths.push(store.value?.["width"]);
      }

      Assert.areEqual("800,1920,1920", widths.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public putsAWindowThatFillsTheDisplayAgainBeforeItHasSettledOnMacosWhereItFirstWas(): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin");
      full.enter(() => undefined);
      full.leave();
      window.bounds = { x: 90, y: 60, width: 1500, height: 900 };
      window.isMaximizedNow = true;

      full.enter(() => undefined);
      full.leave();
      mock.timers.tick(2000);
      full.enter(() => undefined);
      full.leave();

      const round = "setSimpleFullScreen true|setSimpleFullScreen false";
      Assert.areEqual(`${round}|${round}|setBounds {"x":100,"y":80,"width":1280,"height":800}|${round}`, window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public putsAWindowBackOnceItHasFilledTheDisplayWhenItsPageLeavesMeanwhile(): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin");
      window.onFilling = () => full.leave();

      full.enter(() => undefined);

      Assert.areEqual("setSimpleFullScreen true|setSimpleFullScreen false", window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("linux", "setFullScreen true|setFullScreen false")
  @TestData("darwin", "setSimpleFullScreen true|setSimpleFullScreen false|maximize")
  public maximizesAWindowAgainThatLeavingFullScreenLeftAtItsNormalSize(platform: string, calls: string): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow(platform);
      window.isMaximizedNow = true;

      full.enter(() => undefined);
      full.leave();

      Assert.areEqual(calls, window.calls.join("|"));
      Assert.isTrue(window.isMaximizedNow);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("darwin", "0,1,2,2,3")
  @TestData("linux", "0,0,0,0,0")
  public givesTheWindowsPageBackTheFocusMacosTakesAsItFillsTheDisplayOnceTheWindowHasIt(platform: string, focuses: string): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow(platform);
      window.gainFocus();
      const counts = [window.webContents.calls.length];

      full.enter(() => undefined);
      counts.push(window.webContents.calls.length);
      full.leave();
      counts.push(window.webContents.calls.length);
      window.isFocusedNow = false;
      full.enter(() => undefined);
      counts.push(window.webContents.calls.length);
      window.gainFocus();
      window.gainFocus();
      counts.push(window.webContents.calls.length);

      Assert.areEqual(focuses, counts.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public leavesAWindowThePersonPutInFullScreenAsItIs(): void {
    const { window, full } = new FullScreenWindow("linux");
    window.isFullScreenNow = true;

    full.enter(() => undefined);
    full.leave();

    Assert.areEqual(0, window.calls.length);
    Assert.isTrue(window.isFullScreenNow);
  }

  @TestMethod
  public endsOnlyThePageThatIsFullScreenAndSaysWhetherOneWas(): void {
    const { full } = new FullScreenWindow("linux");
    const ended: string[] = [];

    const answers = [full.end()];
    full.enter(() => ended.push("first"));
    full.enter(() => ended.push("second"));
    answers.push(full.end());
    full.leave();
    answers.push(full.end());

    Assert.areEqual("first", ended.join("|"));
    Assert.areEqual("false,true,false", answers.join(","));
  }

  @TestMethod
  @TestData("darwin", "2,1.5,false;4,1.5,false;4,1.5,true")
  @TestData("linux", "0,1.5,false;0,1.5,false;0,1.5,true")
  public async hasTheEngineTellTheWindowsPageItsStateAgainEachTimeMacosFinishesMovingTheWindowAsync(platform: string, expected: string): Promise<void> {
    const { window } = new FullScreenWindow(platform);
    window.webContents.zoomFactor = 1.5;
    const states: string[] = [];
    const readAsync = async (): Promise<void> => {
      await setImmediate();
      states.push([window.webContents.zooms.length, window.webContents.zoomFactor, window.isDestroyed()].join(","));
    };

    window.change("enter-full-screen");
    await readAsync();
    window.change("leave-full-screen");
    await readAsync();
    window.change("leave-full-screen");
    window.destroy();
    await readAsync();

    Assert.areEqual(expected, states.join(";"));
  }

  @TestMethod
  public touchesNoWindowThatIsGone(): void {
    const left = new FullScreenWindow("linux");
    const entered = new FullScreenWindow("linux");

    left.full.enter(() => undefined);
    left.window.destroy();
    left.full.leave();
    entered.window.destroy();
    entered.full.enter(() => undefined);

    Assert.areEqual("setFullScreen true", left.window.calls.join("|"));
    Assert.areEqual(0, entered.window.calls.length);
  }
}
