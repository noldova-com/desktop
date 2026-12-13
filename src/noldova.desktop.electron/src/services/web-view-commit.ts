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
  private shown: Promise<boolean> = Promise.resolve(true);
  private finish: (isShown: boolean) => void = () => undefined;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public start(): void {
    this.finish(false);
    const abort = new AbortController();
    const ended = Promise.withResolvers<boolean>();
    this.shown = ended.promise;
    this.finish = isShown => {
      abort.abort();
      ended.resolve(isShown);
    };
    void this.waitAsync(Resources.webViewCommitTimeout, abort.signal).then(() => ended.resolve(false), () => undefined);
  }

  public end(): void {
    this.finish(true);
    this.shown = Promise.resolve(true);
  }

  public isShownAsync(): Promise<boolean> {
    return this.shown;
  }
}
