/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { WebViewCommit } from "./web-view-commit.js";

export class WebViewFrameCommits {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly hasRequestEnds: boolean;
  private readonly commits: Map<number, WebViewCommit> = new Map();

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, hasRequestEnds: boolean) {
    this.waitAsync = waitAsync;
    this.hasRequestEnds = hasRequestEnds;
  }

  public start(frame: number, load: IWebViewRequest, frames: readonly number[]): void {
    for (const known of [...this.commits.keys()].filter(t => !frames.includes(t)))
      this.end(known);
    const commit = this.commits.get(frame) ?? new WebViewCommit(this.waitAsync, this.hasRequestEnds);
    this.commits.set(frame, commit);
    commit.start(load);
  }

  public end(frame: number): void {
    this.commits.get(frame)?.end();
    this.commits.delete(frame);
  }

  public endRequest(request: number): void {
    for (const commit of this.commits.values())
      commit.endRequest(request);
  }

  public findFrames(url: string): readonly number[] {
    return [...this.commits].filter(([, commit]) => !Object.isNull(commit.findLoad(url))).map(([frame]) => frame);
  }

  public clear(): void {
    for (const frame of [...this.commits.keys()])
      this.end(frame);
  }

  public async isShownAsync(frame: number, request: IWebViewRequest): Promise<boolean> {
    return await this.commits.get(frame)?.isShownAsync(request) ?? true;
  }
}
