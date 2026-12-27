/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { NavigationEntry } from "electron";
import type { JsonObject } from "@noldova/context.json";

export interface IWebViewHistoryEntry extends NavigationEntry {
  readonly savedPage?: JsonObject;
  readonly isLed?: boolean;
}
