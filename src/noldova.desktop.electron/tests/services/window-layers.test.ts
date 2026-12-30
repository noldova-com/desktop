/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { SenderPolicy } from "../../src/services/sender-policy.js";
import { WindowLayers } from "../../src/services/window-layers.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import type { FakeWindowLayer } from "../fixtures/fake-window-layer.fixture.js";

@TestClass
export class WindowLayersTests {
  private static readonly MENUS: string = "desktop-menus";
  private static readonly DENIED: string = JSON.stringify({ action: "deny" });

  private readonly electron: FakeElectron = new FakeElectron();
  private readonly window: FakeMainProcessWindow = this.electron.createWindow({});
  private readonly lines: string[] = [];
  private readonly layers: WindowLayers = new WindowLayers(this.electron, this.window, new SenderPolicy(this.window.webContents.url),
    t => this.lines.push(t));

  @TestMethod
  public opensOnlyAnEmptyPageOfTheKnownNameAndOnlyOnce(): void {
    const contents = this.window.webContents;

    Assert.areEqual(WindowLayersTests.DENIED, JSON.stringify(contents.openWindow()));
    Assert.areEqual(WindowLayersTests.DENIED, JSON.stringify(contents.openWindow("https://example.com/", WindowLayersTests.MENUS)));
    Assert.areEqual(WindowLayersTests.DENIED, JSON.stringify(contents.openWindow("about:blank", "other")));
    Assert.areEqual(0, this.electron.layers.length);
    Assert.isTrue(contents.openWindow("about:blank", WindowLayersTests.MENUS) === this.electron.layers[0]?.opening, "the layer says how it opens");
    Assert.areEqual(WindowLayersTests.DENIED, JSON.stringify(contents.openWindow("about:blank", WindowLayersTests.MENUS)));
    Assert.areEqual(1, this.electron.layers.length);
  }

  @TestMethod
  public givesALayerTheKeyboardOnceAndThePageGetsItBackAsTheLayerHides(): void {
    const layer = this.openMenus();
    this.window.isFocusedNow = true;

    this.place(true);
    this.place(true, 20);
    this.layers.place(WindowLayersTests.MENUS, null);
    this.layers.place(WindowLayersTests.MENUS, null);

    Assert.areEqual("show 10 5 200 100,focus,show 20 5 200 100,hide,hide", layer.calls.join(","));
    Assert.areEqual("focus", this.window.webContents.calls.join(","));
  }

  @TestMethod
  public givesThePageTheKeyboardBackAsTheLastMenuThatTakesItClosesWhileAListStaysOpen(): void {
    const layer = this.openMenus();
    this.window.isFocusedNow = true;

    this.place(true);
    this.place(false);

    Assert.areEqual("show 10 5 200 100,focus,show 10 5 200 100", layer.calls.join(","));
    Assert.areEqual("focus", this.window.webContents.calls.join(","));
  }

  @TestMethod
  public givesThePageTheKeyboardBackAfterAPressInAListButNotInAMenu(): void {
    const layer = this.openMenus();
    this.window.isFocusedNow = true;

    this.place(false);
    layer.release();
    const afterList = this.window.webContents.calls.length;
    this.place(true);
    layer.release();

    Assert.areEqual(1, afterList);
    Assert.areEqual(1, this.window.webContents.calls.length);
  }

  @TestMethod
  public waitsWithTheKeyboardUntilTheWindowIsUsedAgainAndNeverBringsItForward(): void {
    this.openMenus();

    this.place(true);
    this.layers.place(WindowLayersTests.MENUS, null);
    const whileAway = this.window.webContents.calls.length;
    this.window.gainFocus();
    this.window.gainFocus();

    Assert.areEqual(0, whileAway);
    Assert.areEqual("focus", this.window.webContents.calls.join(","));
  }

  @TestMethod
  public givesAMenuOpenedInAWindowBehindTheKeyboardOnlyAsTheWindowIsUsedAgain(): void {
    const layer = this.openMenus();

    this.place(true);
    const whileAway = layer.calls.join(",");
    this.window.gainFocus();
    this.window.gainFocus();

    Assert.areEqual("show 10 5 200 100", whileAway);
    Assert.areEqual("show 10 5 200 100,focus", layer.calls.join(","));
    Assert.areEqual(0, this.window.webContents.calls.length);
  }

