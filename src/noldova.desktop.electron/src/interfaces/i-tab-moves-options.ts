/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPane } from "@noldova/desktop.protocol";

import type { WindowRegistry } from "../models/window-registry.js";
import type { LayoutKeeper } from "../services/layout-keeper.js";
import type { OpenWindow } from "../services/open-window.js";
import type { WebViewSessionStore } from "../services/web-view-session-store.js";

export interface ITabMovesOptions {
  readonly windows: WindowRegistry;
  readonly layout: LayoutKeeper;
  readonly sessions: WebViewSessionStore;
  readonly saveAsync: (source: OpenWindow, pane: WebViewPane, accepted: ReadonlySet<string>) => Promise<boolean>;
  readonly release: (source: OpenWindow, pane: WebViewPane) => void;
  readonly openAt: (source: OpenWindow, key: string, x: number, y: number) => boolean;
  readonly knowsPlaces: () => boolean;
  readonly log: (text: string) => void;
}
