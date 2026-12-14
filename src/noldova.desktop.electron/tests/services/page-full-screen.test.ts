/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { PageFullScreen, WindowBoundsKeeper } from "@noldova/desktop.electron";

import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

class FullScreenWindow {
  public readonly window: FakeMainProcessWindow = new FakeMainProcessWindow({}, 1);
  public readonly full: PageFullScreen;

  public constructor(platform: string) {
    this.window.isShown = true;
    this.full = new PageFullScreen(this.window, new WindowBoundsKeeper(this.window, new FakeDisplayHost(), 1, new FakeMainProcessLog(), false), platform);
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
      mock.timers.tick(100);
      full.leave();
      full.leave();

      Assert.areEqual(calls, window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("darwin", "1,1,1,1,2,2")
  @TestData("linux", "1,2,3,4,4,4")
  public putsTheWindowBackOnMacosOnlyOnceItHasBeenFilledForAMomentSinceTheSystemWouldMaximizeItOtherwise(platform: string, expected: string): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow(platform);
      const counts: number[] = [];
      const steps: readonly (() => void)[] = [
        () => full.enter(() => undefined),
        () => full.leave(),
        () => full.enter(() => undefined),
        () => {
          full.leave();
          mock.timers.tick(99);
        },
        () => mock.timers.tick(1),
        () => full.leave()
      ];

      for (const step of steps) {
        step();
        counts.push(window.calls.length);
      }

      Assert.areEqual(expected, counts.join(","));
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
      mock.timers.tick(100);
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
      mock.timers.tick(100);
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
