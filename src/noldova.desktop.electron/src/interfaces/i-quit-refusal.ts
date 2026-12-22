/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QuitAnswer } from "@noldova/desktop.protocol";

import type { IQuitPrompt } from "./i-quit-prompt.js";

export interface IQuitRefusal {
  readonly answer: QuitAnswer;
  readonly windows: readonly IQuitPrompt[];
}
