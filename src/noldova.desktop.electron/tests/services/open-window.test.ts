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
import type { JsonObject } from "@noldova/context.json";
import { type IWindowStateStore, OpenWindow, QuitQuestion, WindowStateNotConnectedException, WindowStateRefusedException } from "@noldova/desktop.electron";
import { CommandRun, Failure, FailureCode, QualifiedName } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeCloseGuard } from "../fixtures/fake-close-guard.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";

class RefusingStore implements IWindowStateStore {
  private readonly failure: Error;

  public constructor(failure: Error) {
    this.failure = failure;
  }

  public readAsync(): Promise<JsonObject | null> {
    return Promise.resolve(null);
  }

  public writeAsync(): Promise<void> {
    return Promise.reject(this.failure);
  }
}

class HidingWindow extends FakeMainProcessWindow {
  public override hide(): void {
    this.calls.push("hide");
    super.hide();
  }
}

@TestClass
export class OpenWindowTests {
  @TestMethod
  public async closesAndRecordsTheLostBoundsWhenTheRuntimeIsUnreachableAtClose(): Promise<void> {
    const failures = [new WindowStateNotConnectedException(),
      new WindowStateRefusedException(new QualifiedName("desktop", "writeWindowBounds"), new Failure(FailureCode.Internal, "The database is busy."))];
    const closed: FakeMainProcessWindow[] = [];
    const log = new FakeMainProcessLog();

    for (const [index, failure] of failures.entries()) {
      const window = new FakeMainProcessWindow({}, index + 1);
      const open = new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32");
      open.markPainted();
      await open.bounds.restoreAsync(new RefusingStore(failure));
      window.close();
      for (const count of [1, 2]) {
        await Condition.waitAsync(() => OpenWindowTests.closeRequests(window).length === count);
        open.coordinator.answer(OpenWindowTests.closeRequests(window).at(-1), true);
      }
      await Condition.waitAsync(() => window.isGone);
      closed.push(window);
    }

    Assert.areEqual(JSON.stringify([true, true]), JSON.stringify(closed.map(t => t.isGone)));
    Assert.areEqual(JSON.stringify([
      "The window closed without saving its bounds, because the runtime could not be reached; the last position is lost: Noldova Desktop Sample is not connected to its runtime.",
      "The window's bounds could not be saved: WindowStateRefusedException: The runtime refused desktop.writeWindowBounds: The database is busy."
    ]), JSON.stringify(log.lines));
  }

  @TestMethod
  public tellsItsGuardWheneverItsPageReportsUnsavedText(): void {
    const guard = new FakeCloseGuard();
    const open = new OpenWindow(new FakeMainProcessWindow({}, 1), new FakeDisplayHost(), new FakeMainProcessLog(), guard, "darwin");

    open.coordinator.setUnsavedText(true);

    Assert.areEqual(1, guard.refreshed.filter(t => t === open).length);
  }

  @TestMethod
  public tellsItsPageEachTimeTheWindowEntersOrLeavesFullScreen(): void {
    const window = new FakeMainProcessWindow({}, 1);
    new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "darwin");

    window.change("enter-full-screen");
    window.change("leave-full-screen");

    Assert.areEqual(JSON.stringify([["desktop:fullScreen", true], ["desktop:fullScreen", false]]), JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:fullScreen")));
  }

