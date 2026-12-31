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
import { FakeWindowCover } from "../fixtures/fake-window-cover.fixture.js";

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
  public readonly cover: FakeWindowCover = new FakeWindowCover(this.window.calls);

  public constructor(platform: string, isCovered: boolean = false) {
    this.window.isShown = true;
    this.full = new PageFullScreen(this.window, this.bounds, platform, isCovered ? this.cover : null);
  }
}

@TestClass
export class PageFullScreenTests {
  private static readonly ANSWER_LIMIT: number = 3_000;
  private static readonly COVER_LIMIT: number = 2_000;
  private static readonly COVER_SHOW_LIMIT: number = 500;

  @TestMethod
  @TestData("linux")
  @TestData("win32")
  @TestData("darwin")
  public fillsTheDisplayForAPageAndPutsTheWindowBackOnceWithTheSystemsOwnFullScreen(platform: string): void {
    const { window, full } = new FullScreenWindow(platform);

    full.leave();
    full.enter(() => undefined);
    full.enter(() => undefined);
    full.leave();
    full.leave();

    Assert.areEqual("setFullScreen true|setFullScreen false", window.calls.join("|"));
  }

  @TestMethod
  @TestData("linux", "enter,leave", "800,1920")
  @TestData("darwin", "enter,entered,leave,left", "800,800,800,1920")
  @TestData("darwin", "enter,leave,entered,left", "800,800,800,1920")
  @TestData("darwin", "enter,entered,leave,enter,left,entered,leave,left", "800,800,800,800,800,800,800,1920")
  @TestData("darwin", "enter,leave,enter,entered,left,entered,leave,left", "800,800,800,800,800,800,800,1920")
  @TestData("darwin", "enter,leave,enter,leave,entered,left,entered,left", "800,800,800,800,800,800,800,1920")
  @TestData("darwin", "enter,left,entered,leave,left", "800,800,800,800,1920")
  @TestData("darwin", "enter,entered,left", "800,800,1920")
  @TestData("darwin", "enter,maximize,will-move,leave,will-move", "800,800,800,800,1920")
  @TestData("darwin", "enter,entered,leave,will-resize,left", "800,800,800,800,1920")
  @TestData("darwin", "enter,leave,will-resize,enter,entered,leave,left", "800,800,1920,1920,1920,1920,1920")
  @TestData("darwin", "enter,leave,enter,entered,leave,left,will-resize", "800,800,800,800,800,800,1920")
  @TestData("darwin", "enter,will-resize,leave,will-resize", "800,800,800,1920")
  @TestData("darwin", "enter,leave,wait", "800,800,1920")
  @TestData("darwin", "enter,wait,entered,wait,leave,wait,left", "800,800,800,800,800,800,1920")
  @TestData("darwin", "enter,leave,maximize,enter,entered,leave,left", "800,800,1920,1920,1920,1920,1920")
  public async savesAWindowAsItWasUntilTheSystemHasPutItBackHoweverSoonItsPagesComeAndGoAsync(platform: string, steps: string, expected: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, bounds } = new FullScreenWindow(platform);
      const store = new LastStateStore();
      bounds.begin(store, new WindowState(10, 20, 800, 600, false));
      window.reportsFullScreen = false;
      const widths: unknown[] = [];

      for (const step of steps.split(",")) {
        if (step === "enter")
          full.enter(() => full.leave());
        else if (step === "leave")
          full.leave();
        else if (step === "wait")
          mock.timers.tick(PageFullScreenTests.ANSWER_LIMIT);
        else
          window.change(step === "entered" ? "enter-full-screen" : step === "left" ? "leave-full-screen" : step);
        window.bounds = { x: 0, y: 0, width: 1920, height: 1080 };
        await bounds.saveAsync();
        widths.push(store.value?.["width"]);
      }

