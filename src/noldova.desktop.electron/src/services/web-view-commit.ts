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
  private readonly hasRequestEnds: boolean;
  private load: IWebViewRequest | null = null;
  private shown: PromiseWithResolvers<boolean> | null = null;
  private clock: AbortController = new AbortController();
  private isUnknown: boolean = false;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, hasRequestEnds: boolean) {
    this.waitAsync = waitAsync;
    this.hasRequestEnds = hasRequestEnds;
  }

  public get isPending(): boolean {
    return !Object.isNull(this.shown);
  }

  public start(load: IWebViewRequest): void {
    this.clock.abort();
    this.load = load;
    this.isUnknown = false;
    this.shown ??= Promise.withResolvers<boolean>();
    if (!this.hasRequestEnds)
      this.startClock();
  }

  public end(): void {
    this.clock.abort();
    this.load = null;
    this.isUnknown = false;
    this.settle(true);
  }

  public endRequest(request: number): void {
    if (this.load?.id === request)
      this.startClock();
  }

  public findLoad(url: string): number | null {
    return this.load?.url === url ? this.load.id : null;
  }

  public async isShownAsync(request: IWebViewRequest): Promise<boolean> {
    if (request.resourceType === Resources.xhrResource)
      return this.waitBrieflyAsync();
    return Object.isNull(this.shown) ? !this.isUnknown : await this.shown.promise;
  }

  public async waitBrieflyAsync(): Promise<boolean> {
    const shown = this.shown;
    if (Object.isNull(shown))
      return !this.isUnknown;
    const limit = new AbortController();
    const isShown = await Promise.race([shown.promise, this.waitAsync(Resources.webViewBlockingRequestTimeout, limit.signal).then(() => false, () => false)]);
    limit.abort();
    return isShown;
  }

  private startClock(): void {
    this.clock.abort();
    this.clock = new AbortController();
    void this.waitAsync(Resources.webViewCommitTimeout, this.clock.signal).then(() => {
      this.isUnknown = true;
      this.settle(false);
    }, () => undefined);
  }

  private settle(isShown: boolean): void {
    this.shown?.resolve(isShown);
    this.shown = null;
  }
}
