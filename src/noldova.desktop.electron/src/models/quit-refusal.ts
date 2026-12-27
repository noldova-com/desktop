/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QuitAnswer } from "@noldova/desktop.protocol";

import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";
import type { SaveFailure } from "./save-failure.js";

export class QuitRefusal {
  public readonly answer: QuitAnswer;
  public readonly windows: readonly IQuitPrompt[];
  public readonly failures: readonly SaveFailure[];

  public constructor(answer: QuitAnswer, windows: readonly IQuitPrompt[], failures: readonly SaveFailure[] = []) {
    this.answer = answer;
    this.windows = [...windows];
    this.failures = [...failures];
  }
}
