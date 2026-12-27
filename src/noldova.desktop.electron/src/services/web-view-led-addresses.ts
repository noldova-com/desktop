/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewHistory } from "../models/web-view-history.js";
import { WebViewLocalLoad } from "../models/web-view-local-load.js";
import { WebViewPageLead } from "../models/web-view-page-lead.js";
import { Resources } from "../resources.js";

export class WebViewLedAddresses {
  private readonly addresses: Set<string> = new Set();

  public constructor(history: WebViewHistory | null) {
    for (const { url } of history?.entries.filter(t => t.isLed === true) ?? [])
      this.note(url);
  }

  public note(url: string): void {
    if (!URL.canParse(url))
      return;
    const address = WebViewLocalLoad.withoutFragment(url).href;
    this.addresses.delete(address);
    this.addresses.add(address);
    for (const oldest of [...this.addresses].slice(0, Math.max(0, this.addresses.size - Resources.ledAddressLimit)))
      this.addresses.delete(oldest);
  }

  public findLead(url: string): WebViewPageLead | null {
    return this.covers(url) ? new WebViewPageLead(null, null) : null;
  }

  public mark(history: WebViewHistory): WebViewHistory {
    return new WebViewHistory(history.entries.map(t => this.covers(t.url) ? { ...t, isLed: true } : t), history.index);
  }

  private covers(url: string): boolean {
    return URL.canParse(url) && this.addresses.has(WebViewLocalLoad.withoutFragment(url).href);
  }
}
