/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import type { IWebViewMouseEvent } from "@noldova/desktop.electron";

import { WebViewMouseCommand } from "../../src/models/web-view-mouse-command.js";

@TestClass
export class WebViewMouseCommandTests {
  @TestMethod
  public namesThePressItsButtonAndTheKeysHeld(): void {
    Assert.areEqual(["mousePressed 10,20 left 1 2 0", "mousePressed 10,20 right 2 2 10", "mousePressed 10,20 middle 4 2 5"].join("|"),
      [this.format("mouseDown", "left", []), this.format("mouseDown", "right", ["shift", "control"]), this.format("mouseDown", "middle", ["alt", "meta"])].join("|"));
  }

  @TestMethod
  public holdsTheButtonWhileItMovesAndNotOnceItIsUp(): void {
    Assert.areEqual("mouseMoved 10,20 left 1 2 8|mouseMoved 10,20 left 0 2 0|mouseReleased 10,20 left 0 2 0",
      [this.format("mouseMove", "left", ["shift", "leftbuttondown"]), this.format("mouseMove", "left", []), this.format("mouseUp", "left", [])].join("|"));
  }

  @TestMethod
  public givesThePointInThePagesOwnSizeWhenItIsZoomed(): void {
    Assert.areEqual("mousePressed 5,10 left 1 2 0", this.format("mouseDown", "left", [], 2));
  }

  private format(type: IWebViewMouseEvent["type"], button: IWebViewMouseEvent["button"], modifiers: IWebViewMouseEvent["modifiers"], zoom: number = 1): string {
    const params = new WebViewMouseCommand({ type, x: 10, y: 20, button, clickCount: 2, modifiers }, zoom).toParams();
    return `${String(params["type"])} ${String(params["x"])},${String(params["y"])} ${String(params["button"])} ${String(params["buttons"])} ${String(params["clickCount"])} ${String(params["modifiers"])}`;
  }
}
