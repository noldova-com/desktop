/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { type IQuitPrompt, QuitRefusal, SaveFailure } from "@noldova/desktop.electron";
import { QuitAnswer } from "@noldova/desktop.protocol";

import { FakeQuitPrompt } from "../fixtures/fake-quit-prompt.fixture.js";

@TestClass
export class QuitRefusalTests {
  @TestMethod
  public keepsItsAnswerAndItsOwnCopyOfTheWindowsAndOfWhatWasNotSaved(): void {
    const windows: IQuitPrompt[] = [new FakeQuitPrompt()];

    const refusal = new QuitRefusal(QuitAnswer.KeptOpen, windows);
    windows.pop();
    const failures = [new SaveFailure("Notes couldn't save", "The disk is full.")];
    const failed = new QuitRefusal(QuitAnswer.SaveFailed, [], failures);
    failures.pop();

    Assert.areEqual(QuitAnswer.KeptOpen, refusal.answer);
    Assert.areEqual(1, refusal.windows.length);
    Assert.areEqual("0,1", [refusal.failures.length, failed.failures.length].join(","));
  }
}
