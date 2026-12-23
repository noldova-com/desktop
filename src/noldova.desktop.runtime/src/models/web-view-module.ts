/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewEvent, WebViewInfo, WebViewPrivacy } from "@noldova/desktop.protocol";

import type { ModuleWebViewFilter } from "../services/web-views/module-web-view-filter.js";

export class WebViewModule {
  public readonly views: Map<string, WebViewInfo> = new Map();
  public readonly listeners: Set<(event: WebViewEvent) => void> = new Set();
  public readonly privacies: Map<string, WebViewPrivacy> = new Map();
  public readonly downloading: Set<string> = new Set();
  public filter: ModuleWebViewFilter | null = null;
}