      Assert.areEqual(expected, widths.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("leave", false)
  @TestData("person", false)
  @TestData("leave", true)
  public movesTheWindowBackOnMacosWhenTheSystemLeftItElsewhereOnceItHasLeft(way: string, isEnteredAgain: boolean): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin");
      window.reportsFullScreen = false;
      full.enter(() => full.leave());
      window.change("enter-full-screen");
      window.bounds = { x: 320, y: 76, width: 900, height: 600 };
      if (way === "leave")
        full.leave();
      if (isEnteredAgain)
        full.enter(() => full.leave());
      window.calls.length = 0;

      window.change("will-resize");
      window.change("leave-full-screen");

      Assert.areEqual(isEnteredAgain ? String.empty : "setBounds {\"x\":100,\"y\":80,\"width\":1280,\"height\":800}", window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public movesTheWindowBackAfterAPageThatTriedAgainOnceMacosHadRefusedTheFullScreen(): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin");
      window.reportsFullScreen = false;
      full.enter(() => undefined);
      full.leave();
      full.enter(() => undefined);
      window.change("enter-full-screen");
      window.bounds = { x: 320, y: 76, width: 900, height: 600 };
      full.leave();
      window.change("will-resize");
      window.change("leave-full-screen");
      window.calls.length = 0;

      mock.timers.tick(PageFullScreenTests.ANSWER_LIMIT);

      Assert.areEqual("setBounds {\"x\":100,\"y\":80,\"width\":1280,\"height\":800}", window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public leavesThePersonsOwnFullScreenAloneAfterMacosRefusedAPages(): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin");
      window.reportsFullScreen = false;
      full.enter(() => undefined);
      full.leave();
      mock.timers.tick(PageFullScreenTests.ANSWER_LIMIT);
      window.calls.length = 0;

      window.isFullScreenNow = true;
      window.change("enter-full-screen");
      full.enter(() => undefined);
      full.leave();

      Assert.areEqual(String.empty, window.calls.join("|"));
      Assert.isTrue(window.isFullScreenNow);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("will-resize", "leave,wait", 900)
  @TestData("will-resize", "wait,leave", 900)
  @TestData("will-move", "leave,wait", 900)
  @TestData("will-move", "wait,leave", 900)
  @TestData("maximize", "leave,wait", 900)
  @TestData("maximize", "wait,leave", 900)
  @TestData("nothing", "wait,leave", 900)
  @TestData("destroy", "leave,wait", null)
  @TestData("destroy", "wait,leave", null)
  public async leavesAWindowWhereThePersonPutItWhileMacosRefusedThePageInItAsync(event: string, steps: string, saved: number | null): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, bounds } = new FullScreenWindow("darwin");
      const store = new LastStateStore();
      bounds.begin(store, new WindowState(10, 20, 800, 600, false));
      window.reportsFullScreen = false;
      full.enter(() => undefined);
      window.isFullScreenNow = false;
      if (event === "destroy")
        window.destroy();
      else
        window.change(event);
      window.bounds = { x: 320, y: 76, width: 900, height: 600 };
      window.calls.length = 0;

      for (const step of steps.split(","))
        if (step === "leave")
          full.leave();
        else
          mock.timers.tick(PageFullScreenTests.ANSWER_LIMIT);

      await bounds.saveAsync();

      Assert.areEqual(String.empty, window.calls.join("|"));
      Assert.areEqual(saved, store.value?.["width"] ?? null);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public fillsTheDisplayAgainForAPageThatComesWhileMacosStillMovesTheWindow(): void {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin");
      window.reportsFullScreen = false;

      full.enter(() => undefined);
      full.leave();
      window.isFullScreenNow = true;
      full.enter(() => undefined);

      Assert.areEqual("setFullScreen true|setFullScreen false|setFullScreen true", window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("linux", "setFullScreen true|setFullScreen false")
  @TestData("darwin", "setFullScreen true")
  public endsThePageWhenThePersonTakesTheWindowOutOfFullScreen(platform: string, calls: string): void {
    const { window, full } = new FullScreenWindow(platform);
    const ended: string[] = [];
    full.enter(() => {
      ended.push("page");
      full.leave();
    });

    window.change("leave-full-screen");
    window.change("leave-full-screen");

    Assert.areEqual("page", ended.join("|"));
    Assert.areEqual(calls, window.calls.join("|"));
  }

  @TestMethod
  @TestData("linux", "setFullScreen true|setFullScreen false|maximize")
  @TestData("darwin", "setFullScreen true|setFullScreen false")
  public maximizesAWindowAgainThatLeavingFullScreenLeftAtItsNormalSizeAndLeavesThatToMacos(platform: string, calls: string): void {
    const { window, full } = new FullScreenWindow(platform);
    window.isMaximizedNow = true;

    full.enter(() => undefined);
    window.isMaximizedNow = false;
    full.leave();

    Assert.areEqual(calls, window.calls.join("|"));
  }

  @TestMethod
  @TestData("linux", "enter,leave", "setFullScreen true|setFullScreen false")
  @TestData("darwin", "enter", "show|setFullScreen true")
  @TestData("darwin", "enter,entered", "show|setFullScreen true|window|page|hide")
  @TestData("darwin", "enter,entered,leave", "show|setFullScreen true|window|page|hide|show|setFullScreen false")
  @TestData("darwin", "enter,entered,leave,left", "show|setFullScreen true|window|page|hide|show|setFullScreen false|window|page|hide")
  @TestData("darwin", "enter,leave,entered,left", "show|setFullScreen true|setFullScreen false|window|page|hide")
  @TestData("darwin", "enter,refuse,maximize", "show|setFullScreen true|hide")
  @TestData("darwin", "enter,limit", "show|setFullScreen true|hide")
  @TestData("darwin", "enter,limit,entered", "show|setFullScreen true|hide")
  @TestData("darwin", "fail,enter,entered", "show|setFullScreen true|window|page|hide")
  @TestData("darwin", "hang,enter,entered", "show|setFullScreen true|window|page")
  @TestData("darwin", "hang,enter,entered,limit", "show|setFullScreen true|window|page|hide")
  @TestData("darwin", "hang,enter,entered,leave,answer", "show|setFullScreen true|window|page|show|setFullScreen false")
  public async coversTheWindowOnMacosFromBeforeItsSizeChangesUntilItsPageHasPaintedAtTheNewOneAsync(platform: string, steps: string, expected: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow(platform, true);
      window.reportsFullScreen = false;
      const hung = Promise.withResolvers<void>();
      let answerAsync = (): Promise<void> => Promise.resolve();
      window.webContents.script = () => {
        window.calls.push("window");
        return Promise.resolve(true);
      };

      for (const step of steps.split(",")) {
        if (step === "enter")
          full.enter(() => full.leave(), () => {
            window.calls.push("page");
            return answerAsync();
          });
        else if (step === "leave")
          full.leave();
        else if (step === "fail")
          answerAsync = () => Promise.reject(new Error("The page has gone."));
        else if (step === "hang")
          answerAsync = () => hung.promise;
        else if (step === "refuse")
          window.isFullScreenNow = false;
        else if (step === "answer")
          hung.resolve();
        else if (step === "limit")
          mock.timers.tick(PageFullScreenTests.COVER_LIMIT);
        else
          window.change(step === "entered" ? "enter-full-screen" : step === "left" ? "leave-full-screen" : step);
        await setImmediate();
      }

      Assert.areEqual(expected, window.calls.filter(t => !t.startsWith("setBounds")).join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async uncoversOnceTheWindowsOwnPageHasPaintedWhenNothingSaysMoreAsync(): Promise<void> {
    const { window, full } = new FullScreenWindow("darwin", true);

    full.enter(() => undefined);
    await setImmediate();
    window.change("enter-full-screen");
    await setImmediate();

    Assert.areEqual("show|setFullScreen true|hide", window.calls.join("|"));
  }

  @TestMethod
  public async tellsMacosOfAChangeAtOnceWhileTheWindowMovesAsync(): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, cover } = new FullScreenWindow("darwin", true);
      window.reportsFullScreen = false;
      full.enter(() => undefined);
      await setImmediate();
      cover.shown = new Promise(() => undefined);
      full.leave();

      Assert.areEqual("show|setFullScreen true|setFullScreen false", window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("coming,enter,leave,painted", "show|hide")
  @TestData("coming,enter,leave,enter,painted", "show|hide|show|setFullScreen true")
  @TestData("enter,entered,coming,leave,enter,painted", "show|setFullScreen true|hide|show|hide")
  @TestData("enter,entered,coming,leave,enter,leave,painted", "show|setFullScreen true|hide|show|show|setFullScreen false")
  public async neverTellsMacosOfAChangeThatIsTakenBackWhileTheCoverIsStillComingAsync(steps: string, expected: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, cover } = new FullScreenWindow("darwin", true);
      window.reportsFullScreen = false;
      const painted = Promise.withResolvers<boolean>();

      for (const step of steps.split(",")) {
        if (step === "entered")
          await setImmediate();
        if (step === "coming")
          cover.shown = painted.promise;
        else if (step === "enter")
          full.enter(() => undefined);
        else if (step === "leave")
          full.leave();
        else if (step === "painted")
          painted.resolve(true);
        else
          window.change("enter-full-screen");
        if (step === "entered" || step === "painted")
          await setImmediate();
      }

      Assert.areEqual(expected, window.calls.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("paint", "show|setFullScreen true")
  @TestData("fail", "show|hide|setFullScreen true")
  @TestData("unready", "show|hide|setFullScreen true")
  @TestData("limit", "show|hide|setFullScreen true")
  @TestData("late", "show|hide|setFullScreen true")
  @TestData("close", "show")
  @TestData("refuse", "show|hide")
  public async changesTheWindowOnMacosOnceTheCoverHasPaintedOrCantAsync(way: string, expected: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, cover } = new FullScreenWindow("darwin", true);
      const painted = Promise.withResolvers<boolean>();
      cover.shown = painted.promise;

      full.enter(() => undefined);
      await setImmediate();
      Assert.areEqual("show", window.calls.join("|"));
      if (way === "fail")
        painted.reject(new Error("The cover has gone."));
      else if (way === "unready")
        painted.resolve(false);
      else if (way === "limit" || way === "late") {
        mock.timers.tick(PageFullScreenTests.COVER_SHOW_LIMIT);
        await setImmediate();
        if (way === "late")
          painted.resolve(true);
      }
      else {
        if (way === "close")
          window.destroy();
        else if (way === "refuse")
          window.change("will-move");
        painted.resolve(true);
      }
      await setImmediate();

      Assert.areEqual(expected, window.calls.filter(t => t !== "destroy").join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("late", "show|hide|setFullScreen true|setFullScreen false")
  @TestData("unready", "show|hide|setFullScreen true|setFullScreen false")
  @TestData("ready", "show|setFullScreen true|setFullScreen false|hide")
  public async decidesOnceWhetherAMoveIsCoveredAlsoWhenItIsTurnedRoundAsync(way: string, expected: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full, cover } = new FullScreenWindow("darwin", true);
      window.reportsFullScreen = false;
      const painted = Promise.withResolvers<boolean>();
      cover.shown = painted.promise;

      full.enter(() => undefined);
      if (way === "late")
        mock.timers.tick(PageFullScreenTests.COVER_SHOW_LIMIT);
      else
        painted.resolve(way === "ready");
      await setImmediate();
      cover.shown = Promise.resolve(true);
      full.leave();
      painted.resolve(true);
      await setImmediate();
      window.change("enter-full-screen");
      await setImmediate();
      window.change("leave-full-screen");
      await setImmediate();

      Assert.areEqual(expected, window.calls.filter(t => !t.startsWith("setBounds")).join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async coversAMoveThatIsTurnedRoundForItsWholeLimitAgainAsync(): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { window, full } = new FullScreenWindow("darwin", true);
      window.reportsFullScreen = false;
      full.enter(() => undefined);
      await setImmediate();
      mock.timers.tick(PageFullScreenTests.COVER_LIMIT - 1);
      full.leave();
      mock.timers.tick(PageFullScreenTests.COVER_LIMIT - 1);
      Assert.areEqual("show|setFullScreen true|setFullScreen false", window.calls.join("|"));
      mock.timers.tick(1);

      Assert.areEqual("show|setFullScreen true|setFullScreen false|hide", window.calls.join("|"));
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
