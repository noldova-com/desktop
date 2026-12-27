/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPageLead } from "./web-view-page-lead.js";

export class WebViewNavigationPolicy {
  public readonly origins: readonly string[];
  public readonly permission: symbol | null;
  public readonly opensLocal: boolean;
  public readonly opensNames: boolean;
  public readonly lead: WebViewPageLead | null;

  public constructor(origins: readonly string[], permission: symbol | null = null, opensLocal: boolean = false, opensNames: boolean = opensLocal,
    lead: WebViewPageLead | null = null) {
    this.origins = [...origins];
    this.permission = permission;
    this.opensLocal = opensLocal;
    this.opensNames = opensNames;
    this.lead = lead;
  }

  public ledBy(lead: WebViewPageLead | null): WebViewNavigationPolicy {
    return lead === this.lead ? this : new WebViewNavigationPolicy(this.origins, this.permission, this.opensLocal, this.opensNames, lead);
  }

  public openingLocal(opensLocal: boolean, opensNames: boolean = opensLocal): WebViewNavigationPolicy {
    return opensLocal === this.opensLocal && opensNames === this.opensNames ? this
      : new WebViewNavigationPolicy(this.origins, this.permission, opensLocal, opensNames, this.lead);
  }
}
