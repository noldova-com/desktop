/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewStuckPage {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private watch: AbortController = new AbortController();

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public async holdsLoadAsync(guest: IWebViewContents, isHeld: () => boolean): Promise<boolean> {
    this.end();
    this.watch = new AbortController();
    const signal = this.watch.signal;
    do {
      const answer = WebViewStuckPage.askAsync(guest);
      let hasAnswered = await this.isWithinAsync(answer, Resources.stuckPageTimeout, signal);
      while (!hasAnswered && !signal.aborted && guest.isLoadingMainFrame()) {
        const wasHeld = isHeld();
        hasAnswered = await this.isWithinAsync(answer, Resources.stuckPageStep, signal);
        if (!hasAnswered && !signal.aborted && wasHeld && isHeld())
          return true;
      }
      if (!signal.aborted)
        await this.waitAsync(Resources.stuckPageStep, signal).catch(() => undefined);
    }
    while (!signal.aborted && guest.isLoadingMainFrame());
    return false;
  }

  public async freeAsync(guest: IWebViewContents, timeout: number = Resources.stuckPageTimeout): Promise<boolean> {
    const limit = new AbortController();
    const hasAnswered = await this.isWithinAsync(WebViewStuckPage.askAsync(guest), timeout, limit.signal);
    if (!hasAnswered)
      await this.isWithinAsync(guest.debugger.sendCommand(Resources.endScriptMethod, {}), Resources.stuckPageStep, limit.signal);
    limit.abort();
    return !hasAnswered;
  }

  public end(): void {
    this.watch.abort();
  }

  private isWithinAsync(answer: Promise<unknown>, milliseconds: number, signal: AbortSignal): Promise<boolean> {
    return Promise.race([answer.then(() => true, () => true), this.waitAsync(milliseconds, signal).then(() => false, () => false)]);
  }

  private static askAsync(guest: IWebViewContents): Promise<unknown> {
    return guest.executeJavaScriptInMainFrame(Resources.stuckPageScript);
  }
}
