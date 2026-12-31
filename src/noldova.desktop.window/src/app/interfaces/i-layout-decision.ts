/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Tab } from "../models/layout/tab.js";

export interface ILayoutDecision {
  readonly move: string;
  readonly goneIfTaken: readonly Tab[];
  readonly arrive?: () => void;
  readonly listTitles?: () => ReadonlyMap<string, string>;
}
