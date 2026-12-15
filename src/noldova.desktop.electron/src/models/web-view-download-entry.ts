/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basename } from "node:path";

import "@noldova/context.core";
import { WebViewDownload, WebViewDownloadState } from "@noldova/desktop.protocol";

import type { IWebViewDownloadItem } from "../interfaces/i-web-view-download-item.js";
import { Resources } from "../resources.js";
import type { WebViewDownloadStore } from "../services/web-view-download-store.js";
import { WebViewDownloadName } from "./web-view-download-name.js";

export class WebViewDownloadEntry {
  private finished: WebViewDownload | null = null;

  public readonly id: string;
  public readonly windowId: number;
  public readonly module: string;
  public readonly view: string;
  public readonly item: IWebViewDownloadItem;
  public readonly store: WebViewDownloadStore | null;
  public sentAt: number = 0;
  public sentState: WebViewDownloadState | null = null;
  public isReportWaiting: boolean = false;

  public constructor(id: string, windowId: number, module: string, view: string, item: IWebViewDownloadItem, store: WebViewDownloadStore | null) {
    this.id = id;
    this.windowId = windowId;
    this.module = module;
    this.view = view;
    this.item = item;
    this.store = store;
  }

  public get download(): WebViewDownload {
    return this.finished ?? this.read(false);
  }

  public get isEnded(): boolean {
    return !Object.isNull(this.finished);
  }

  public finish(): WebViewDownload {
    const finished = this.read(true);
    this.finished = finished;
    return finished;
  }

  public settle(finished: WebViewDownload, path: string | null): void {
    this.finished = Object.isNull(path)
      ? WebViewDownloadEntry.change(finished, null, WebViewDownloadState.Failed, this.readFailure())
      : WebViewDownloadEntry.change(finished, path, WebViewDownloadState.Completed, null);
  }

  private read(isDone: boolean): WebViewDownload {
    const item = this.item;
    const path = Object.isNull(this.store) ? item.getSavePath() : String.empty;
    const isSaved = path.length > 0;
    const name = this.store?.name ?? WebViewDownloadName.of(isSaved ? path : item.getFilename());
    const state = this.readState(isDone);
    const reason = state === WebViewDownloadState.Failed ? Resources.webViewDownloadInterrupted : null;
    return new WebViewDownload(this.id, this.view, item.getURL(), name.text, isSaved ? path : null, item.getMimeType(), item.getReceivedBytes(),
      item.getTotalBytes(), item.canResume(), state, reason);
  }

  private readFailure(): string {
    const kept = this.store?.keptPath ?? null;
    return Object.isNull(kept) ? Resources.webViewDownloadNotSaved : Resources.formatWebViewDownloadNotSavedButKept(kept);
  }

  private readState(isDone: boolean): WebViewDownloadState {
    switch (this.item.getState()) {
      case Resources.downloadCompletedState:
        return WebViewDownloadState.Progressing;
      case Resources.downloadCancelledState:
        return WebViewDownloadState.Cancelled;
      case Resources.downloadInterruptedState:
        return isDone ? WebViewDownloadState.Failed : WebViewDownloadState.Paused;
      default:
        return this.item.isPaused() ? WebViewDownloadState.Paused : WebViewDownloadState.Progressing;
    }
  }

  private static change(download: WebViewDownload, path: string | null, state: WebViewDownloadState, reason: string | null): WebViewDownload {
    const name = Object.isNull(path) ? download.name : basename(path);
    return new WebViewDownload(download.id, download.view, download.address, name, path, download.type, download.received, download.total, download.canResume,
      state, reason);
  }
}
