/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LastingPseudoTerminalOptions } from "../models/lasting-pseudo-terminal-options.js";

export interface IPseudoTerminalStartOptions {
  readonly commandLine?: string;
  readonly inheritCursor?: boolean;
  readonly signal?: AbortSignal;
  readonly lasting?: LastingPseudoTerminalOptions;
}
