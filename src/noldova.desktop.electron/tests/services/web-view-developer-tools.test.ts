/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewToolsDock } from "@noldova/desktop.protocol";

import type { DeveloperToolsLook } from "../../src/models/developer-tools-look.js";
import { DeveloperToolsPlaceStore } from "../../src/services/developer-tools-place-store.js";
import { WebViewDeveloperTools } from "../../src/services/web-view-developer-tools.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { DeveloperToolsLookFixture } from "../fixtures/developer-tools-look.fixture.js";
import type { FakeDeveloperToolsWindow } from "../fixtures/fake-developer-tools-window.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewEngine } from "../fixtures/fake-web-view-engine.fixture.js";

class DeveloperToolsHarness {
  public readonly engine: FakeWebViewEngine = new FakeWebViewEngine();
  public readonly contents: FakeWebViewContents = new FakeWebViewContents(500);
  public readonly file: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly links: string[] = [];
  public readonly reports: boolean[] = [];
  public readonly logs: string[] = [];
  public readonly keys: string[] = [];
  public readonly tools: WebViewDeveloperTools;
  public look: DeveloperToolsLook | null = null;
  public presses: number = 0;

  public constructor(platform: string = "linux") {
    this.contents.title = "Plans";
    this.tools = new WebViewDeveloperTools(this.contents, this.engine, new DeveloperToolsPlaceStore(this.file, t => this.logs.push(t)), new FakeDisplayHost(), platform,
      () => this.contents.getTitle(), () => this.look, t => this.links.push(t), t => this.reports.push(t !== null), () => this.presses += 1, t => this.keys.push(t.key), t => this.logs.push(t));
  }

  public window(index: number = 0): FakeDeveloperToolsWindow {
    const window = this.engine.toolsWindows[index];
    Assert.isDefined(window);
    return window;
  }
}

@TestClass
export class WebViewDeveloperToolsTests {
  @TestMethod
  public async opensAWindowInTheMiddleWithThePagesTitleAndTheAppsLookAndShowsTheSameOneAgain(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    harness.look = DeveloperToolsLookFixture.create();

    const opened = [await harness.tools.openAsync(), await harness.tools.openAsync()];
    const [options] = harness.engine.toolsOptions;
    options?.openLink("https://example.com/next");

    Assert.areEqual("true,true", opened.join(","));
    Assert.areEqual(1, harness.engine.toolsOptions.length);
    Assert.areEqual(JSON.stringify({ x: 460, y: 170, width: 1000, height: 700 }), JSON.stringify(options?.bounds));
    Assert.areEqual("false Developer tools - Plans rgb(16, 32, 48) Garden Sans",
      `${options?.isMaximized} ${options?.title} ${options?.background} ${options?.faces.map(t => t.family).join(",")}`);
    Assert.areEqual("show,show", harness.window().calls.join(","));
    Assert.areEqual(harness.look.toStyles(), harness.window().styles);
    Assert.areEqual("https://example.com/next", harness.links.join(","));
    Assert.areEqual("true", harness.reports.join(","));
  }

  @TestMethod
  public async opensWhereItWasLastAndKeepsItsPlaceAsItCloses(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    harness.file.kept = { x: 300, y: 150, width: 900, height: 600, maximized: true };

    await harness.tools.openAsync();
    harness.window().bounds = { x: 20, y: 30, width: 200, height: 100 };
    harness.window().close();
    await harness.tools.openAsync();

    Assert.areEqual("300,150,900,600", Object.values(harness.engine.toolsOptions[0]?.bounds ?? {}).join(","));
    Assert.areEqual("true,false", harness.engine.toolsOptions.map(t => t.isMaximized).join(","));
    Assert.areEqual(JSON.stringify([{ x: 20, y: 30, width: 640, height: 480, maximized: false, dock: "Bottom", bottomShare: 0.4, sideShare: 0.4 }]), JSON.stringify(harness.file.writes));
    Assert.areEqual("true,false,true", harness.reports.join(","));
  }

  @TestMethod
  public async movesWhereThePersonChoosesAndOpensThereTheNextTime(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    await harness.tools.openAsync(WebViewToolsDock.Window);
    harness.window().hasOwnWindow = true;
    harness.window().bounds = { x: 20, y: 30, width: 700, height: 500 };

    harness.window().choose(WebViewToolsDock.Right);
    await Condition.waitAsync(() => harness.window().calls.length === 3);
    harness.window().close();
    await harness.tools.openAsync();

    Assert.areEqual("Window,Right", harness.engine.toolsOptions.map(t => t.dock).join(","));
    Assert.areEqual("show,move Right 460 170 1000 700 false,show,close", harness.window().calls.join(","));
    Assert.areEqual("20,30,700,500", Object.values(harness.engine.toolsOptions[1]?.bounds ?? {}).join(","));
  }

  @TestMethod
  public async staysWhereItIsWhenThatPlaceIsChosenAgain(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    await harness.tools.openAsync();

    const opened = await harness.tools.openAsync(WebViewToolsDock.Bottom);

    Assert.areEqual("true show,show", `${opened} ${harness.window().calls.join(",")}`);
  }

