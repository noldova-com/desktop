/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewWheelHold } from "../../src/services/web-view-wheel-hold.js";
import { FakeWheelTarget } from "../fixtures/fake-wheel-target.fixture.js";

@TestClass
export class WebViewWheelHoldTests {
  private readonly told: string[] = [];
  private readonly first: FakeWheelTarget = new FakeWheelTarget("first", this.told);
  private readonly second: FakeWheelTarget = new FakeWheelTarget("second", this.told);
  private readonly hold: WebViewWheelHold = new WebViewWheelHold();

  @TestMethod
  public tellsThePageUnderTheMouseOnceWhenCmdGoesDownAndUp(): void {
    this.press("Meta", "keyDown", true);
    this.press("Meta", "keyUp", false);
    this.hold.noteMouse(this.first);
    this.press("Meta", "rawKeyDown", true);
    this.press("Meta", "rawKeyDown", true);
    this.press("c", "keyDown", true);
    this.press("Meta", "keyUp", true);

    Assert.areEqual("first true,first false", this.told.join(","));
  }

  @TestMethod
  public followsTheMouseToAnotherPageWhileCmdIsDown(): void {
    this.press("Meta", "keyDown", true);
    this.hold.noteMouse(this.first);
    this.hold.noteMouse(this.first);
    this.hold.noteMouse(this.second);
    this.press("Meta", "keyUp", false);
    this.hold.noteMouse(this.first);

    Assert.areEqual("first true,first false,second true,second false", this.told.join(","));
  }

  @TestMethod
  public endsWithTheNextKeyWithoutCmdOrOnceTheWindowLosesItsKeys(): void {
    this.hold.noteMouse(this.first);
    this.press("Meta", "keyDown", true);
    this.press("a", "keyDown", false);
    this.press("b", "keyDown", true);
    this.hold.forgetKeys();
    this.hold.forgetKeys();

    Assert.areEqual("first true,first false,first true,first false", this.told.join(","));
  }

  private press(key: string, type: string, meta: boolean): void {
    this.hold.noteKey({ type, key, code: key, isAutoRepeat: false, control: false, alt: false, shift: false, meta });
  }
}
