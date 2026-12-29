/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { OpenWindow } from "../services/open-window.js";

export interface IWaitingTabs {
  readonly target: OpenWindow;
  readonly claimAsync: () => Promise<boolean>;
  readonly answerAsync: (layout: JsonObject | null) => Promise<boolean>;
  readonly end: () => void;
}
