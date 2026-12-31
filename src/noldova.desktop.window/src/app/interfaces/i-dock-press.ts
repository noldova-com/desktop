/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DockSide } from "../enums/dock-side.js";

export interface IDockPress {
  readonly side: DockSide;
  readonly isShown: boolean;
}
