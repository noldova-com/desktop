/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ShellChange } from "../models/shell-change.js";

export interface IShellSaves {
  readonly hasEnded: boolean;

  start(): void;

  saveAsync(changes: readonly ShellChange[], isLasting: boolean): Promise<string | null>;

  settledAsync(): Promise<void>;

  finishAsync(): Promise<void>;

  endAsync(): Promise<void>;
}
