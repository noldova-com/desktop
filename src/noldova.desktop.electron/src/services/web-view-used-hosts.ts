/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewSite } from "./web-view-site.js";

export class WebViewUsedHosts {
  private readonly hosts: string[] = [];

  public add(host: string): void {
    if (!String.isNullOrWhitespace(host) && !this.has(host))
      this.hosts.push(host);
  }

  public has(host: string): boolean {
    return this.hosts.some(t => WebViewSite.isSameHost(t, host));
  }
}
