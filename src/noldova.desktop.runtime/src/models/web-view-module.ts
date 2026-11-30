/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewEvent, WebViewInfo } from "@noldova/desktop.protocol";

export class WebViewModule {
  public readonly views: Map<string, WebViewInfo> = new Map();
  public readonly listeners: Set<(event: WebViewEvent) => void> = new Set();
}
