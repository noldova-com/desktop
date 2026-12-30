/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WindowRegistry } from "../models/window-registry.js";
import type { LayoutKeeper } from "../services/layout-keeper.js";
import type { MovingViews } from "../services/moving-views.js";
import type { OpenWindow } from "../services/open-window.js";
import type { WebViewHistoryClears } from "../services/web-view-history-clears.js";
import type { WebViewSessionStore } from "../services/web-view-session-store.js";
import type { ICarriedPane } from "./i-carried-pane.js";

export interface ITabMovesOptions {
  readonly windows: WindowRegistry;
  readonly layout: LayoutKeeper;
  readonly sessions: WebViewSessionStore;
  readonly clears: WebViewHistoryClears;
  readonly hold: (source: OpenWindow, panes: readonly ICarriedPane[]) => MovingViews;
  readonly openAt: (source: OpenWindow, key: string, x: number, y: number) => boolean;
  readonly close: (key: string) => void;
  readonly isListedAsync: (key: string) => Promise<boolean>;
  readonly knowsPlaces: () => boolean;
  readonly log: (text: string) => void;
}
