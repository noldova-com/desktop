/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewToolsDock } from "@noldova/desktop.protocol";

import { DeveloperToolsPlace } from "../../src/models/developer-tools-place.js";
import { WindowState } from "../../src/models/window-state.js";

@TestClass
export class DeveloperToolsPlaceTests {
  @TestMethod
  public standsBelowThePageUntilThePersonChooses(): void {
    const place = DeveloperToolsPlace.createDefault();

    Assert.areEqual("Bottom 0.4 0.4 1000 700", `${place.dock} ${place.bottomShare} ${place.sideShare} ${place.window.width} ${place.window.height}`);
  }

  @TestMethod
  public readsAFileThatHoldsOnlyTheWindowsPlace(): void {
    const place = DeveloperToolsPlace.fromJson({ x: 300, y: 150, width: 900, height: 600, maximized: true });

    Assert.areEqual("Bottom 0.4 0.4 300 150 900 600 true",
      [place.dock, place.bottomShare, place.sideShare, place.window.x, place.window.y, place.window.width, place.window.height, place.window.isMaximized].join(" "));
  }

  @TestMethod
  @TestData(WebViewToolsDock.Bottom)
  @TestData(WebViewToolsDock.Left)
  @TestData(WebViewToolsDock.Right)
  @TestData(WebViewToolsDock.Window)
  public readsBackWhatItWrote(dock: WebViewToolsDock): void {
    const written = new DeveloperToolsPlace(dock, 0.3, 0.55, new WindowState(1, 2, 700, 500, false)).toJson();

    Assert.areEqual(JSON.stringify(written), JSON.stringify(DeveloperToolsPlace.fromJson(written).toJson()));
    Assert.areEqual(dock, DeveloperToolsPlace.fromJson(written).dock);
  }

  @TestMethod
  public takesTheUsualPlaceForOneItDoesNotKnow(): void {
    const place = DeveloperToolsPlace.fromJson({ ...DeveloperToolsPlace.createDefault().toJson(), dock: "Top" });

    Assert.areEqual(WebViewToolsDock.Bottom, place.dock);
    Assert.areEqual("null,null,Right", [DeveloperToolsPlace.readDock(null), DeveloperToolsPlace.readDock(3), DeveloperToolsPlace.readDock("Right")].map(String).join(","));
  }

  @TestMethod
  @TestData(0, 0.1)
  @TestData(0.1, 0.1)
  @TestData(0.5, 0.5)
  @TestData(0.95, 0.9)
  public leavesRoomForThePageAndForTheTools(share: number, kept: number): void {
    const place = DeveloperToolsPlace.createDefault().withShare(WebViewToolsDock.Bottom, share).withShare(WebViewToolsDock.Right, share);

    Assert.areEqual(`${kept} ${kept}`, `${place.bottomShare} ${place.sideShare}`);
  }

  @TestMethod
  public keepsOneSizeForTheBottomAndOneForTheSides(): void {
    const place = DeveloperToolsPlace.createDefault().withShare(WebViewToolsDock.Bottom, 0.2).withShare(WebViewToolsDock.Left, 0.6).withShare(WebViewToolsDock.Window, 0.8);

    Assert.areEqual("0.2 0.6 0.6", [WebViewToolsDock.Bottom, WebViewToolsDock.Left, WebViewToolsDock.Right].map(t => place.shareAt(t)).join(" "));
  }

  @TestMethod
  public changesOnePartAndKeepsTheOthers(): void {
    const place = DeveloperToolsPlace.createDefault().withShare(WebViewToolsDock.Bottom, 0.2).withDock(WebViewToolsDock.Right).withWindow(new WindowState(5, 6, 700, 500, true));

    Assert.areEqual("Right 0.2 5 6 true", `${place.dock} ${place.bottomShare} ${place.window.x} ${place.window.y} ${place.window.isMaximized}`);
  }
}