  @TestMethod
  public async placesAndPicturesTheToolsOnlyWhileTheyAreOpen(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    harness.tools.place({ x: 1, y: 2, width: 3, height: 4 }, false, false);
    const before = await harness.tools.captureAsync();
    await harness.tools.openAsync();

    harness.tools.place({ x: 1, y: 2, width: 3, height: 4 }, true, false);
    const picture = await harness.tools.captureAsync();
    harness.window().captureAsync = () => Promise.reject(new Error("gone"));
    const failed = await harness.tools.captureAsync();

    Assert.areEqual(JSON.stringify([null, "data:image/png;base64,", null]), JSON.stringify([before, picture, failed]));
    Assert.areEqual("show,place 1 2 3 4 true false", harness.window().calls.join(","));
  }

  @TestMethod
  public async tellsOfEachPressInTheTools(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    await harness.tools.openAsync();

    harness.window().pressInside();
    harness.window().pressInside();

    Assert.areEqual(2, harness.presses);
  }

  @TestMethod
  public async logsAPlaceItCantKeepAndKeepsItUntilTheAppEnds(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    harness.file.kept = { x: 300, y: 150, width: 900, height: 600, maximized: false };
    harness.file.writeFailure = new Error("no space");

    await harness.tools.openAsync();
    harness.window().bounds = { x: 20, y: 30, width: 700, height: 500 };
    harness.window().close();
    await harness.tools.openAsync();

    Assert.areEqual("20,30,700,500", Object.values(harness.engine.toolsOptions[1]?.bounds ?? {}).join(","));
    Assert.areEqual("The place of the developer tools' window couldn't be kept, so the app's next start opens them where they were before: Error: no space", harness.logs.join("|"));
  }

  @TestMethod
  public async selectsAnElementInTheWindowItOpensOrHasOpen(): Promise<void> {
    const harness = new DeveloperToolsHarness();

    const inspected = [await harness.tools.inspectAsync(40, 60), await harness.tools.inspectAsync(1, 2)];

    Assert.areEqual("true,true", inspected.join(","));
    Assert.areEqual("inspect 40 60,show,inspect 1 2,show", harness.window().calls.join(","));
  }

  @TestMethod
  public async opensOneWindowForTwoRequestsAtOnce(): Promise<void> {
    const harness = new DeveloperToolsHarness();

    const opened = await Promise.all([harness.tools.openAsync(), harness.tools.inspectAsync(3, 4)]);

    Assert.areEqual("true,true", opened.join(","));
    Assert.areEqual("show,inspect 3 4,show", harness.window().calls.join(","));
    Assert.areEqual("1 true", `${harness.engine.toolsWindows.length} ${harness.reports.join(",")}`);
  }

  @TestMethod
  public async followsThePagesTitleAndTheAppsLookWhileItsWindowIsOpen(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    harness.tools.setTitle("Early");
    harness.tools.applyLook();
    harness.look = DeveloperToolsLookFixture.create();
    harness.tools.applyLook();
    harness.look = null;
    await harness.tools.openAsync();
    const before = [harness.window().title, harness.window().styles];

    harness.look = DeveloperToolsLookFixture.create("rgb(1, 2, 3)");
    harness.tools.applyLook();
    harness.tools.setTitle(" ");

    Assert.areEqual(JSON.stringify(["Developer tools - Plans", null]), JSON.stringify(before));
    Assert.areEqual("Developer tools", harness.window().title);
    Assert.isTrue(harness.window().styles?.includes("rgb(1, 2, 3)") === true);
  }

  @TestMethod
  @TestData("linux", "F12", "F12", "", true)
  @TestData("darwin", "F12", "F12", "", true)
  @TestData("linux", "I", "KeyI", "control,shift", true)
  @TestData("win32", "i", "KeyI", "control,alt", true)
  @TestData("darwin", "i", "KeyI", "meta,alt", true)
  @TestData("darwin", "I", "KeyI", "control,shift", false)
  @TestData("linux", "i", "KeyI", "control", false)
  @TestData("linux", "a", "KeyA", "", false)
  public async closesOnTheToolsOwnKeysAndLeavesEveryOtherToTheTools(
    platform: string, key: string, code: string, modifiers: string, closes: boolean): Promise<void> {
    const harness = new DeveloperToolsHarness(platform);
    await harness.tools.openAsync();
    const window = harness.window();
    const pressed = modifiers.split(",");

    const left = [window.press(key, code, pressed, "keyUp"), window.press(key, code, pressed, "keyDown", true), window.closed];
    const isTaken = window.press(key, code, pressed);
    const isClosedInItsKey = window.closed;
    await setImmediate();

    Assert.areEqual("false,false,false", left.join(","));
    Assert.areEqual([key, key, key].join(","), harness.keys.join(","), "every key is told to the window's record");
    Assert.areEqual(`${closes} false ${closes}`, `${isTaken} ${isClosedInItsKey} ${window.closed}`);
  }