  @TestMethod
  @TestData("navigated")
  @TestData("gone")
  @TestData("closed")
  public closesTheLayersWithTheirPage(end: string): void {
    const layer = this.openMenus();
    const contents = this.window.webContents;
    this.window.isFocusedNow = true;

    contents.startFrameLoading(false);
    contents.startFrameLoading(true);
    contents.startLoading("https://example.com/");
    const callsBefore = layer.calls.length;
    if (end === "navigated")
      contents.startLoading();
    else if (end === "gone")
      contents.goAway("crashed");
    else
      this.window.close();
    this.place(true);
    layer.release();

    Assert.areEqual(0, callsBefore);
    Assert.areEqual("close", layer.calls.join(","));
    Assert.isFalse(contents.calls.includes("focus"), "a button let go after the end gives nothing back");
  }

  @TestMethod
  @TestData("down 40 30,pass,move 60 30,up 70 30", "find 40 30,focus,mouseDown 40 30 left 1 shift+leftbuttondown,mouseMove 60 30 left 1 shift+leftbuttondown,mouseUp 70 30 left 1 shift", false)
  @TestData("down 40 30,move 60 30,up 70 30,pass", "find 40 30,focus,mouseDown 40 30 left 1 shift+leftbuttondown,mouseMove 60 30 left 1 shift+leftbuttondown,mouseUp 70 30 left 1 shift", true)
  @TestData("down 40 30,up 40 30,down 40 30,pass,pass,up 40 30", "find 40 30,focus,mouseDown 40 30 left 1 shift+leftbuttondown,mouseUp 40 30 left 1 shift,find 40 30,focus,mouseDown 40 30 left 1 shift+leftbuttondown,mouseUp 40 30 left 1 shift", true)
  @TestData("down 40 30,keep,move 60 30,up 60 30,pass", "", true)
  @TestData("pass,move 40 30,up 40 30", "", true)
  @TestData("gone,down 40 30,pass,up 40 30", "find 40 30", true)
  @TestData("down 40 30,pass,down 50 30,up 50 30,pass", "find 40 30,focus,mouseDown 40 30 left 1 shift+leftbuttondown,find 50 30,focus,mouseDown 50 30 left 1 shift+leftbuttondown,mouseUp 50 30 left 1 shift", true)
  @TestData("down 40 30,pass,over 60 30,over 70 30", "find 40 30,focus,mouseDown 40 30 left 1 shift+leftbuttondown,mouseUp 60 30 left 1 shift", false)
  @TestData("extra 40 30,wheel 40 30,pass", "", false)
  public sendsAPressThatMeetsNothingInTheLayerOnOnceWithAllThatBelongsToIt(steps: string, expected: string, isKeyboardGivenBack: boolean): void {
    const layer = this.openMenus();
    this.window.isFocusedNow = true;

    for (const step of steps.split(",")) {
      const [kind, x, y] = step.split(" ");
      if (kind === "gone")
        layer.hasUnder = false;
      else if (kind === "pass" || kind === "keep")
        this.layers.passPress(WindowLayersTests.MENUS, { isPassed: kind === "pass", modifiers: ["shift", "other"] });
      else if (kind === "over")
        layer.mouse("mouseMove", Number(x), Number(y), "none");
      else if (kind === "extra")
        layer.mouse("mouseDown", Number(x), Number(y), "back");
      else
        layer.mouse(kind === "down" ? "mouseDown" : kind === "up" ? "mouseUp" : kind === "move" ? "mouseMove" : "mouseWheel", Number(x), Number(y));
    }

    Assert.areEqual(expected, layer.under.join(","));
    Assert.areEqual(isKeyboardGivenBack, this.window.webContents.calls.includes("focus"));
  }

  @TestMethod
  @TestData("mouseUp", "left")
  @TestData("mouseMove", "none")
  public hidesALayerThatClosedUnderAHeldPressOnlyOnceTheButtonIsUp(type: string, button: string): void {
    const layer = this.openMenus();
    this.place(false);

    layer.mouse("mouseDown", 40, 30);
    this.layers.place(WindowLayersTests.MENUS, null);
    layer.mouse("mouseMove", 60, 30);
    const whileHeld = layer.calls.join(",");
    layer.mouse(type, 60, 30, button);
    layer.mouse("mouseMove", 70, 30, "none");

    Assert.areEqual("show 10 5 200 100", whileHeld);
    Assert.areEqual("show 10 5 200 100,hide", layer.calls.join(","));
  }

