/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { WebViewFrameLoad } from "../models/web-view-frame-load.js";
import { Resources } from "../resources.js";

export class WebViewFrameLoads {
  private readonly loads: Map<number, WebViewFrameLoad> = new Map();

  public start(frame: IWebViewFrame): void {
    this.loads.set(frame.frameTreeNodeId, new WebViewFrameLoad());
  }

  public noteRequest(request: IWebViewRequest): void {
    const frame = request.frame?.frameTreeNodeId;
    if (Resources.documentResources.includes(request.resourceType) && !Object.isUndefined(frame))
      this.loads.get(frame)?.ask(request);
  }

  public noteDocument(frame: number | null): void {
    if (!Object.isNull(frame))
      this.loads.get(frame)?.noteDocument();
  }

  public noteDownload(url: string): boolean {
    const downloads = [...this.loads.values()].filter(t => t.mayDownload(url));
    for (const load of downloads)
      load.noteDownload();
    return downloads.length > 0;
  }

  public end(frame: number | null | undefined): boolean {
    return !Object.isNullOrUndefined(frame) && this.loads.delete(frame);
  }

  public endRequest(request: number, frames: readonly number[]): boolean {
    const ended = [...this.loads].filter(([frame, load]) => load.isOf(request) || !frames.includes(frame));
    for (const [frame] of ended)
      this.loads.delete(frame);
    return ended.length > 0;
  }

  public clear(): void {
    this.loads.clear();
  }

  public isLoading(frames: readonly number[]): boolean {
    return frames.some(t => this.loads.get(t)?.isLoading === true);
  }
}
