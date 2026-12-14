/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewDownloadAction, WebViewDownloads, WebViewDownloadState, WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";

import type { IWebViewDownloadItem } from "../interfaces/i-web-view-download-item.js";
import { WebViewDownloadEntry } from "../models/web-view-download-entry.js";
import { WebViewDownloadName } from "../models/web-view-download-name.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";
import type { ShellOpener } from "./shell-opener.js";
import type { WebViewDownloadMark } from "./web-view-download-mark.js";

export class WebViewDownloadRegistry {
  private readonly opener: ShellOpener;
  private readonly mark: WebViewDownloadMark;
  private readonly findWindow: (windowId: number) => OpenWindow | null;
  private readonly readDownloadsFolder: () => string;
  private readonly now: () => number;
  private readonly waitAsync: (milliseconds: number) => Promise<void>;
  private readonly send: (windowId: number, event: WebViewEvent) => void;
  private readonly log: (text: string) => void;
  private readonly entries: Map<string, WebViewDownloadEntry> = new Map();
  private lastId: number = 0;

  public constructor(opener: ShellOpener, mark: WebViewDownloadMark, findWindow: (windowId: number) => OpenWindow | null, readDownloadsFolder: () => string,
    now: () => number, waitAsync: (milliseconds: number) => Promise<void>,
    send: (windowId: number, event: WebViewEvent) => void, log: (text: string) => void) {
    this.opener = opener;
    this.mark = mark;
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
    if (downloads === WebViewDownloads.Refuse || (downloads === WebViewDownloads.ToDownloads && Object.isNull(folder)))
      return false;
    if (downloads === WebViewDownloads.Ask && this.isAsking(view))
      return false;
    if (downloads === WebViewDownloads.ToDownloads && !Object.isNull(folder))
      item.setSavePath(this.findFreePath(folder, name));
    else
      item.setSaveDialogOptions({ defaultPath: Object.isNull(folder) ? name.text : join(folder, name.text) });
    this.lastId += 1;
    const entry = new WebViewDownloadEntry(String(this.lastId), windowId, module, view, item);
    this.entries.set(entry.id, entry);
    item.on(Resources.downloadUpdatedEvent, () => this.report(entry));
    item.once(Resources.downloadDoneEvent, () => {
      entry.finish();
      this.end(entry);
    });
    this.report(entry);
    return true;
  }

  public list(windowId: number, module: unknown): readonly JsonObject[] {
    return [...this.entries.values()].filter(t => t.windowId === windowId && t.module === module).map(t => t.download.toJson());
  }

  public async actAsync(windowId: number, module: unknown, id: unknown, action: unknown): Promise<boolean> {
    const entry = [...this.entries.values()].find(t => t.windowId === windowId && t.module === module && t.id === id);
    if (Object.isUndefined(entry))
      return false;
    const { state, path, canResume, isActive } = entry.download;
    if (action === WebViewDownloadAction.Pause && state === WebViewDownloadState.Progressing)
      entry.item.pause();
    else if (action === WebViewDownloadAction.Resume && state === WebViewDownloadState.Paused && canResume)
      entry.item.resume();
    else if (action === WebViewDownloadAction.Cancel && isActive)
      entry.item.cancel();
    else if (action === WebViewDownloadAction.Open && state === WebViewDownloadState.Completed) {
      await entry.marking;
      return Object.isNull(await this.opener.openFileAsync(this.findWindow(windowId), path));
    }
    else if (action === WebViewDownloadAction.ShowInFolder && state === WebViewDownloadState.Completed) {
      await entry.marking;
      return Object.isNull(await this.opener.showInFolderAsync(this.findWindow(windowId), path));
    }
    else
      return false;
    this.report(entry);
    return true;
  }

  public closeWindow(windowId: number): void {
    for (const entry of [...this.entries.values()].filter(t => t.windowId === windowId)) {
      this.entries.delete(entry.id);
      WebViewDownloadRegistry.cancel(entry);
    }
  }

  public cancelAll(): void {
    for (const entry of this.entries.values())
      WebViewDownloadRegistry.cancel(entry);
  }

  private end(entry: WebViewDownloadEntry): void {
    const { state, path } = entry.download;
    if (state !== WebViewDownloadState.Completed || Object.isNull(path) || !this.mark.isNeeded)
      return this.report(entry);
    entry.marking = this.mark.writeAsync(path);
    void entry.marking.then(() => this.report(entry));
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

  private findFreePath(folder: string, name: WebViewDownloadName): string {
    const taken = [...this.entries.values()].filter(t => t.download.isActive).map(t => t.download.path?.toLowerCase());
    let path = join(folder, name.text);
    for (let copy = 1; existsSync(path) || taken.includes(path.toLowerCase()); copy += 1)
      path = join(folder, name.copy(copy));
    return path;
  }

  private static cancel(entry: WebViewDownloadEntry): void {
    if (entry.download.isActive)
      entry.item.cancel();
  }
}
