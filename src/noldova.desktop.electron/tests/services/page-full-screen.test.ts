/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { PageFullScreen, WindowBoundsKeeper } from "@noldova/desktop.electron";

import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

@TestClass
export class PageFullScreenTests {
  @TestMethod
  @TestData("linux", "setFullScreen true|setFullScreen false")
  @TestData("win32", "setFullScreen true|setFullScreen false")
  @TestData("darwin", "setSimpleFullScreen true|setSimpleFullScreen false")
  public fillsTheDisplayForAPageAndPutsTheWindowBackOnceInItsOwnSpaceOnMacos(platform: string, calls: string): void {
    const [window, full] = PageFullScreenTests.create(platform);

    full.leave();
    full.enter(() => undefined);
    full.enter(() => undefined);
    full.leave();
    full.leave();

    Assert.areEqual(calls, window.calls.join("|"));
  }

  @TestMethod
  @TestData("linux", "setFullScreen true|setFullScreen false")
  @TestData("darwin", "setSimpleFullScreen true|setSimpleFullScreen false|maximize")
  public maximizesAWindowAgainThatLeavingFullScreenLeftAtItsNormalSize(platform: string, calls: string): void {
    const [window, full] = PageFullScreenTests.create(platform);
    window.isMaximizedNow = true;

    full.enter(() => undefined);
    full.leave();

    Assert.areEqual(calls, window.calls.join("|"));
    Assert.isTrue(window.isMaximizedNow);
  }

  @TestMethod
  @TestData("darwin", "0,1,2,2,3")
  @TestData("linux", "0,0,0,0,0")
  public givesTheWindowsPageBackTheFocusMacosTakesAsItFillsTheDisplayOnceTheWindowHasIt(platform: string, focuses: string): void {
    const [window, full] = PageFullScreenTests.create(platform);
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

  @TestMethod
  public leavesAWindowThePersonPutInFullScreenAsItIs(): void {
    const [window, full] = PageFullScreenTests.create("linux");
    window.isFullScreenNow = true;

    full.enter(() => undefined);
    full.leave();

    Assert.areEqual(0, window.calls.length);
    Assert.isTrue(window.isFullScreenNow);
  }

  @TestMethod
  public asksOnlyThePageThatIsFullScreenToLeave(): void {
    const [, full] = PageFullScreenTests.create("linux");
    const asked: string[] = [];

    full.askToLeave();
    full.enter(() => asked.push("first"));
    full.enter(() => asked.push("second"));
    full.askToLeave();
    full.leave();
    full.askToLeave();

    Assert.areEqual("first", asked.join("|"));
  }

  @TestMethod
  public touchesNoWindowThatIsGone(): void {
    const [closed, left] = PageFullScreenTests.create("linux");
    const [gone, entered] = PageFullScreenTests.create("linux");

    left.enter(() => undefined);
    closed.destroy();
    left.leave();
    gone.destroy();
    entered.enter(() => undefined);

    Assert.areEqual("setFullScreen true", closed.calls.join("|"));
    Assert.areEqual(0, gone.calls.length);
  }

  private static create(platform: string): [FakeMainProcessWindow, PageFullScreen] {
    const window = new FakeMainProcessWindow({}, 1);
    window.isShown = true;
    return [window, new PageFullScreen(window, new WindowBoundsKeeper(window, new FakeDisplayHost(), 1, new FakeMainProcessLog(), false), platform)];
  }
}
