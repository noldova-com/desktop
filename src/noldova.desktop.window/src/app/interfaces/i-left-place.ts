/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DocumentTab } from "../models/layout/document-tab.js";
import type { TabSet } from "../models/layout/tab-set.js";

export interface ILeftPlace {
  readonly tab: DocumentTab;
  readonly groupId: number;
  readonly index: number;
  readonly set: TabSet | null;
}