  @TestMethod
  public async closesWithAPageThatCrashedAndOpensAgainForTheNext(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    await harness.tools.openAsync();

    harness.contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    const isClosed = harness.window().closed;
    const reopened = await harness.tools.openAsync();

    Assert.areEqual("true true true,false,true", `${isClosed} ${reopened} ${harness.reports.join(",")}`);
  }

  @TestMethod
  public async closesWithItsPageAndNeverOpensAgain(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    await harness.tools.openAsync();

    harness.contents.emit("destroyed");
    const later = [await harness.tools.openAsync(), await harness.tools.inspectAsync(1, 1)];

    Assert.areEqual("true false,false 1", `${harness.window().closed} ${later.join(",")} ${harness.engine.toolsWindows.length}`);
  }

  @TestMethod
  public async opensNothingForAPageThatIsGoneOrInAnEngineThatHasNoneOrGivesNone(): Promise<void> {
    const gone = new DeveloperToolsHarness();
    gone.contents.destroyed = true;
    const refusing = new DeveloperToolsHarness();
    refusing.engine.openTools = () => Promise.resolve(false);
    const lacking = new DeveloperToolsHarness();
    Object.defineProperty(lacking.engine, "openDeveloperToolsAsync", { value: undefined });

    const opened = [await gone.tools.openAsync(), await refusing.tools.openAsync(), await lacking.tools.inspectAsync(1, 1)];

    Assert.areEqual("false,false,false", opened.join(","));
    Assert.areEqual(0, [gone, refusing, lacking].flatMap(t => [...t.reports, ...t.logs]).length);
  }

  @TestMethod
  public async logsAWindowThatCantBeOpenedAndOpensTheNext(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    harness.engine.openTools = () => Promise.reject(new Error("no display"));

    const failed = await harness.tools.openAsync();
    harness.engine.openTools = () => Promise.resolve(true);
    const opened = await harness.tools.openAsync();

    Assert.areEqual("false,true", [failed, opened].join(","));
    Assert.areEqual("The developer tools of a web view couldn't be opened: Error: no display", harness.logs.join("|"));
  }

  @TestMethod
  public async showsAPartOfAnOpenWindowAndLogsOneThatCantBeShown(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    const part = { x: 110, y: 20, width: 200, height: 200 };

    const early = await harness.tools.showPartAsync(part);
    await harness.tools.openAsync();
    const shown = await harness.tools.showPartAsync(part);
    harness.window().partFailure = new Error("no debugger");
    const failed = await harness.tools.showPartAsync(null);

    Assert.areEqual("false,true,false", [early, shown, failed].join(","));
    Assert.areEqual("show,part 110 20 200 200,part ", harness.window().calls.join(","));
    Assert.areEqual("The developer tools beside an open panel couldn't be shown: Error: no debugger", harness.logs.join("|"));
  }

  @TestMethod
  public async closesAWindowAskedToCloseWhileItOpened(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    const opening = Promise.withResolvers<boolean>();
    harness.engine.openTools = () => opening.promise;

    const opened = harness.tools.openAsync();
    await Condition.waitAsync(() => harness.engine.toolsOptions.length === 1);
    harness.tools.close();
    opening.resolve(true);

    Assert.areEqual("false close ", `${await opened} ${harness.window().calls.join(",")} ${harness.reports.join(",")}`);
  }

  @TestMethod
  public async attachesNoWindowForAnOpeningThatWasClosedWhileItReadItsPlace(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    const place = Promise.withResolvers<null>();
    harness.file.heldReads.push(place.promise);

    const first = harness.tools.openAsync();
    harness.tools.close();
    const second = await harness.tools.openAsync();
    place.resolve(null);
    const opened = [await first, second];

    Assert.areEqual("false,true", opened.join(","));
    Assert.areEqual("1 1", `${harness.engine.toolsOptions.length} ${harness.engine.toolsWindows.length}`);
    Assert.areEqual("show true", `${harness.window().calls.join(",")} ${harness.reports.join(",")}`);
  }

  @TestMethod
  public async tellsTheEngineToAttachNothingForAnOpeningThatWasClosed(): Promise<void> {
    const harness = new DeveloperToolsHarness();
    const opening = Promise.withResolvers<boolean>();
    harness.engine.openTools = () => opening.promise;

    const first = harness.tools.openAsync();
    await Condition.waitAsync(() => harness.engine.toolsOptions.length === 1);
    harness.tools.close();
    harness.engine.openTools = () => Promise.resolve(true);
    const second = await harness.tools.openAsync();
    opening.resolve(false);

    Assert.areEqual("false,true", [await first, second].join(","));
    Assert.areEqual("true,false", harness.engine.toolsOptions.map(t => t.signal.aborted).join(","));
    Assert.areEqual("show true", `${harness.window().calls.join(",")} ${harness.reports.join(",")}`);
  }

  @TestMethod
  public isForItsOwnPageOnly(): void {
    const harness = new DeveloperToolsHarness();

    Assert.areEqual("true,false", [harness.tools.isFor(harness.contents), harness.tools.isFor(new FakeWebViewContents(501))].join(","));
  }
}
