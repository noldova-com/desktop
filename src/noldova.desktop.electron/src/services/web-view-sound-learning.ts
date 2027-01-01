/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewSoundLearning {
  private readonly learn: (address: string) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private address: string | null = null;
  private heard: number = 0;
  private since: number | null = null;
  private limit: AbortController = new AbortController();

  public constructor(learn: (address: string) => void, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.learn = learn;
    this.waitAsync = waitAsync;
    this.now = now;
  }

  public start(address: string): void {
    this.stop();
    this.address = address;
  }

  public startAgain(isAffected: (address: string) => boolean): void {
    if (Object.isNull(this.address) || !isAffected(this.address))
      return;
    this.pause();
    this.heard = 0;
  }

  public stop(): void {
    this.pause();
    this.address = null;
    this.heard = 0;
  }

  public noteHeard(isHeard: boolean): void {
    this.pause();
    const address = this.address;
    if (!isHeard || Object.isNull(address))
      return;
    this.since = this.now();
    const limit = new AbortController();
    this.limit = limit;
    void this.waitAsync(Math.max(0, Resources.webViewSoundLearningTime - this.heard), limit.signal).then(() => {
      if (limit.signal.aborted)
        return;
      this.stop();
      this.learn(address);
    }, () => undefined);
  }

  private pause(): void {
    this.limit.abort();
    if (!Object.isNull(this.since))
      this.heard += this.now() - this.since;
    this.since = null;
  }
}
