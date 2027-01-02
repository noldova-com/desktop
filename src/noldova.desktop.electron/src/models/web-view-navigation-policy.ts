/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewLogins } from "../services/web-view-logins.js";
import type { WebViewPageLead } from "./web-view-page-lead.js";

export class WebViewNavigationPolicy {
  private readonly loginUrl: string | null;

  public readonly isFromAgent: boolean;
  public readonly networkSites: ReadonlyMap<string, symbol>;
  public readonly origins: readonly string[];
  public readonly permission: symbol | null;
  public readonly opensLocal: boolean;
  public readonly opensNames: boolean;
  public readonly lead: WebViewPageLead | null;

  public constructor(origins: readonly string[], permission: symbol | null = null, opensLocal: boolean = false, opensNames: boolean = opensLocal,
    lead: WebViewPageLead | null = null, loginUrl: string | null = null, networkSites: ReadonlyMap<string, symbol> = new Map(), isFromAgent: boolean = false) {
    this.isFromAgent = isFromAgent;
    this.networkSites = networkSites;
    this.origins = [...origins];
    this.permission = permission;
    this.opensLocal = opensLocal;
    this.opensNames = opensNames;
    this.lead = lead;
    this.loginUrl = loginUrl;
  }

  public ledBy(lead: WebViewPageLead | null, isFromAgent: boolean = this.isFromAgent): WebViewNavigationPolicy {
    return lead === this.lead && isFromAgent === this.isFromAgent ? this
      : new WebViewNavigationPolicy(this.origins, this.permission, this.opensLocal, this.opensNames, lead, this.loginUrl, this.networkSites, isFromAgent);
  }

  public openingLocal(opensLocal: boolean, opensNames: boolean = opensLocal): WebViewNavigationPolicy {
    return opensLocal === this.opensLocal && opensNames === this.opensNames ? this
      : new WebViewNavigationPolicy(this.origins, this.permission, opensLocal, opensNames, this.lead, this.loginUrl, this.networkSites, this.isFromAgent);
  }

  public signingIn(loginUrl: string | null): WebViewNavigationPolicy {
    return loginUrl === this.loginUrl ? this : new WebViewNavigationPolicy(this.origins, this.permission, this.opensLocal, this.opensNames, this.lead, loginUrl, this.networkSites, this.isFromAgent);
  }

  public loadedUrl(url: string): string {
    return Object.isNull(this.loginUrl) || WebViewLogins.withoutLogin(this.loginUrl) !== url ? url : this.loginUrl;
  }
}
