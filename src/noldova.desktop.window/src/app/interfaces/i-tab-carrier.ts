/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Tab } from "../models/layout/tab.js";
import type { WindowPoint } from "../models/window-point.js";

export interface ITabCarrier {
  canCarry(tabs: readonly Tab[]): boolean;
  over(point: WindowPoint | null, setId: string | null): void;
  drop(tabs: readonly Tab[], setId: string | null, point: WindowPoint, grab: WindowPoint): void;
}
