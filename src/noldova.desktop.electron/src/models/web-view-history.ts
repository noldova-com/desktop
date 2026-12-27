/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewHistoryEntry } from "../interfaces/i-web-view-history-entry.js";

export class WebViewHistory {
  public readonly entries: readonly IWebViewHistoryEntry[];
  public readonly index: number;

  public constructor(entries: readonly IWebViewHistoryEntry[], index: number) {
    this.entries = [...entries];
    this.index = index;
  }

  public get currentUrl(): string | null {
    return this.entries[this.index]?.url ?? null;
  }
}
