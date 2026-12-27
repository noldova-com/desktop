/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { WebViewLocalLoad } from "./web-view-local-load.js";
import type { WebViewPageLead } from "./web-view-page-lead.js";

export class WebViewAskedPage {
  private readonly address: string;

  public readonly lead: WebViewPageLead | null;

  public constructor(url: string, lead: WebViewPageLead | null) {
    this.address = WebViewLocalLoad.withoutFragment(url).href;
    this.lead = lead;
  }

  public isAt(url: string): boolean {
    return WebViewLocalLoad.withoutFragment(url).href === this.address;
  }
}
