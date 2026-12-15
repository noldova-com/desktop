/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewDownloadAction, WebViewDownloads, WebViewDownloadState, WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";

import type { IWebViewDownloadFiles } from "../interfaces/i-web-view-download-files.js";
import type { IWebViewDownloadItem } from "../interfaces/i-web-view-download-item.js";
import { WebViewDownloadEntry } from "../models/web-view-download-entry.js";
import { WebViewDownloadName } from "../models/web-view-download-name.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";
import type { ShellOpener } from "./shell-opener.js";
import type { WebViewDownloadMark } from "./web-view-download-mark.js";
import { WebViewDownloadStore } from "./web-view-download-store.js";

export class WebViewDownloadRegistry {
  private readonly opener: ShellOpener;
  private readonly mark: WebViewDownloadMark;
  private readonly files: IWebViewDownloadFiles;
  private readonly findWindow: (windowId: number) => OpenWindow | null;
  private readonly readDownloadsFolder: () => string;
  private readonly now: () => number;
  private readonly waitAsync: (milliseconds: number) => Promise<void>;
  private readonly send: (windowId: number, event: WebViewEvent) => void;
  private readonly log: (text: string) => void;
  private readonly entries: Map<string, WebViewDownloadEntry> = new Map();
  private readonly stores: Set<WebViewDownloadStore> = new Set();
  private lastId: number = 0;

  public constructor(opener: ShellOpener, mark: WebViewDownloadMark, files: IWebViewDownloadFiles,
    findWindow: (windowId: number) => OpenWindow | null, readDownloadsFolder: () => string, now: () => number,
    waitAsync: (milliseconds: number) => Promise<void>,
    send: (windowId: number, event: WebViewEvent) => void, log: (text: string) => void) {
    this.opener = opener;
    this.mark = mark;
    this.files = files;
    this.findWindow = findWindow;
    this.readDownloadsFolder = readDownloadsFolder;
    this.now = now;
    this.waitAsync = waitAsync;
    this.send = send;
    this.log = log;
  }

  public start(windowId: number, module: string, view: string, item: IWebViewDownloadItem, downloads: WebViewDownloads): boolean {
    const name = WebViewDownloadName.of(item.getFilename());
    const folder = this.findFolder();
    if (downloads === WebViewDownloads.Refuse)
      return false;
    if (downloads === WebViewDownloads.Ask && this.isAsking(view))
      return false;
    const store = downloads === WebViewDownloads.ToDownloads && !Object.isNull(folder) ? this.createStore(folder, name) : null;
    if (downloads === WebViewDownloads.ToDownloads && Object.isNull(store))
      return false;
    if (!Object.isNull(store))
      item.setSavePath(store.path);
    else
      item.setSaveDialogOptions({ defaultPath: Object.isNull(folder) ? name.text : join(folder, name.text) });
    this.lastId += 1;
    const entry = new WebViewDownloadEntry(String(this.lastId), windowId, module, view, item, store);
    this.entries.set(entry.id, entry);
    item.on(Resources.downloadUpdatedEvent, () => this.report(entry));
    item.once(Resources.downloadDoneEvent, () => void this.endAsync(entry));
    this.report(entry);
    return true;
  }

  public list(windowId: number, module: unknown): readonly JsonObject[] {
    return [...this.entries.values()].filter(t => t.windowId === windowId && t.module === module).map(t => t.download.toJson());
  }

  public async actAsync(windowId: number, module: unknown, id: unknown, action: unknown): Promise<boolean> {
    const entry = [...this.entries.values()].find(t => t.windowId === windowId && t.module === module && t.id === id);
    if (Object.isUndefined(entry) || (entry.isEnded && entry.download.isActive))
      return false;
    const { state, path, canResume, isActive } = entry.download;
    if (action === WebViewDownloadAction.Pause && state === WebViewDownloadState.Progressing)
      entry.item.pause();
    else if (action === WebViewDownloadAction.Resume && state === WebViewDownloadState.Paused && canResume)
      entry.item.resume();
    else if (action === WebViewDownloadAction.Cancel && isActive)
      entry.item.cancel();
    else if (action === WebViewDownloadAction.Open && state === WebViewDownloadState.Completed)
      return Object.isNull(await this.opener.openFileAsync(this.findWindow(windowId), path));
    else if (action === WebViewDownloadAction.ShowInFolder && state === WebViewDownloadState.Completed)
      return Object.isNull(await this.opener.showInFolderAsync(this.findWindow(windowId), path));
    else
      return false;
    this.report(entry);
    return true;
  }

