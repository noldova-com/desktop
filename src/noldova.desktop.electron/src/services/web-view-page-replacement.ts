/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewRefusedPage } from "../models/web-view-refused-page.js";
import { Resources } from "../resources.js";

export class WebViewPageReplacement {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private guest: IWebViewContents | null = null;
  private isNewest: (() => boolean) | null = null;
  private title: string = String.empty;
  private replaced: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private emptyLoader: string | null = null;
  private shownEmpty: IWebViewContents | null = null;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public async replaceAsync(guest: IWebViewContents, isNewest: () => boolean, start: (() => void) | null): Promise<boolean> {
    const limit = new AbortController();
    this.guest = guest;
    this.isNewest = isNewest;
    this.title = guest.getTitle();
    this.replaced = Promise.withResolvers<void>();
    this.emptyLoader = null;
    try {
      return await Promise.race([this.startAsync(guest, start), this.waitAsync(Resources.pageReplacementTimeout, limit.signal).then(() => false, () => false)]);
    }
    finally {
      limit.abort();
      this.guest = null;
      void guest.debugger.sendCommand(Resources.fetchDisableMethod, {}).catch(() => undefined);
    }
  }

  public leaves(guest: IWebViewContents): boolean {
    return this.guest === guest && this.isNewest?.() === true;
  }

  public receive(guest: IWebViewContents, method: string, params: JsonObject, mainFrame: string | null): boolean {
    if (method !== Resources.requestPausedEvent || this.guest !== guest)
      return false;
    const requestId = params[Resources.requestIdField];
    if (params[Resources.frameIdField] !== mainFrame || !this.leaves(guest)) {
      void guest.debugger.sendCommand(Resources.continueRequestMethod, { [Resources.requestIdField]: requestId }).catch(() => undefined);
      return true;
    }
    this.emptyLoader = String(params[Resources.networkIdField]);
    void guest.debugger.sendCommand(Resources.fulfillRequestMethod, { [Resources.requestIdField]: requestId, ...Resources.createEmptyPage(WebViewRefusedPage.escape(this.title)) }).catch(() => undefined);
    return true;
  }

  public noteCommit(guest: IWebViewContents, loader: string): void {
    this.shownEmpty = loader === this.emptyLoader ? guest : null;
  }

  public noteDocument(guest: IWebViewContents): void {
    if (this.guest === guest)
      this.replaced.resolve();
  }

  public takeEmpty(guest: IWebViewContents): boolean {
    const isEmpty = this.shownEmpty === guest;
    if (isEmpty)
      this.shownEmpty = null;
    return isEmpty;
  }

  private async startAsync(guest: IWebViewContents, start: (() => void) | null): Promise<boolean> {
    try {
      await guest.debugger.sendCommand(Resources.fetchEnableMethod, Resources.documentRequests);
    }
    catch {
      return false;
    }
    if (this.leaves(guest))
      start?.();
    await this.replaced.promise;
    return true;
  }
}
