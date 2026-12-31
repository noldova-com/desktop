/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import type { WebViewPane } from "@noldova/desktop.protocol";

import type { MovingViews } from "../services/moving-views.js";
import type { OpenWindow } from "../services/open-window.js";

export interface ILeavingTabs {
  readonly source: OpenWindow;
  readonly page: number;
  readonly clears: number;
  readonly panes: readonly WebViewPane[];
  readonly views: MovingViews;
  readonly rest: JsonObject;
}
