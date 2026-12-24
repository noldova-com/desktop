/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QuitChoice } from "../enums/quit-choice.js";

export interface IUpdateWorkAsker {
  readonly choice: QuitChoice | null;
  askAsync(work: readonly string[], readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>): Promise<QuitChoice>;
  withdraw(): void;
}
