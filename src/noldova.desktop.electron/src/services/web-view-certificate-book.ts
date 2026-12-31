/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WebViewCertificateRefusal } from "../models/web-view-certificate-refusal.js";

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

  public clear(): void {
    this.fingerprints.clear();
  }
}
