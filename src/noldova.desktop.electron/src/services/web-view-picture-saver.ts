/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { Resources } from "../resources.js";
import { WebViewAskedLoad } from "./web-view-asked-load.js";
import type { WebViewDownloadGate } from "./web-view-download-gate.js";

export class WebViewPictureSaver {
  private readonly gate: WebViewDownloadGate;
  private readonly sources: Map<string, string | null> = new Map();

  public constructor(gate: WebViewDownloadGate) {
    this.gate = gate;
  }

  public get isAllowed(): boolean {
    return this.gate.allowsPicture;
  }

  public note(request: IWebViewRequest): void {
    if (request.resourceType !== Resources.pictureMedia)
      return;
    const address = WebViewAskedLoad.withoutFragment(request.url);
    const source = WebViewPictureSaver.readSource(request);
    const known = this.sources.get(address);
    this.sources.set(address, Object.isUndefined(known) || known === source ? source : null);
    for (const oldest of [...this.sources.keys()].slice(0, Math.max(0, this.sources.size - Resources.pictureSourceLimit)))
      this.sources.delete(oldest);
  }

  public forget(): void {
    this.sources.clear();
  }

  public save(guest: IWebViewContents, address: string): boolean {
    if (!this.isAllowed)
      return false;
    const picture = WebViewAskedLoad.withoutFragment(address);
    const mark = `${Resources.pictureMarkStart}${randomUUID()}`;
    this.gate.expectPicture(mark, picture);
    try {
      guest.downloadURL(`${picture}${mark}`, this.sources.get(picture) ?? null);
      return true;
    }
    catch {
      this.gate.dropPicture(mark);
      return false;
    }
  }

  private static readSource(request: IWebViewRequest): string | null {
    const named = Object.entries(request.requestHeaders ?? {}).find(([name]) => name.toLowerCase() === Resources.refererHeader)?.[1];
    const origin = URL.parse(named ?? String.empty)?.origin ?? Resources.nullOrigin;
    return origin === Resources.nullOrigin ? null : `${origin}/`;
  }
}
