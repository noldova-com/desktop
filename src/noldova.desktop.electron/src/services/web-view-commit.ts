/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";

export class WebViewCommit {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private committed: Promise<void> = Promise.resolve();
  private finish: () => void = () => undefined;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public start(): void {
    this.finish();
    const abort = new AbortController();
    const ended = Promise.withResolvers<void>();
    this.committed = ended.promise;
    this.finish = () => {
      abort.abort();
      ended.resolve();
    };
    void this.waitAsync(Resources.webViewCommitTimeout, abort.signal).then(ended.resolve, () => undefined);
  }

  public end(): void {
    this.finish();
  }

  public settleAsync(): Promise<void> {
    return this.committed;
  }
}
