/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { Resources } from "../resources.js";

export class WebViewCommit {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private load: IWebViewRequest | null = null;
  private shown: PromiseWithResolvers<boolean> | null = null;
  private clock: AbortController = new AbortController();
  private isUnknown: boolean = false;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public start(load: IWebViewRequest): void {
    this.clock.abort();
    this.load = load;
    this.isUnknown = false;
    this.shown ??= Promise.withResolvers<boolean>();
  }

  public end(): void {
    this.clock.abort();
    this.load = null;
    this.isUnknown = false;
    this.settle(true);
  }

  public endRequest(request: number, isAborted: boolean): void {
    if (this.load?.id !== request)
      return;
    if (isAborted) {
      this.end();
      return;
    }
    this.clock.abort();
    this.clock = new AbortController();
    void this.waitAsync(Resources.webViewCommitTimeout, this.clock.signal).then(() => {
      this.isUnknown = true;
      this.settle(false);
    }, () => undefined);
  }

  public endDownload(url: string): void {
    if (this.load?.url === url)
      this.end();
  }

  public async isShownAsync(request: IWebViewRequest): Promise<boolean> {
    const shown = this.shown;
    if (Object.isNull(shown))
      return !this.isUnknown;
    if (request.resourceType !== Resources.xhrResource)
      return await shown.promise;
    const limit = new AbortController();
    const isShown = await Promise.race([shown.promise, this.waitAsync(Resources.webViewBlockingRequestTimeout, limit.signal).then(() => false, () => false)]);
    limit.abort();
    return isShown;
  }

  private settle(isShown: boolean): void {
    this.shown?.resolve(isShown);
    this.shown = null;
  }
}