  @TestMethod
  @TestData(false, "wait", "show 10 5 200 100", "show 10 5 200 100,hide")
  @TestData(false, "leave", "show 10 5 200 100,hide", "show 10 5 200 100,hide")
  @TestData(false, "second", "show 10 5 200 100", "show 10 5 200 100")
  @TestData(false, "open", "show 10 5 200 100,show 20 5 200 100", "show 10 5 200 100,show 20 5 200 100")
  @TestData(false, "end", "show 10 5 200 100,close", "show 10 5 200 100,close")
  @TestData(true, "wait", "show 10 5 200 100,focus,hide", "show 10 5 200 100,focus,hide")
  public keepsALayerAfterAPressForTheSecondOneTheSystemTellsOnlyToIt(hasKeyboard: boolean, step: string, atOnce: string, afterwards: string): void {
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    try {
      const layer = this.openMenus();
      layer.secondPressTime = 500;
      this.window.isFocusedNow = true;
      this.place(hasKeyboard);

      layer.mouse("mouseDown", 40, 30);
      this.layers.place(WindowLayersTests.MENUS, null);
      layer.mouse("mouseUp", 40, 30);
      mock.timers.tick(300);
      layer.mouse("mouseMove", 41, 30, "none");
      if (step === "leave")
        layer.mouse("mouseLeave", 41, 30, "none");
      else if (step === "second")
        layer.mouse("mouseDown", 41, 30, "left", 2);
      else if (step === "open")
        this.place(false, 20);
      else if (step === "end")
        this.window.webContents.goAway("crashed");
      const calls = layer.calls.join(",");
      mock.timers.tick(200);

      Assert.areEqual(atOnce, calls);
      Assert.areEqual(afterwards, layer.calls.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public hidesALayerAtOnceWhenItsLastPressIsLongOver(): void {
    const layer = this.openMenus();
    layer.secondPressTime = 500;
    this.place(false);

    this.layers.place(WindowLayersTests.MENUS, null);

    Assert.areEqual("show 10 5 200 100,hide", layer.calls.join(","));
  }

  @TestMethod
  public keepsALayerThatOpensAgainUnderAHeldPress(): void {
    const layer = this.openMenus();
    this.place(false);

    layer.mouse("mouseDown", 40, 30);
    this.layers.place(WindowLayersTests.MENUS, null);
    this.place(false, 20);
    layer.mouse("mouseUp", 40, 30);

    Assert.areEqual("show 10 5 200 100,show 20 5 200 100", layer.calls.join(","));
  }

  @TestMethod
  public keepsAPressOfTheRightButtonApartFromOneOfTheLeft(): void {
    const layer = this.openMenus();

    layer.mouse("mouseDown", 10, 20, "left");
    layer.mouse("mouseDown", 10, 20, "right");
    this.layers.passPress(WindowLayersTests.MENUS, { isPassed: false, modifiers: [] });
    this.layers.passPress(WindowLayersTests.MENUS, { isPassed: true, modifiers: [] });
    layer.mouse("mouseUp", 10, 20, "left");
    layer.mouse("mouseUp", 10, 20, "right");

    Assert.areEqual("find 10 20,focus,mouseDown 10 20 right 1 rightbuttondown,mouseUp 10 20 right 1 ", layer.under.join(","));
  }

  @TestMethod
  public leavesOutAPressOfAnUnknownLayerAndLogsAnAnswerItCannotRead(): void {
    const layer = this.openMenus();
    layer.mouse("mouseDown", 10, 20);

    this.layers.passPress(3, { isPassed: true, modifiers: [] });
    this.layers.passPress("other", { isPassed: true, modifiers: [] });
    this.layers.passPress(WindowLayersTests.MENUS, { isPassed: "yes" });

    Assert.areEqual(0, layer.under.length);
    Assert.areEqual(1, this.lines.length);
    Assert.isTrue(this.lines[0]?.startsWith("Window 1's press in a layer couldn't be read: ") === true, this.lines[0]);
  }

  @TestMethod
  public leavesOutAnUnknownLayerAndLogsAPlaceItCannotRead(): void {
    const layer = this.openMenus();

    this.layers.place(3, null);
    this.layers.place("other", null);
    this.layers.place(WindowLayersTests.MENUS, { x: 1 });

    Assert.areEqual(0, layer.calls.length);
    Assert.areEqual(1, this.lines.length);
    Assert.isTrue(this.lines[0]?.startsWith("Window 1's place for a layer couldn't be read: ") === true, this.lines[0]);
  }

  private openMenus(): FakeWindowLayer {
    this.window.webContents.openWindow("about:blank", WindowLayersTests.MENUS);
    const [layer] = this.electron.layers;
    Assert.isDefined(layer);
    return layer;
  }

  private place(hasKeyboard: boolean, x: number = 10): void {
    this.layers.place(WindowLayersTests.MENUS, { x, y: 5, width: 200, height: 100, hasKeyboard });
  }
}
