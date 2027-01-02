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
import { Resources } from "../resources.js";

export class WebViewFrameLoads {
  private readonly loads: Map<number, IWebViewRequest | null> = new Map();

  public start(frame: IWebViewFrame): void {
    this.loads.set(frame.frameTreeNodeId, null);
  }

  public noteRequest(request: IWebViewRequest): void {
    const frame = request.frame?.frameTreeNodeId;
    if (Resources.documentResources.includes(request.resourceType) && !Object.isUndefined(frame) && this.loads.has(frame))
      this.loads.set(frame, request);
  }

  public end(frame: number | null | undefined): boolean {
    return !Object.isNullOrUndefined(frame) && this.loads.delete(frame);
  }

  public endRequest(request: number, frames: readonly number[]): boolean {
    return this.endWhere((t, frame) => t?.id === request || !frames.includes(frame));
  }

  public endDownload(url: string): boolean {
    return this.endWhere(t => t?.url === url);
  }

  public clear(): void {
    this.loads.clear();
  }

  public isLoading(frames: readonly number[]): boolean {
    return frames.some(t => this.loads.has(t));
  }

  private endWhere(isOver: (request: IWebViewRequest | null, frame: number) => boolean): boolean {
    const ended = [...this.loads].filter(([frame, request]) => isOver(request, frame));
    for (const [frame] of ended)
      this.loads.delete(frame);
    return ended.length > 0;
  }
}
