/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basename } from "node:path";

import "@noldova/context.core";
import { WebViewDownload, WebViewDownloadFailure, WebViewDownloadState } from "@noldova/desktop.protocol";

import type { IWebViewDownloadItem } from "../interfaces/i-web-view-download-item.js";
import { Resources } from "../resources.js";
import { WebViewAskedLoad } from "../services/web-view-asked-load.js";
import type { WebViewDownloadStore } from "../services/web-view-download-store.js";
import { WebViewDownloadName } from "./web-view-download-name.js";
import { WebViewDownloadPlace } from "./web-view-download-place.js";

export class WebViewDownloadEntry {
  private readonly place: PromiseWithResolvers<WebViewDownloadPlace | null> = Promise.withResolvers();
  private readonly offered: WebViewDownloadName;
  private readonly isPicture: boolean;
  private finished: WebViewDownload | null = null;
  private isWaiting: boolean;
  private isHeld: boolean = false;
  private isDropped: boolean = false;

  public readonly id: string;
  public readonly windowId: number;
  public readonly module: string;
  public readonly view: string;
  public readonly item: IWebViewDownloadItem;
  public readonly store: WebViewDownloadStore | null;
  public readonly asks: boolean;
  public sentAt: number = 0;
  public sentState: WebViewDownloadState | null = null;
  public sentFailure: WebViewDownloadFailure | null = null;
  public isReportWaiting: boolean = false;
  public isAsking: boolean = false;
  public isDiskFull: boolean = false;
  public interruptions: number = 0;

  public constructor(id: string, windowId: number, module: string, view: string, item: IWebViewDownloadItem, offered: WebViewDownloadName,
    store: WebViewDownloadStore | null, asks: boolean, isWaiting: boolean, isPicture: boolean) {
    this.id = id;
    this.windowId = windowId;
    this.module = module;
    this.view = view;
    this.item = item;
    this.offered = offered;
    this.isPicture = isPicture;
    this.store = store;
    this.asks = asks;
    this.isWaiting = isWaiting;
    if (!isWaiting)
      this.place.resolve(new WebViewDownloadPlace(null));
  }

  public get download(): WebViewDownload {
    const download = this.finished ?? this.read(false);
    return this.isWaiting && download.isActive ? WebViewDownloadEntry.change(download, null, WebViewDownloadState.Waiting) : download;
  }

  public get placed(): Promise<WebViewDownloadPlace | null> {
    return this.place.promise;
  }

  public get isEnded(): boolean {
    return !Object.isNull(this.finished);
  }

  public get isChoosing(): boolean {
    return this.isAsking || (Object.isNull(this.store) && this.download.isActive && Object.isNull(this.download.path));
  }

  public get isRunning(): boolean {
    return !this.isEnded && this.item.getState() === Resources.downloadProgressingState;
  }

  public get isStill(): boolean {
    return this.isRunning && !this.isChoosing && this.item.isPaused();
  }

  public finish(): WebViewDownload {
    const finished = this.read(true);
    if (this.isDropped)
      return finished.isActive && !Object.isNull(finished.path) ? finished : WebViewDownloadEntry.change(finished, null, WebViewDownloadState.Cancelled);
    this.finished = finished.state === WebViewDownloadState.Failed
      ? WebViewDownloadEntry.change(finished, finished.path, WebViewDownloadState.Progressing) : finished;
    return finished;
  }

  public allow(): void {
    this.isWaiting = false;
  }

  public pause(): void {
    this.isHeld = false;
    this.item.pause();
  }

  public async holdAsync(waitAsync: () => Promise<void>): Promise<void> {
    if (this.isHeld || this.item.isPaused())
      return;
    this.isHeld = true;
    this.item.pause();
    while (this.isHeld && !this.isEnded && this.isChoosing)
      await waitAsync();
    if (this.isHeld && !this.isEnded)
      this.item.resume();
    this.isHeld = false;
  }

  public put(place: WebViewDownloadPlace): void {
    this.place.resolve(place);
  }

  public cancel(): void {
    const isWaiting = this.isWaiting;
    const finished = this.finished;
    this.isWaiting = false;
    this.place.resolve(null);
    if (Object.isNull(finished))
      this.item.cancel();
    else if (isWaiting)
      this.settleCancelled(finished);
  }

  public drop(): void {
    this.isDropped = true;
    this.isWaiting = false;
    this.isHeld = false;
    this.place.resolve(null);
    this.settleCancelled(this.read(false));
  }

  public settle(finished: WebViewDownload, path: string | null, isDiskFull: boolean): void {
    if (!Object.isNull(path)) {
      this.finished = WebViewDownloadEntry.change(finished, path, WebViewDownloadState.Completed);
      return;
    }
    const kept = this.store?.keptPath ?? null;
    const reason = isDiskFull ? Resources.webViewDownloadDiskFull : this.asks ? Resources.webViewDownloadNotSavedThere : Resources.webViewDownloadNotSaved;
    this.finished = Object.isNull(kept)
      ? WebViewDownloadEntry.change(finished, null, WebViewDownloadState.Failed, reason, isDiskFull ? WebViewDownloadFailure.DiskFull : WebViewDownloadFailure.NotSaved)
      : WebViewDownloadEntry.change(finished, kept, WebViewDownloadState.Failed, Resources.formatWebViewDownloadNotSavedButKept(reason, kept), WebViewDownloadFailure.Kept);
  }

  public settleCancelled(finished: WebViewDownload): void {
    this.finished = WebViewDownloadEntry.change(finished, null, WebViewDownloadState.Cancelled);
  }

  public refuse(reason: string): void {
    this.finished = WebViewDownloadEntry.change(this.read(false), null, WebViewDownloadState.Failed, reason);
  }

  public settleFailed(finished: WebViewDownload, isDiskFull: boolean): void {
    this.finished = isDiskFull
      ? WebViewDownloadEntry.change(finished, finished.path, WebViewDownloadState.Failed, Resources.webViewDownloadDiskFull, WebViewDownloadFailure.DiskFull) : finished;
  }

  private read(isDone: boolean): WebViewDownload {
    const item = this.item;
    const path = Object.isNull(this.store) ? item.getSavePath() : String.empty;
    const isSaved = path.length > 0;
    const name = this.store?.name ?? (isSaved ? WebViewDownloadName.of(path) : this.offered);
    const state = this.readState(isDone);
    const reason = state === WebViewDownloadState.Failed ? Resources.webViewDownloadInterrupted : null;
    const interruption = this.isDiskFull ? WebViewDownloadFailure.DiskFull : WebViewDownloadFailure.Stopped;
    const address = this.isPicture ? WebViewAskedLoad.withoutFragment(item.getURL()) : item.getURL();
    return new WebViewDownload(this.id, this.view, address, name.text, isSaved ? path : null, item.getMimeType(), item.getReceivedBytes(),
      item.getTotalBytes(), item.canResume(), state, reason, state === WebViewDownloadState.Paused && item.getState() === Resources.downloadInterruptedState ? interruption : undefined);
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
        return this.item.isPaused() && !this.isHeld ? WebViewDownloadState.Paused : WebViewDownloadState.Progressing;
    }
  }

  private static change(download: WebViewDownload, path: string | null, state: WebViewDownloadState, reason: string | null = null,
    failure?: WebViewDownloadFailure): WebViewDownload {
    const name = Object.isNull(path) ? download.name : basename(path);
    return new WebViewDownload(download.id, download.view, download.address, name, path, download.type, download.received, download.total, download.canResume,
      state, reason, failure);
  }
}
