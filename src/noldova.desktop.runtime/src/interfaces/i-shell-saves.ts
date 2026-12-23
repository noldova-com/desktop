/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ShellSaveKind } from "../enums/shell-save-kind.js";
import type { ShellChange } from "../models/shell-change.js";

export interface IShellSaves {
  readonly hasEnded: boolean;

  start(): void;

  saveAsync(changes: readonly ShellChange[], kind: ShellSaveKind): Promise<string | null>;

  settledAsync(): Promise<void>;

  finishAsync(): Promise<void>;

  endAsync(): Promise<void>;
}
