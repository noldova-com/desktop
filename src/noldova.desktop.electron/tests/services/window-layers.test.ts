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
import { FakeLayerPressRecord } from "../fixtures/fake-layer-press-record.fixture.js";
import type { FakeWindowLayer } from "../fixtures/fake-window-layer.fixture.js";

@TestClass
export class WindowLayersTests {
  private static readonly MENUS: string = "desktop-menus";
  private static readonly DENIED: string = JSON.stringify({ action: "deny" });

  private readonly electron: FakeElectron = new FakeElectron();
  private readonly window: FakeMainProcessWindow = this.electron.createWindow({});
  private readonly lines: string[] = [];
  private readonly record: FakeLayerPressRecord = new FakeLayerPressRecord();
  private readonly layers: WindowLayers = new WindowLayers(this.electron, this.window, new SenderPolicy(this.window.webContents.url),
    () => this.record, t => this.lines.push(t));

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
  @TestData("down 40 30,yes 0 shift,move 60 30,up 70 30", "focus page,Down 40 30 left shift+leftbuttondown,Move 60 30 left shift+leftbuttondown,Up 70 30 left shift", false)
  @TestData("down 40 30,move 60 30,up 70 30,yes 0 shift", "focus page,Down 40 30 left shift+leftbuttondown,Move 60 30 left shift+leftbuttondown,Up 70 30 left shift", true)
  @TestData("down 40 30,up 40 30,down 40 30,yes 0,yes 1,up 40 30", "focus page,Down 40 30 left leftbuttondown,Up 40 30 left ", true)
  @TestData("down 40 30,up 40 30,down 50 30,yes 1,up 50 30", "focus page,Down 50 30 left leftbuttondown,Up 50 30 left ", true)
  @TestData("down 40 30,no 0,move 60 30,up 60 30", "", true)
  @TestData("move 40 30,up 40 30", "", true)
  @TestData("under nothing,down 40 30,yes 0,up 40 30", "", true)
  @TestData("down 40 30,under nothing,yes 0,up 40 30", "", true)
  @TestData("down 40 30,under tools,yes 0,up 40 30", "", true)
  @TestData("under tools,down 40 30,yes 0,up 40 30", "focus tools,Down 40 30 left leftbuttondown,Up 40 30 left ", false)
  @TestData("down 40 30,yes 0,key shift,move 60 30,key none,up 60 30", "focus page,Down 40 30 left leftbuttondown,Move 60 30 left shift+leftbuttondown,Up 60 30 left ", false)
  @TestData("down 40 30,key none,move 60 30,yes 0 shift,up 60 30", "focus page,Down 40 30 left shift+leftbuttondown,Move 60 30 left leftbuttondown,Up 60 30 left ", false)
  @TestData("key shift,down 40 30,yes 0,up 40 30", "focus page,Down 40 30 left leftbuttondown,Up 40 30 left ", false)
  @TestData("menu,down 40 30,list,yes 0,up 40 30", "", true)
  @TestData("down 40 30,menu,yes 0,up 40 30", "", false)
  @TestData("down 40 30,yes 0,down 50 30,yes 1,up 50 30", "focus page,Down 40 30 left leftbuttondown,Up 50 30 left ,focus page,Down 50 30 left leftbuttondown,Up 50 30 left ", false)
  @TestData("down 40 30,yes 0,over 60 30,over 70 30", "focus page,Down 40 30 left leftbuttondown,Up 60 30 left ", false)
  @TestData("down 10 20,yes 0,down 12 20 right,yes 1,move 14 20,up 14 20,move 16 20,up 16 20 right",
    "focus page,Down 10 20 left leftbuttondown,focus page,Down 12 20 right leftbuttondown+rightbuttondown,Move 14 20 right leftbuttondown+rightbuttondown,Up 14 20 left rightbuttondown,Move 16 20 right rightbuttondown,Up 16 20 right ", false)
  @TestData("down 10 20,down 10 20 right,yes 1,up 10 20,up 10 20 right", "focus page,Down 10 20 right leftbuttondown+rightbuttondown,Up 10 20 right ", true)
  @TestData("down 40 30,up 40 30,down 41 30,yes 0,yes 1,up 41 30", "focus page,Down 41 30 left leftbuttondown,Up 41 30 left ", true)
  @TestData("down 40 30,up 40 30,down 60 30,yes 0,yes 1,up 60 30", "focus page,Down 40 30 left leftbuttondown,Up 40 30 left ,focus page,Down 60 30 left leftbuttondown,Up 60 30 left ", true)
  @TestData("down 40 30 back,wheel 40 30", "", false)
  public async sendsOnlyAPressThatMeetsNothingInTheLayerOnOnceWithAllThatBelongsToItAndTheKeysHeldAtEachStep(steps: string, expected: string, isKeyboardGivenBack: boolean): Promise<void> {
    const layer = this.openMenus();
    layer.holdsAnswers = true;
    this.window.isFocusedNow = true;

    for (const step of steps.split(",")) {
      const [kind = String.empty, first = String.empty, second = String.empty, button = "left"] = step.split(" ");
      if (kind === "under")
        layer.underName = first === "nothing" ? null : first;
      else if (kind === "yes" || kind === "no")
        layer.answers[Number(first)]?.resolve({ isEmpty: kind === "yes", modifiers: [second, "other"] });
      else if (kind === "key")
        layer.key("keyDown", "Shift", first === "shift");
      else if (kind === "menu" || kind === "list")
        this.place(kind === "menu");
      else if (kind === "over")
        layer.mouse("mouseMove", Number(first), Number(second), "none");
      else
        layer.mouse(kind === "down" ? "mouseDown" : kind === "up" ? "mouseUp" : kind === "move" ? "mouseMove" : "mouseWheel", Number(first), Number(second), button);
      await WindowLayersTests.settleAsync();
    }
    this.window.close();

    Assert.areEqual(expected, layer.under.join(","));
    Assert.areEqual(isKeyboardGivenBack, this.window.webContents.calls.includes("focus"));
  }

