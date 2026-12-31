/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WindowPoint } from "../models/window-point.js";

export interface ITabMovePlace {
  readonly point: WindowPoint;
  readonly window: string | null;
  readonly isNewWindow: boolean;
}
