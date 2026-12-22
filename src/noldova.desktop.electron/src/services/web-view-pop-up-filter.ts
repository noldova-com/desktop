/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../interfaces/i-web-view-request-answer.js";
import { Resources } from "../resources.js";
import { WebViewCommit } from "./web-view-commit.js";
import type { WebViewFiltering } from "./web-view-filtering.js";
import { WebViewFrameCommits } from "./web-view-frame-commits.js";

export class WebViewPopUpFilter {
  private readonly contents: IWebViewContents;
  private readonly filtering: WebViewFiltering;
  private readonly isViewFiltered: () => boolean;
  private readonly commit: WebViewCommit;
  private readonly frameCommits: WebViewFrameCommits;

  public constructor(contents: IWebViewContents, filtering: WebViewFiltering, isViewFiltered: () => boolean,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, hasRequestEnds: boolean) {
    this.contents = contents;
    this.filtering = filtering;
    this.isViewFiltered = isViewFiltered;
    this.commit = new WebViewCommit(waitAsync, hasRequestEnds);
    this.frameCommits = new WebViewFrameCommits(waitAsync, hasRequestEnds);
    this.listen(contents);
  }

  public judgeAsync(request: IWebViewRequest): Promise<IWebViewRequestAnswer> {
    this.filtering.setFiltered(this.isViewFiltered());
    if (request.resourceType === Resources.mainFrameResource)
      this.filtering.startLoad(request);
    return this.filtering.judgeAsync(request, () => this.readPageAsync(request), t => this.frameCommits.isShownAsync(t.frameTreeNodeId, request));
  }

  public injectAsync(request: IWebViewRequest): Promise<void> {
    return this.filtering.injectAsync(this.contents, request);
  }

  public startCommit(request: IWebViewRequest): void {
    const status = request.statusCode ?? 0;
    const frame = request.frame ?? null;
    if (Resources.redirectStatuses.includes(status) || Resources.statusesWithoutPage.includes(status) || !this.contents.isLoading())
      return;
    if (request.resourceType === Resources.mainFrameResource)
      this.commit.start(request);
    else if (request.resourceType === Resources.subFrameResource && !Object.isNull(frame))
      this.frameCommits.start(frame.frameTreeNodeId, request, this.contents.readFrameIds());
  }

  public noteRequestEnd(requestId: number): void {
    this.filtering.endRequest(requestId);
    this.commit.endRequest(requestId);
    this.frameCommits.endRequest(requestId);
  }

  public noteDownload(url: string): void {
    const isPage = !Object.isNull(this.commit.findLoad(url));
    const frames = this.frameCommits.findFrames(url);
    if (frames.length + Number(isPage) !== 1)
      return;
    if (isPage)
      this.commit.end();
    for (const frame of frames)
      this.frameCommits.end(frame);
  }

  public end(): void {
    this.filtering.endRequests();
    this.endCommits();
  }

  private listen(contents: IWebViewContents): void {
    contents.on(Resources.didNavigateEvent, () => {
      this.endCommits();
      this.filtering.noteNavigation(contents);
    });
    contents.on(Resources.didStopLoadingEvent, () => this.endCommits());
    contents.on(Resources.didFrameNavigateEvent, (_event, _url, _code, _status, isMainFrame, processId, routingId) => {
      if (!isMainFrame)
        this.endFrameCommit(processId, routingId);
    });
    contents.on(Resources.didFailLoadEvent, (_event, _code, _description, _url, isMainFrame, processId, routingId) => {
      if (isMainFrame)
        this.commit.end();
      else
        this.endFrameCommit(processId, routingId);
    });
  }

  private endCommits(): void {
    this.commit.end();
    this.frameCommits.clear();
  }

  private endFrameCommit(processId: number, routingId: number): void {
    const frame = this.contents.readFrameId(processId, routingId);
    if (!Object.isNull(frame))
      this.frameCommits.end(frame);
  }

  private async readPageAsync(request: IWebViewRequest): Promise<string | null> {
    return await this.commit.isShownAsync(request) && !this.contents.isDestroyed() ? this.contents.getURL() : null;
  }
}