  @TestMethod
  public async endsAPagesFullScreenBeforeItAsksThePersonAnythingAndWhenTheWindowLeavesFullScreenOrCloses(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const guard = new FakeCloseGuard();
    guard.canClose = false;
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), guard, "linux");
    const ended: string[] = [];
    let step = "enter";
    open.pageFullScreen.enter(() => ended.push(step));

    step = "clear";
    open.show(null);
    step = "question";
    open.show(new QuitQuestion(["Indexing the project"], true, false));
    step = "ask";
    const asking = open.askAsync();
    open.coordinator.release();
    await asking;
    step = "window left";
    window.change("leave-full-screen");
    step = "close";
    window.close();
    await Condition.waitAsync(() => guard.prompts.length === 1);

    Assert.areEqual("question,ask,window left,close", ended.join(","));
  }

  @TestMethod
  public endsAPagesFullScreenOnEscapeInItsOwnPageAndLeavesEveryOtherKeyToThePage(): void {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux");
    let ends = 0;

    const taken = [window.webContents.pressKey("keyDown", "Escape")];
    open.pageFullScreen.enter(() => {
      ends += 1;
    });
    taken.push(window.webContents.pressKey("keyDown", "a"), window.webContents.pressKey("keyUp", "Escape"));
    const before = ends;
    taken.push(window.webContents.pressKey("keyDown", "Escape"));

    Assert.areEqual("false,false,false,true", taken.join(","));
    Assert.areEqual("0,1", [before, ends].join(","));
  }

  @TestMethod
  @TestData("darwin")
  @TestData("win32")
  public leavesEveryFullPressOfAKeyToThePageAlsoWhenSeveralComeInOneTurnAndAHeldKeyRepeats(platform: string): void {
    const window = new FakeMainProcessWindow({}, 1);
    new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), platform);

    const taken = ["keyDown", "keyUp", "keyDown", "keyUp", "keyDown"].map(t => window.webContents.pressKey(t, "a"));
    taken.push(window.webContents.pressKey("keyDown", "a", true), window.webContents.pressKey("keyDown", "a", true), window.webContents.pressKey("keyUp", "a"));
    taken.push(...["keyDown", "keyUp", "keyDown", "keyUp"].map(t => window.webContents.pressKey(t, "Escape")));

    Assert.isFalse(taken.includes(true));
  }

  @TestMethod
  public tellsItsPageEachTimeTheWindowIsMaximizedOrReturnsToItsNormalSize(): void {
    const window = new FakeMainProcessWindow({}, 1);
    new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux");

    window.change("maximize");
    window.change("unmaximize");

    Assert.areEqual(JSON.stringify([["desktop:maximized", true], ["desktop:maximized", false]]), JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:maximized")));
  }

  @TestMethod
  public tellsItsPageEachTimeTheWindowComesToTheFrontOrLeavesIt(): void {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux");
    const states = [open.isInFront];

    window.change("focus");
    states.push(open.isInFront);
    window.change("blur");
    states.push(open.isInFront);
    window.change("focus");
    window.isGone = true;
    window.change("blur");

    Assert.areEqual("[false,true,false]", JSON.stringify(states));
    Assert.areEqual(JSON.stringify([["desktop:inFront", true], ["desktop:inFront", false], ["desktop:inFront", true]]), JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:inFront")));
  }

  @TestMethod
  public async staysOpenWithoutAskingItsPageToSaveWhileTheGuardKeepsIt(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const guard = new FakeCloseGuard();
    guard.canClose = false;
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), guard, "win32");
    open.markPainted();

    window.close();
    await Condition.waitAsync(() => guard.prompts.length === 1);
    await setImmediate();
    window.close();
    await Condition.waitAsync(() => guard.prompts.length === 2);
    await setImmediate();

    Assert.isFalse(window.isGone);
    Assert.areEqual<unknown>(open, guard.prompts[0]);
    Assert.areEqual(0, window.webContents.sent.filter(t => t[0] === "desktop:closeRequest").length);
  }

  @TestMethod
  public async closesWithoutAskingAPageThatNeitherPaintedNorReportedUnsavedTextInAWindowNotYetShown(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");

    const isKeepingNothing = await open.askAsync();
    window.close();
    await Condition.waitAsync(() => window.isGone);

    Assert.isTrue(isKeepingNothing);
    Assert.areEqual(0, OpenWindowTests.closeRequests(window).length);
  }

  @TestMethod
  @TestData("shown unpainted")
  @TestData("unsaved text")
  public async asksAPageThatHasNotPaintedOnceItsWindowIsShownOrItReportedUnsavedText(state: string): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");
    if (state === "unsaved text")
      open.coordinator.setUnsavedText(true);
    else
      open.showNow();

    const saving = open.saveAsync();
    const [request] = OpenWindowTests.closeRequests(window);
    open.coordinator.answer(request, false);

    Assert.isTrue(Object.isString(request));
    Assert.isFalse(await saving);
  }

  @TestMethod
  public async staysOpenAndNamesWhatThePageCouldNotSaveWhenItsCloseFails(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const guard = new FakeCloseGuard();
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), guard, "win32");
    open.markPainted();

    window.close();
    await Condition.waitAsync(() => OpenWindowTests.closeRequests(window).length === 1);
    open.coordinator.answer(OpenWindowTests.closeRequests(window)[0], true);
    await Condition.waitAsync(() => OpenWindowTests.closeRequests(window).length === 2);
    open.coordinator.answer(OpenWindowTests.closeRequests(window)[1], false, [{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]);
    await Condition.waitAsync(() => guard.failures.length === 1);

    Assert.areEqual("Notes couldn't save", guard.failures.join(","));
    Assert.isFalse(window.isGone);
  }

  @TestMethod
  public async savesForAQuitWithoutClosingAndClosesAtOnceWithoutTheGuardWhenTold(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const guard = new FakeCloseGuard();
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), guard, "win32");
    open.markPainted();

    const refusing = open.saveAsync();
    await Condition.waitAsync(() => OpenWindowTests.closeRequests(window).length === 1);
    open.coordinator.answer(OpenWindowTests.closeRequests(window)[0], false);
    const saving = open.saveAsync();
    await Condition.waitAsync(() => OpenWindowTests.closeRequests(window).length === 2);
    open.coordinator.answer(OpenWindowTests.closeRequests(window)[1], true);
    const results = [await refusing, await saving];
    const isGoneAfterSaving = window.isGone;
    open.closeNow();
    open.closeNow();

    Assert.areEqual("false,true", results.join(","));
    Assert.isFalse(isGoneAfterSaving);
    Assert.isTrue(window.isGone);
    Assert.areEqual(0, guard.prompts.length);
  }

  @TestMethod
  @TestData(true, true, false, "restore,hide,show,focus")
  @TestData(true, false, false, "hide,show,focus")
  @TestData(true, false, true, "focus")
  @TestData(false, true, false, "restore,focus")
  @TestData(false, false, false, "focus")
  public comesForwardOnWaylandByShowingItAgainUnlessFocusedSinceTheCompositorRefusesItWithoutAnActivationToken(isWayland: boolean, isMinimized: boolean, isFocused: boolean, expected: string): void {
    const window = new HidingWindow({}, 1);
    const open = OpenWindowTests.openOn(window, isWayland);
    window.isMinimizedNow = isMinimized;
    window.isFocusedNow = isFocused;

    open.comeForward();

    Assert.areEqual(expected, window.calls.join(","));
  }

  @TestMethod
  public focusesAMinimizedWindowOnWaylandWithoutShowingItAgainForAClickWithAnActivationToken(): void {
    const window = new HidingWindow({}, 1);
    const open = OpenWindowTests.openOn(window, true);
    window.isMinimizedNow = true;

    open.focus();

    Assert.areEqual("restore,focus", window.calls.join(","));
  }

  @TestMethod
  public neitherHidesNorShowsAWindowThatIsNotReadyWhenAskedToComeForward(): void {
    const window = new HidingWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux", true);

    open.comeForward();

    Assert.areEqual(String.empty, window.calls.join(","));
  }

  @TestMethod
  public async reportsWhetherItsPageHasPaintedOrItClosedFirst(): Promise<void> {
    const windows = [new FakeMainProcessWindow({}, 1), new FakeMainProcessWindow({}, 2), new FakeMainProcessWindow({}, 3)];
    const [painted, shown, closed] = windows.map(t => new OpenWindow(t, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32"));

    painted?.markPainted();
    shown?.showNow();
    windows[2]?.destroy();

    Assert.areEqual("true,true,false", (await Promise.all([painted, shown, closed].map(t => t?.whenPaintedAsync()))).join(","));
  }

  @TestMethod
  public async reportsItsPageAsPaintedOnlyOnceItPaintsEvenAfterItWasShownUnpainted(): Promise<void> {
    const windows = [new FakeMainProcessWindow({}, 1), new FakeMainProcessWindow({}, 2)];
    const [shown, closed] = windows.map(t => new OpenWindow(t, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32"));

    shown?.showNow();
    const beforePaint = await Promise.race([shown?.whenPagePaintedAsync(), Promise.resolve("waiting")]);
    shown?.markPainted();
    windows[1]?.destroy();

    Assert.areEqual("waiting", beforePaint);
    Assert.areEqual("true,false", (await Promise.all([shown, closed].map(t => t?.whenPagePaintedAsync()))).join(","));
  }

  @TestMethod
  public recordsOnceHowLongAfterOpeningAPageShownUnpaintedPaints(): void {
    mock.timers.enable({ apis: ["Date"] });
    try {
      const log = new FakeMainProcessLog();
      const [late, onTime] = [1, 2].map(t => new OpenWindow(new FakeMainProcessWindow({}, t), new FakeDisplayHost(), log, new FakeCloseGuard(), "win32"));

      late?.showNow();
      mock.timers.tick(12_345);
      late?.markPainted();
      late?.markPainted();
      onTime?.markPainted();

      Assert.areEqual(JSON.stringify(["The window's page painted 12.345 s after it opened, after the window was shown unpainted."]), JSON.stringify(log.lines));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public showsTheQuestionAndAFailedUpdateToItsPageUnlessTheWindowIsGoneOrItsPageHasCrashed(): void {
    const window = new FakeMainProcessWindow({}, 1);
    const crashed = new FakeMainProcessWindow({}, 2);
    crashed.webContents.crashed = true;
    const gone = new FakeMainProcessWindow({}, 3);
    gone.destroy();
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");

    const shown = open.show(new QuitQuestion(["Indexing the project"], true, false));
    const cleared = open.show(null);
    const told = open.tellUpdateFailure("Another update is under way.");
    const onCrashed = new OpenWindow(crashed, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32").show(null);
    const onGone = new OpenWindow(gone, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32").tellUpdateFailure("Another update is under way.");

    Assert.isTrue(shown && cleared && told);
    Assert.isFalse(onCrashed || onGone);
    Assert.areEqual(
      JSON.stringify([["desktop:quitQuestion", { descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false }], ["desktop:quitQuestion", null], ["desktop:updateFailure", "Another update is under way."]]),
      JSON.stringify(window.webContents.sent));
    Assert.areEqual(0, crashed.webContents.sent.length);
  }

  @TestMethod
  public tellsThatItsPageShowsTheQuestionOrIsGoneOnlyToTheOneWhoFollowsIt(): void {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");
    const told: string[] = [];

    open.markQuestionShown();
    window.webContents.goAway("crashed", 1);
    open.followQuestion(() => told.push("question"), () => told.push("shown"), () => told.push("gone"));
    open.markQuestionShown();
    window.webContents.goAway("crashed", 1);

    Assert.areEqual("shown,gone", told.join(","));
  }

  @TestMethod
  public async showsAWindowWhosePageNeverReportsItsPaintAfterTheLimitAndRecordsWhy(): Promise<void> {
    const pages = [{ loading: false, crashed: false }, { loading: true, crashed: false }, { loading: true, crashed: true }];
    const windows = pages.map((t, i) => {
      const window = new FakeMainProcessWindow({}, i + 1);
      window.webContents.loading = t.loading;
      window.webContents.crashed = t.crashed;
      return window;
    });
    const log = new FakeMainProcessLog();

    for (const window of windows)
      new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32").showUnpaintedWithin(20);
    const isShownEarly = windows.some(t => t.isShown);
    await Condition.waitAsync(() => windows.every(t => t.isShown) && log.lines.length === 3);

    Assert.isFalse(isShownEarly);
    Assert.areEqual(JSON.stringify([["show"], ["show"], ["show"]]), JSON.stringify(windows.map(t => t.calls)));
    Assert.areEqual(JSON.stringify([
      "The window was shown before it was painted, 0.02 s after it opened, because its page loaded but did not report its first paint.",
      "The window was shown before it was painted, 0.02 s after it opened, because its page is still loading.",
      "The window was shown before it was painted, 0.02 s after it opened, because its page has crashed."
    ]), JSON.stringify(log.lines));
  }

  @TestMethod
  public async loadsAPageWhoseAppNeverStartedAgainOnceAndRecordsThatItStillDidNotPaint(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    window.webContents.script = () => Promise.resolve(true);
    const log = new FakeMainProcessLog();
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    try {
      new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32").showUnpaintedWithin(10_000);

      mock.timers.tick(10_000);
      await Promise.resolve();
      await Promise.resolve();
      const afterFirst = window.webContents.calls.join(",");
      mock.timers.tick(10_000);
      await Promise.resolve();
      await Promise.resolve();
      mock.timers.tick(60_000);

      Assert.areEqual("reload", afterFirst);
      Assert.areEqual("reload", window.webContents.calls.join(","));
      Assert.areEqual("document.querySelector(\"nol-window\")?.hasChildNodes() !== true", window.webContents.ran.join("\n"));
      Assert.areEqual([
        "The window was shown before it was painted, 10 s after it opened, because its page loaded but did not report its first paint.",
        "The window's page loaded but its app did not start, so the window loads it again, 10 s after it opened.",
        "The window's page did not report its first paint within 10 s of being loaded again."
      ].join("\n"), log.lines.join("\n"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async loadsAPageThatLostAFileAgainOnceAsItsLoadEnds(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    window.webContents.script = () => Promise.resolve(true);
    const log = new FakeMainProcessLog();
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    try {
      const open = new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32");
      open.watchPageFiles();
      open.showUnpaintedWithin(10_000);

      mock.timers.tick(500);
      for (let ended = 0; ended < 2; ended += 1) {
        window.webContents.stopLoading();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      }
      const atEnd = window.webContents.calls.join(",");
      mock.timers.tick(20_000);
      await Promise.resolve();
      await Promise.resolve();

      Assert.areEqual("reload|reload", `${atEnd}|${window.webContents.calls.join(",")}`);
      Assert.areEqual([
        "The window's page loaded without one of its files, so the window loads it again, 0.5 s after it opened.",
        "The window was shown before it was painted, 10 s after it opened, because its page loaded but did not report its first paint."
      ].join("\n"), log.lines.join("\n"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("its load ended after the limit", false)
  @TestData("its load ended after the limit", true)
  @TestData("it was still asked at the limit", false)
  @TestData("it was still asked at the limit", true)
  public async loadsAPageThatLostAFileAgainOnceAlsoWhenItsAppIsCheckedToo(state: string, isBlank: boolean): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const { webContents } = window;
    const asked = Promise.withResolvers<boolean>();
    webContents.loading = true;
    webContents.script = t => t.includes("nol-window") ? Promise.resolve(isBlank) : asked.promise;
    const log = new FakeMainProcessLog();
    const settleAsync = async (): Promise<void> => {
      for (let turn = 0; turn < 4; turn += 1)
        await Promise.resolve();
    };
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    try {
      const open = new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32");
      open.watchPageFiles();
      open.showUnpaintedWithin(10_000);

      mock.timers.tick(state === "it was still asked at the limit" ? 9_000 : 11_000);
      webContents.stopLoading();
      await settleAsync();
      mock.timers.tick(2_000);
      await settleAsync();
      asked.resolve(true);
      await settleAsync();

      Assert.areEqual("reload", webContents.calls.join(","));
      Assert.areEqual(isBlank ? "its app did not start" : "without one of its files",
        log.lines.filter(t => t.includes("loads it again")).map(t => t.includes("its app did not start") ? "its app did not start" : "without one of its files").join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("it has all its files")
  @TestData("it can't be asked")
  @TestData("it crashed")
  @TestData("its window closed")
  @TestData("its window closed while asked")
  @TestData("it loaded whole before a later load")
  public async leavesALoadedPageAsItIsWhen(state: string): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const log = new FakeMainProcessLog();
    const { webContents } = window;
    webContents.crashed = state === "it crashed";
    webContents.script = () => {
      if (state === "its window closed while asked")
        window.destroy();
      return state === "it can't be asked" ? Promise.reject(new Error("The page is gone.")) : Promise.resolve(state === "its window closed while asked");
    };
    new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32").watchPageFiles();
    if (state === "its window closed")
      window.destroy();

    webContents.stopLoading();
    if (state === "it loaded whole before a later load") {
      webContents.script = () => Promise.resolve(true);
      webContents.stopLoading();
    }
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    Assert.areEqual(["it crashed", "its window closed"].includes(state) ? 0 : 1, webContents.ran.length);
    Assert.areEqual("|", `${webContents.calls.join(",")}|${log.lines.join(",")}`);
  }

  @TestMethod
  public async loadsABlankPageThatStillLoadedAtTheLimitAgainOnceItsLoadEnds(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    window.webContents.script = () => Promise.resolve(true);
    window.webContents.loading = true;
    const log = new FakeMainProcessLog();
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    try {
      new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32").showUnpaintedWithin(10_000);

      mock.timers.tick(10_000);
      await Promise.resolve();
      const atLimit = window.webContents.calls.length;
      mock.timers.tick(1_500);
      for (let ended = 0; ended < 3; ended += 1) {
        window.webContents.stopLoading();
        await Promise.resolve();
        await Promise.resolve();
      }

      Assert.areEqual(0, atLimit);
      Assert.areEqual("reload", window.webContents.calls.join(","));
      Assert.areEqual([
        "The window was shown before it was painted, 10 s after it opened, because its page is still loading.",
        "The window's page loaded but its app did not start, so the window loads it again, 11.5 s after it opened."
      ].join("\n"), log.lines.join("\n"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async saysNothingMoreOnceThePageLoadedAgainPaints(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    window.webContents.script = () => Promise.resolve(true);
    const log = new FakeMainProcessLog();
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    try {
      const open = new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32");
      open.showUnpaintedWithin(10_000);

      mock.timers.tick(10_000);
      await Promise.resolve();
      await Promise.resolve();
      mock.timers.tick(1_000);
      open.markPainted();
      mock.timers.tick(60_000);

      Assert.areEqual("reload", window.webContents.calls.join(","));
      Assert.areEqual("The window's page painted 11 s after it opened, after the window was shown unpainted.", log.lines.slice(2).join("\n"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("its app started")
  @TestData("it can't be asked")
  @TestData("it painted while asked")
  @TestData("its window closed while asked")
  @TestData("it still loads")
  @TestData("it crashed")
  @TestData("it crashed while it still loaded")
  @TestData("it painted while it still loaded")
  @TestData("its window closed while it still loaded")
  @TestData("its app started while it still loaded")
  public async leavesAnUnpaintedPageAsItIsWhen(state: string): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");
    window.webContents.loading = state.endsWith("it still loads") || state.endsWith("while it still loaded");
    window.webContents.crashed = state === "it crashed";
    window.webContents.script = () => {
      if (state === "it painted while asked")
        open.markPainted();
      if (state === "its window closed while asked")
        window.destroy();
      return state === "it can't be asked" ? Promise.reject(new Error("The page is gone.")) : Promise.resolve(!state.startsWith("its app started"));
    };
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    try {
      open.showUnpaintedWithin(10_000);

      mock.timers.tick(10_000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      if (state === "it crashed while it still loaded")
        window.webContents.goAway("crashed");
      if (state === "it painted while it still loaded")
        open.markPainted();
      if (state === "its window closed while it still loaded")
        window.destroy();
      if (state.endsWith("while it still loaded"))
        window.webContents.stopLoading();
      await Promise.resolve();
      await Promise.resolve();

      const asked = ["its app started", "it can't be asked", "it painted while asked", "its window closed while asked", "its app started while it still loaded"];
      Assert.areEqual(asked.includes(state) ? 1 : 0, window.webContents.ran.length);
      Assert.areEqual(String.empty, window.webContents.calls.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async showsAPaintedWindowOnceSettledAndNeverRecordsItAsUnpainted(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const log = new FakeMainProcessLog();
    const open = new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32");
    open.settleWithin(10);
    open.showUnpaintedWithin(30);

    open.markPainted();
    const isShownBeforeSettling = window.isShown;
    const fence = OpenWindowTests.startFence(30);
    await Condition.waitAsync(() => window.isShown && fence.isShown);

    Assert.isFalse(isShownBeforeSettling);
    Assert.areEqual(JSON.stringify(["show"]), JSON.stringify(window.calls));
    Assert.areEqual(0, log.lines.length);
  }

  @TestMethod
  public async showsNothingForAWindowClosedBeforeTheLimit(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const log = new FakeMainProcessLog();
    const open = new OpenWindow(window, new FakeDisplayHost(), log, new FakeCloseGuard(), "win32");
    open.settleWithin(10);
    open.showUnpaintedWithin(20);

    window.destroy();
    const fence = OpenWindowTests.startFence(20);
    await Condition.waitAsync(() => fence.isShown);

    Assert.areEqual("[]", JSON.stringify(window.calls));
    Assert.areEqual(0, log.lines.length);
  }

  @TestMethod
  public async letsAHeldAskCloseWhenItsPageGoesAwayOrReloadsButNotForAnInPageOrFrameNavigation(): Promise<void> {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");
    open.markPainted();

    const gone = await OpenWindowTests.settleHeldAskAsync(open, window, () => window.webContents.goAway("crashed"));
    const reloaded = await OpenWindowTests.settleHeldAskAsync(open, window, () => window.webContents.startLoading());

    Assert.areEqual("waiting,true,waiting,true", [...gone, ...reloaded].join(","));
    Assert.areEqual("Ask,Ask", window.webContents.sent.filter(t => t[0] === "desktop:closeRequest").map(t => t[2]).join(","));
  }

  @TestMethod
  public givesThePageEachCommandOnceInTheOrderTheyCame(): void {
    const window = new FakeMainProcessWindow({}, 1);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32");

    open.giveCommand(new CommandRun(new QualifiedName("notes", "open"), { note: "7" }));
    open.giveCommand(new CommandRun(new QualifiedName("notes", "open"), { note: "8" }));
    const taken = [open.takeCommand(), open.takeCommand(), open.takeCommand()];

    Assert.areEqual(JSON.stringify([{ note: "7" }, { note: "8" }, null]), JSON.stringify(taken.map(t => Object.isNull(t) ? null : t.commandArguments)));
    Assert.areEqual(2, window.webContents.sent.filter(t => t[0] === "desktop:commandWaiting").length);
  }

  private static async settleHeldAskAsync(open: OpenWindow, window: FakeMainProcessWindow, leave: () => void): Promise<readonly string[]> {
    const steps: string[] = [];
    const asking = open.askAsync().then(t => steps.push(String(t)));
    Assert.isTrue(open.coordinator.hold(OpenWindowTests.closeRequests(window).at(-1)));
    window.webContents.startFrameLoading(true);
    window.webContents.startFrameLoading(false);
    await setImmediate();
    steps.push("waiting");
    leave();
    await asking;
    return steps;
  }

  private static openOn(window: FakeMainProcessWindow, isWayland: boolean): OpenWindow {
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux", isWayland);
    open.markPainted();
    open.settle();
    window.calls.splice(0);
    return open;
  }

  private static closeRequests(window: FakeMainProcessWindow): unknown[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:closeRequest").map(t => t[1]);
  }

  private static startFence(milliseconds: number): FakeMainProcessWindow {
    const fence = new FakeMainProcessWindow({}, 99);
    new OpenWindow(fence, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "win32").showUnpaintedWithin(milliseconds);
    return fence;
  }
}
