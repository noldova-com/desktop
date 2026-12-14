/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewCommit } from "./web-view-commit.js";

export class WebViewFrameCommits {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly commits: Map<number, WebViewCommit> = new Map();

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public start(frame: number, frames: readonly number[]): void {
    for (const known of [...this.commits.keys()].filter(t => !frames.includes(t)))
      this.end(known);
    const commit = this.commits.get(frame) ?? new WebViewCommit(this.waitAsync);
    this.commits.set(frame, commit);
    commit.start();
  }

  public end(frame: number): void {
    this.commits.get(frame)?.end();
    this.commits.delete(frame);
  }

  public clear(): void {
    for (const frame of [...this.commits.keys()])
      this.end(frame);
  }

  public isShownAsync(frame: number): Promise<boolean> {
    return this.commits.get(frame)?.isShownAsync() ?? Promise.resolve(true);
  }
}
