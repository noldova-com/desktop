/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { EraseOutcome } from "../enums/erase-outcome.js";

export interface IBackgroundSaves {
  start(): void;

  readyAsync(): Promise<void>;

  savedAsync(): Promise<void>;

  eraseDeletedAsync(): Promise<EraseOutcome>;
}
