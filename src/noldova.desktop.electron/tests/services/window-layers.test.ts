/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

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
