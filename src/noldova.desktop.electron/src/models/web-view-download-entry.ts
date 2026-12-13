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

export class WebViewDownloadEntry {
  private finished: WebViewDownload | null = null;

  public readonly id: string;
  public readonly windowId: number;
  public readonly module: string;
  public readonly view: string;
  public readonly item: IWebViewDownloadItem;
  public sentAt: number = 0;
  public sentState: WebViewDownloadState | null = null;

  public constructor(id: string, windowId: number, module: string, view: string, item: IWebViewDownloadItem) {
    this.id = id;
    this.windowId = windowId;
    this.module = module;
    this.view = view;
    this.item = item;
  }

  public get download(): WebViewDownload {
    return this.finished ?? this.read(false);
  }

  public finish(): void {
    this.finished = this.read(true);
  }

  public static nameOf(file: string): string {
    const name = basename(file);
    return String.isNullOrWhitespace(name) ? Resources.webViewDownloadName : name;
  }

  private read(isDone: boolean): WebViewDownload {
    const item = this.item;
    const path = item.getSavePath();
    const isSaved = path.length > 0;
    const name = WebViewDownloadEntry.nameOf(isSaved ? path : item.getFilename());
    const state = this.readState(isDone);
    const reason = state === WebViewDownloadState.Failed ? Resources.webViewDownloadInterrupted : null;
    return new WebViewDownload(this.id, this.view, item.getURL(), name, isSaved ? path : null, item.getMimeType(), item.getReceivedBytes(),
      item.getTotalBytes(),
      item.canResume(), state, reason);
  }

  private readState(isDone: boolean): WebViewDownloadState {
    switch (this.item.getState()) {
      case Resources.downloadCompletedState:
        return WebViewDownloadState.Completed;
      case Resources.downloadCancelledState:
        return WebViewDownloadState.Cancelled;
      case Resources.downloadInterruptedState:
        return isDone ? WebViewDownloadState.Failed : WebViewDownloadState.Paused;
      default:
        return this.item.isPaused() ? WebViewDownloadState.Paused : WebViewDownloadState.Progressing;
    }
  }
}
