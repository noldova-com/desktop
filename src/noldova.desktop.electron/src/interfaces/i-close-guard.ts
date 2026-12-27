/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SaveFailure } from "../models/save-failure.js";
import type { IQuitPrompt } from "./i-quit-prompt.js";

export interface ICloseGuard {
  canCloseAsync(prompt: IQuitPrompt): Promise<boolean>;
  saveToCloseAsync(prompt: IQuitPrompt, saveAsync: () => Promise<boolean>, listFailures: () => readonly SaveFailure[]): Promise<boolean>;
  refresh(prompt: IQuitPrompt): void;
  coverAsync(prompt: IQuitPrompt, signal: AbortSignal): Promise<boolean>;
}
