/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { WebViewCertificateRefusal } from "../models/web-view-certificate-refusal.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";

export class WebViewCertificateBook {
  private readonly opened: Set<string> = new Set();
  private readonly fingerprints: Map<string, ReadonlySet<string>> = new Map();

  public accept(refusal: WebViewCertificateRefusal): void {
    this.opened.add(refusal.site);
    this.fingerprints.set(refusal.site, new Set([...this.fingerprints.get(refusal.site) ?? [], refusal.fingerprint]));
  }

  public accepts(refusal: WebViewCertificateRefusal): boolean {
    return this.fingerprints.get(refusal.site)?.has(refusal.fingerprint) === true;
  }

  public wasOpened(site: string): boolean {
    return this.opened.has(site);
  }

  public refuses(request: IWebViewRequest, isView: boolean, isPopUp: boolean): boolean {
    const site = WebViewCertificateBook.siteOf(request.url);
    if (!this.wasOpened(site) || (isView && request.resourceType === Resources.mainFrameResource))
      return false;
    if (isPopUp || !this.fingerprints.has(site))
      return true;
    const page = isView ? WebViewFrameValues.readOne(() => WebViewCertificateBook.findPage(request.frame ?? null)?.url) : null;
    return WebViewCertificateBook.siteOf(page ?? request.initiatorOrigin ?? String.empty) !== site;
  }

  public clear(origin: string | null): boolean {
    if (Object.isNull(origin))
      this.fingerprints.clear();
    else
      this.fingerprints.delete(origin);
    return Object.isNull(origin) ? this.opened.size > 0 : this.wasOpened(origin);
  }

  private static findPage(frame: IWebViewFrame | null): IWebViewFrame | null {
    const parent = frame?.parent ?? null;
    return Object.isNull(parent) ? frame : WebViewCertificateBook.findPage(parent);
  }

  private static siteOf(address: string): string {
    const url = URL.parse(address);
    return url?.origin.replace(url.protocol, Resources.webViewSocketSchemes.get(url.protocol) ?? url.protocol) ?? String.empty;
  }
}
