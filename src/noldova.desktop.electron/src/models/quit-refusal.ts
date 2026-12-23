/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QuitAnswer } from "@noldova/desktop.protocol";

import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";

export class QuitRefusal {
  public readonly answer: QuitAnswer;
  public readonly windows: readonly IQuitPrompt[];

  public constructor(answer: QuitAnswer, windows: readonly IQuitPrompt[]) {
    this.answer = answer;
    this.windows = [...windows];
  }
}
