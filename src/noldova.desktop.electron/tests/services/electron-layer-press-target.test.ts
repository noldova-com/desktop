/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import type { IWebViewMouseEvent } from "@noldova/desktop.electron";

import { ElectronLayerPressTarget } from "../../src/services/electron-layer-press-target.js";
import { FakeLayerPressTarget } from "../fixtures/fake-layer-press-target.fixture.js";
import { FakePressedPage } from "../fixtures/fake-pressed-page.fixture.js";

@TestClass
export class ElectronLayerPressTargetTests {
  private static readonly PRESS: IWebViewMouseEvent = { type: "mouseDown", x: 110, y: 220, button: "left", clickCount: 2, modifiers: ["shift"] };

  @TestMethod
  public sendsAPressAtItsPlaceInThePageAndGivesThePageTheKeyboard(): void {
    const page = new FakePressedPage();
    const target = new ElectronLayerPressTarget(page, { x: 100, y: 200 }, false);

    target.focus();
    target.sendMouse(ElectronLayerPressTargetTests.PRESS);

    Assert.areEqual(`focus,${JSON.stringify({ ...ElectronLayerPressTargetTests.PRESS, x: 10, y: 20 })}`, page.calls.join(","));
    Assert.isFalse(target.isPage);
  }

  @TestMethod
  public leavesAPageThatIsGoneAlone(): void {
    const page = new FakePressedPage();
    const target = new ElectronLayerPressTarget(page, { x: 0, y: 0 }, true);
    page.isGone = true;

    target.focus();
    target.sendMouse(ElectronLayerPressTargetTests.PRESS);

    Assert.areEqual(0, page.calls.length);
    Assert.isTrue(target.isPage);
  }

  @TestMethod
  public isTheSameOnlyForTheSamePageAtTheSamePlace(): void {
    const page = new FakePressedPage();
    const target = new ElectronLayerPressTarget(page, { x: 10, y: 20 }, false);

    const answers = [
      new ElectronLayerPressTarget(page, { x: 10, y: 20 }, false),
      new ElectronLayerPressTarget(new FakePressedPage(), { x: 10, y: 20 }, false),
      new ElectronLayerPressTarget(page, { x: 11, y: 20 }, false),
      new ElectronLayerPressTarget(page, { x: 10, y: 21 }, false),
      new FakeLayerPressTarget("tools", "10 20", [])
    ].map(t => target.isSameAs(t));

    Assert.areEqual("true,false,false,false,false", answers.join(","));
  }
}