  public closeWindow(windowId: number): void {
    for (const entry of [...this.entries.values()].filter(t => t.windowId === windowId)) {
      this.entries.delete(entry.id);
      entry.store?.abandon();
      WebViewDownloadRegistry.cancel(entry);
    }
  }

  public cancelAll(): void {
    for (const entry of this.entries.values())
      WebViewDownloadRegistry.cancel(entry);
  }

  public release(): void {
    this.cancelAll();
    for (const store of this.stores)
      try {
        store.abandon();
        store.remove();
      }
      catch (error) {
        this.log(Resources.formatWebViewDownloadFolderLeft(String(error)));
      }
    this.stores.clear();
  }

  private async endAsync(entry: WebViewDownloadEntry): Promise<void> {
    const finished = entry.finish();
    if (finished.isActive)
      entry.settle(finished, await this.saveAsync(entry.store, finished.path));
    this.report(entry);
    const store = entry.store;
    if (!Object.isNull(store))
      await this.removeAsync(store);
  }

  private async saveAsync(store: WebViewDownloadStore | null, asked: string | null): Promise<string | null> {
    if (Object.isNull(store)) {
      if (!Object.isNull(asked))
        await this.markAsync(asked);
      return asked;
    }
    try {
      return await store.publishAsync(path => this.markAsync(path));
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadNotSaved(String(error)));
      if (!Object.isNull(store.keptPath))
        this.log(Resources.formatWebViewDownloadKept(store.keptPath));
      return null;
    }
  }

  private async markAsync(path: string): Promise<void> {
    if (this.mark.isNeeded)
      await this.mark.writeAsync(path);
  }

  private async removeAsync(store: WebViewDownloadStore): Promise<void> {
    try {
      await store.removeAsync();
      this.stores.delete(store);
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadFolderLeft(String(error)));
    }
  }

  private createStore(folder: string, name: WebViewDownloadName): WebViewDownloadStore | null {
    try {
      const store = WebViewDownloadStore.create(folder, name, this.files, this.waitAsync);
      this.stores.add(store);
      return store;
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadNotSaved(String(error)));
      return null;
    }
  }

  private isAsking(view: string): boolean {
    return [...this.entries.values()].map(t => t.download).some(t => t.view === view && t.isActive && Object.isNull(t.path));
  }

  private report(entry: WebViewDownloadEntry): void {
    const download = entry.download;
    const now = this.now();
    const wait = entry.sentAt + Resources.webViewDownloadProgressInterval - now;
    if (download.state === entry.sentState && download.state !== WebViewDownloadState.Progressing)
      return;
    if (download.state === entry.sentState && wait > 0)
      return this.reportLater(entry, wait);
    entry.sentState = download.state;
    entry.sentAt = now;
    this.send(entry.windowId, new WebViewEvent(entry.module, entry.view, WebViewEventKind.Download, { [Resources.downloadField]: download.toJson() }));
  }

  private reportLater(entry: WebViewDownloadEntry, wait: number): void {
    if (entry.isReportWaiting)
      return;
    entry.isReportWaiting = true;
    void this.waitAsync(wait).then(() => {
      entry.isReportWaiting = false;
      if (this.entries.has(entry.id) && entry.download.state === WebViewDownloadState.Progressing)
        this.report(entry);
    });
  }

  private findFolder(): string | null {
    try {
      return this.readDownloadsFolder();
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadsFolderUnread(String(error)));
      return null;
    }
  }

  private static cancel(entry: WebViewDownloadEntry): void {
    if (!entry.isEnded)
      entry.item.cancel();
  }
}
