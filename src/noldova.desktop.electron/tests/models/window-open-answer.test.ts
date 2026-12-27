/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import type { IPopUpWindow } from "../../src/interfaces/i-pop-up-window.js";
import { WindowOpenAnswer } from "../../src/models/window-open-answer.js";
import { FakePopUpWindow } from "../fixtures/fake-pop-up-window.fixture.js";

@TestClass
export class WindowOpenAnswerTests {
  @TestMethod
  public refusesTheWindowWhenItHasNothingToPrepare(): void {
    Assert.isFalse(WindowOpenAnswer.denied.isAllowed);
    Assert.isNull(WindowOpenAnswer.denied.open);
    Assert.isFalse(new WindowOpenAnswer(null).isAllowed);
  }

  @TestMethod
  public opensThePopUpItPrepares(): void {
    const prepared: IPopUpWindow[] = [];
    const window = new FakePopUpWindow(12);
    const answer = new WindowOpenAnswer(t => prepared.push(t));

    answer.open?.(window);

    Assert.isTrue(answer.isAllowed);
    Assert.areEqual(1, prepared.length);
    Assert.isTrue(window === prepared[0]);
  }
}
