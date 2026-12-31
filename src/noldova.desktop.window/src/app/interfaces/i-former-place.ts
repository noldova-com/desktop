/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DockSide } from "../enums/dock-side.js";
import type { Bounds } from "../models/layout/bounds.js";

export interface IFormerPlace {
  readonly side: DockSide;
  readonly bounds: Bounds;
  readonly box: DOMRectReadOnly;
}
