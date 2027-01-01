/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WebViewBookFile } from "./web-view-book-file.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewSoundBook {
  private readonly isKept: boolean;
  private readonly file: WebViewBookFile;
  private hosts: readonly string[] = [];
  private readonly cleared: string[] = [];

  public constructor(folder: string | null, module: string, log: (text: string) => void) {
    this.isKept = !Object.isNull(folder);
    this.file = new WebViewBookFile(Object.isNull(folder) ? null : join(folder, Resources.webViewSoundSitesFile), t => this.take(t), () => this.format(),
      t => log(Resources.formatWebViewSoundSitesUnread(module, String(t))), t => log(Resources.formatWebViewSoundSitesUnsaved(module, String(t))));
  }

  public loadAsync(): Promise<void> {
    return this.file.loadAsync();
  }

  public has(host: string): boolean {
    return this.hosts.some(t => WebViewSite.isSameHost(t, host));
  }

  public noteAsync(host: string): Promise<boolean> {
    const last = this.hosts.at(-1);
    if (!this.isKept || !Object.isUndefined(last) && WebViewSite.isSameHost(last, host))
      return Promise.resolve(this.isKept);
    this.hosts = [...this.hosts.filter(t => !WebViewSite.isSameHost(t, host)), host].slice(-Resources.webViewSoundSiteLimit);
    return this.file.saveAsync();
  }

  public clearAsync(host: string | null = null): Promise<boolean> {
    if (Object.isNull(host)) {
      this.hosts = [];
      this.file.replace();
    }
    else {
      this.hosts = this.hosts.filter(t => !WebViewSite.isSameHost(t, host));
      this.cleared.push(host);
    }
    return this.file.saveAsync();
  }

  private take(text: string): void {
    const kept = JsonReader.parse(text).readStringArray(Resources.sitesField).filter(t => !this.has(t) && !this.cleared.some(u => WebViewSite.isSameHost(u, t)));
    this.hosts = [...kept, ...this.hosts].slice(-Resources.webViewSoundSiteLimit);
  }

  private format(): string | null {
    return this.hosts.length === 0 ? null : JSON.stringify({ [Resources.sitesField]: this.hosts });
  }
}
