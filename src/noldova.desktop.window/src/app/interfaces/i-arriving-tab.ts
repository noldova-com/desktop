/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DocumentLook } from "../models/document-look.js";
import type { DocumentTab } from "../models/layout/document-tab.js";

export interface IArrivingTab {
  readonly tab: DocumentTab;
  readonly title: string;
  readonly look: DocumentLook;
}