  @TestMethod
  public async tellsTheWindowsRecordOfWhatItSendsToThePageAndOfNothingElse(): Promise<void> {
    const layer = this.openMenus();
    layer.holdsAnswers = true;

    for (const name of ["page", "tools"]) {
      layer.underName = name;
      layer.mouse("mouseDown", 40, 30, "left", 2);
      layer.answers.at(-1)?.resolve({ isEmpty: true, modifiers: [] });
      await WindowLayersTests.settleAsync();
      layer.mouse("mouseUp", 40, 30);
    }

    const id = this.window.webContents.id;
    Assert.areEqual("40 30 left 2,40 30 left 2", layer.asked.join(","));
    Assert.areEqual(`${id} mouseDown,${id} mouseUp`, this.record.passed.join(","));
  }

  @TestMethod
  @TestData("time", 0, 1)
  @TestData("late answer", 0, 1)
  @TestData("failure", 1, 0)
  @TestData("nonsense", 1, 0)
  @TestData("end", 0, 1)
  public async sendsNoPressOnThatTheLayerDidNotAnswerForInTimeAndHidesOnlyThen(end: string, lines: number, forgotten: number): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const layer = this.openMenus();
      layer.holdsAnswers = true;
      this.place(false);
      layer.mouse("mouseDown", 40, 30);
      this.layers.place(WindowLayersTests.MENUS, null);
      layer.mouse("mouseUp", 40, 30);
      mock.timers.tick(4999);
      const whileAsked = layer.calls.join(",");
      if (end === "time")
        mock.timers.tick(1);
      else if (end === "late answer") {
        this.record.time = 5000;
        layer.answers[0]?.resolve({ isEmpty: true, modifiers: [] });
      }
      else if (end === "failure")
        layer.answers[0]?.reject(new Error("The layer has no page."));
      else if (end === "nonsense")
        layer.answers[0]?.resolve({ isEmpty: "yes" });
      else {
        this.window.close();
        layer.answers[0]?.reject(new Error("The layer is gone."));
      }
      await WindowLayersTests.settleAsync();
      layer.answers[0]?.resolve({ isEmpty: true, modifiers: [] });
      await WindowLayersTests.settleAsync();

      Assert.areEqual("show 10 5 200 100", whileAsked);
      Assert.areEqual(`show 10 5 200 100,${end === "end" ? "close" : "hide"}`, layer.calls.join(","));
      Assert.areEqual(0, layer.under.length);
      Assert.areEqual(forgotten, layer.forgotten);
      Assert.areEqual(lines, this.lines.filter(t => t.startsWith(`Window ${this.window.webContents.id}'s press in a layer couldn't be read: `)).length);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("mouseUp", "left")
  @TestData("mouseMove", "none")
  public async hidesALayerThatClosedUnderAHeldPressOnlyOnceTheButtonIsUp(type: string, button: string): Promise<void> {
    const layer = this.openMenus();
    this.place(false);

    layer.mouse("mouseDown", 40, 30);
    await WindowLayersTests.settleAsync();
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
  public async keepsALayerAfterAPressForTheSecondOneTheSystemTellsOnlyToIt(hasKeyboard: boolean, step: string, atOnce: string, afterwards: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    try {
      const layer = this.openMenus();
      layer.secondPressTime = 500;
      this.window.isFocusedNow = true;
      this.place(hasKeyboard);

      layer.mouse("mouseDown", 40, 30);
      await WindowLayersTests.settleAsync();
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
  public async keepsALayerThatOpensAgainUnderAHeldPress(): Promise<void> {
    const layer = this.openMenus();
    this.place(false);

    layer.mouse("mouseDown", 40, 30);
    this.layers.place(WindowLayersTests.MENUS, null);
    this.place(false, 20);
    layer.mouse("mouseUp", 40, 30);
    await WindowLayersTests.settleAsync();

    Assert.areEqual("show 10 5 200 100,show 20 5 200 100", layer.calls.join(","));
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

  private static settleAsync(): Promise<void> {
    return new Promise(resolve => {
      setImmediate(resolve);
    });
  }
}
