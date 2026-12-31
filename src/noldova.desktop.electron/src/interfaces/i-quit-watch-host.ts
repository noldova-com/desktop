/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QuitChoice } from "../enums/quit-choice.js";
import type { QuitNotice } from "../models/quit-notice.js";
import type { SaveFailure } from "../models/save-failure.js";
import type { IQuitPrompt } from "./i-quit-prompt.js";

export interface IQuitWatchHost {
  isLeftToPerson(): boolean;
  describeWait(): QuitNotice;
  describeFailures(failures: readonly SaveFailure[]): QuitNotice;
  losesNewText(): boolean;
  acceptLoss(): void;
  findPrompt(): IQuitPrompt | null;
  askWithoutWindowAsync(notice: QuitNotice, signal: AbortSignal): Promise<QuitChoice>;
}
