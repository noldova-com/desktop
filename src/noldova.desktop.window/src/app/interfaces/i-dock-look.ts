/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DockTurn } from "../models/layout/dock-turn.js";

export interface IDockLook {
  readonly extent: number | null;
  readonly top: number;
  readonly isDocked: boolean;
  readonly turn: DockTurn | null;
  readonly rows: readonly number[];
}
