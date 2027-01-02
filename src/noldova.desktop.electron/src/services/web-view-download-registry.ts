/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { dirname, join } from "node:path";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { type WebViewDownload, WebViewDownloadAction, WebViewDownloadFailure, WebViewDownloads, WebViewDownloadState, WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";

import { WebViewDownloadVerdict } from "../enums/web-view-download-verdict.js";
import type { IWebViewDownloadFiles } from "../interfaces/i-web-view-download-files.js";
import type { IWebViewDownloadItem } from "../interfaces/i-web-view-download-item.js";
import type { IWebViewEngineFolder } from "../interfaces/i-web-view-engine-folder.js";
import { WebViewDownloadEntry } from "../models/web-view-download-entry.js";
import { WebViewDownloadName } from "../models/web-view-download-name.js";
import { WebViewDownloadPlace } from "../models/web-view-download-place.js";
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
  private readonly engineFolder: IWebViewEngineFolder;
  private readonly now: () => number;
  private readonly waitAsync: (milliseconds: number) => Promise<void>;
  private readonly askPathAsync: (windowId: number, defaultPath: string) => Promise<string | null>;
  private readonly send: (windowId: number, event: WebViewEvent) => void;
  private readonly tellRuntime: (event: WebViewEvent) => void;
  private readonly log: (text: string) => void;
  private readonly entries: Map<string, WebViewDownloadEntry> = new Map();
  private readonly stores: Set<WebViewDownloadStore> = new Set();
  private readonly dropped: Set<WebViewDownloadEntry> = new Set();
  private readonly running: Map<string, WebViewEvent> = new Map();
  private readonly others: Set<IWebViewDownloadItem> = new Set();
  private isClearing: boolean = false;
  private lastId: number = 0;

  public constructor(opener: ShellOpener, mark: WebViewDownloadMark, files: IWebViewDownloadFiles,
    findWindow: (windowId: number) => OpenWindow | null, engineFolder: IWebViewEngineFolder, now: () => number,
    waitAsync: (milliseconds: number) => Promise<void>, askPathAsync: (windowId: number, defaultPath: string) => Promise<string | null>,
    send: (windowId: number, event: WebViewEvent) => void, tellRuntime: (event: WebViewEvent) => void, log: (text: string) => void) {
    this.opener = opener;
    this.mark = mark;
    this.files = files;
    this.findWindow = findWindow;
    this.engineFolder = engineFolder;
    this.now = now;
    this.waitAsync = waitAsync;
    this.askPathAsync = askPathAsync;
    this.send = send;
    this.tellRuntime = tellRuntime;
    this.log = log;
  }

  private get isChoosing(): boolean {
    return [...this.entries.values()].some(t => t.isChoosing) || [...this.others].some(t => t.getSavePath().length === 0);
  }

  public start(windowId: number, module: string, view: string, item: IWebViewDownloadItem, downloads: WebViewDownloads,
    verdict: WebViewDownloadVerdict = WebViewDownloadVerdict.Start): boolean {
    const isWaiting = verdict === WebViewDownloadVerdict.Wait;
    const isPicture = verdict === WebViewDownloadVerdict.Picture;
    const name = isPicture ? WebViewDownloadName.ofPicture(item.getFilename(), item.getMimeType()) : WebViewDownloadName.of(item.getFilename());
    if (Object.isNull(name)) {
      this.refusePicture(windowId, module, view, item);
      return false;
    }
    const folder = this.findFolder();
    const asks = isPicture || downloads === WebViewDownloads.Ask;
    if (isWaiting ? this.hasWaiting(view) : asks && this.isAsking(view))
      return false;
    const isStored = isWaiting || !asks;
    const store = isStored && !Object.isNull(folder) ? this.createStore(folder, name, isWaiting) : null;
    if (isStored && Object.isNull(store))
      return false;
    if (!Object.isNull(store))
      item.setSavePath(store.path);
    else
      item.setSaveDialogOptions({ defaultPath: Object.isNull(folder) ? name.text : join(folder, name.text) });
    const entry = this.add(new WebViewDownloadEntry(this.createId(), windowId, module, view, item, name, store, asks, isWaiting, isPicture));
    item.on(Resources.downloadUpdatedEvent, () => void this.followAsync(entry));
    item.once(Resources.downloadDoneEvent, () => void this.endAsync(entry));
    if (isWaiting)
      item.pause();
    this.report(entry);
    return true;
  }

  public watch(item: IWebViewDownloadItem): void {
    this.others.add(item);
    item.once(Resources.downloadDoneEvent, () => {
      this.others.delete(item);
      void this.clearRefusedAsync();
    });
  }

  public keepApartAsync(): Promise<void> {
    return this.engineFolder.keepApartAsync();
  }

  public async clearRefusedAsync(): Promise<void> {
    if (this.isClearing)
      return;
    this.isClearing = true;
    const seen = new Set<string>();
    for (let left = this.engineFolder.list(); left.length > 0; left = this.engineFolder.list().filter(t => !seen.has(t))) {
      for (const name of left)
        seen.add(name);
      await this.waitAsync(Resources.webViewEngineFileDelay);
      if (this.isChoosing)
        break;
      this.engineFolder.remove(left);
    }
    this.isClearing = false;
  }

  public list(windowId: number, module: unknown): readonly JsonObject[] {
    return [...this.entries.values()].filter(t => t.windowId === windowId && t.module === module).map(t => t.download.toJson());
  }

  public listRunning(module: string): readonly WebViewEvent[] {
    return [...this.running.values()].filter(t => t.module === module);
  }

  public async actAsync(windowId: number, module: unknown, id: unknown, action: unknown): Promise<boolean> {
    const entry = [...this.entries.values()].find(t => t.windowId === windowId && t.module === module && t.id === id);
    if (Object.isUndefined(entry))
      return false;
    const { state, path, canResume, isActive } = entry.download;
    const isWaiting = state === WebViewDownloadState.Waiting;
    if (entry.isEnded && isActive && !isWaiting)
      return false;
    if (action === WebViewDownloadAction.Allow && isWaiting)
      this.allow(entry);
    else if (action === WebViewDownloadAction.Remove && !isActive)
      this.entries.delete(entry.id);
    else if (action === WebViewDownloadAction.Pause && state === WebViewDownloadState.Progressing)
      entry.pause();
    else if (action === WebViewDownloadAction.Resume && state === WebViewDownloadState.Paused && canResume)
      entry.item.resume();
    else if (action === WebViewDownloadAction.Cancel && isActive)
      this.cancel(entry);
    else if (action === WebViewDownloadAction.Open && state === WebViewDownloadState.Completed)
      return Object.isNull(await this.opener.openFileAsync(this.findWindow(windowId), path));
    else if (action === WebViewDownloadAction.ShowInFolder && WebViewDownloadRegistry.isShown(entry.download))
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
      this.cancel(entry);
      this.count(entry);
    }
  }

  public hasActive(windowId: number): boolean {
    return [...this.entries.values()].some(t => t.windowId === windowId && t.download.isActive);
  }

  public isWaiting(view: string): boolean {
    return this.waitingOf(view).length > 0;
  }

  public cancelWaiting(view: string): void {
    for (const entry of this.waitingOf(view)) {
      this.cancel(entry);
      this.report(entry);
    }
  }

  public cancelAll(): void {
    for (const entry of this.dropped)
      entry.item.cancel();
    for (const entry of [...this.entries.values()])
      entry.cancel();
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

  private refusePicture(windowId: number, module: string, view: string, item: IWebViewDownloadItem): void {
    const entry = this.add(new WebViewDownloadEntry(this.createId(), windowId, module, view, item, WebViewDownloadName.of(item.getFilename()), null, true, false, true));
    entry.refuse(Resources.webViewDownloadNotPicture);
    this.report(entry);
  }

  private createId(): string {
    this.lastId += 1;
    return String(this.lastId);
  }

  private add(entry: WebViewDownloadEntry): WebViewDownloadEntry {
    this.entries.set(entry.id, entry);
    return entry;
  }

  private waitingOf(view: string): readonly WebViewDownloadEntry[] {
    return [...this.entries.values()].filter(t => t.view === view && t.download.state === WebViewDownloadState.Waiting);
  }

  private cancel(entry: WebViewDownloadEntry): void {
    if (!entry.isStill || !this.hasRunning(entry)) {
      entry.cancel();
      return;
    }
    entry.drop();
    this.dropped.add(entry);
  }

  private cancelDropped(): void {
    if (!this.hasRunning(null))
      for (const entry of this.dropped)
        entry.item.cancel();
  }

  private hasRunning(besides: WebViewDownloadEntry | null): boolean {
    return [...this.entries.values()].some(t => t !== besides && t.isRunning);
  }

  private async followAsync(entry: WebViewDownloadEntry): Promise<void> {
    const download = entry.download;
    if (Object.isNull(entry.store) && entry.isChoosing && download.received > Resources.webViewChoiceByteLimit && this.engineFolder.isOnOtherDrive)
      void entry.holdAsync(() => this.waitAsync(Resources.webViewChoiceCheckInterval));
    const isStopped = !Object.isNull(download.failure);
    entry.isDiskFull &&= isStopped;
    this.report(entry);
    if (!entry.isRunning)
      this.cancelDropped();
    if (!isStopped)
      return;
    entry.interruptions += 1;
    const interruption = entry.interruptions;
    const isDiskFull = await this.isDiskFullAsync(entry, download);
    if (entry.interruptions !== interruption || entry.isEnded || Object.isNull(entry.download.failure))
      return;
    entry.isDiskFull = isDiskFull;
    this.report(entry);
  }

  private async endAsync(entry: WebViewDownloadEntry): Promise<void> {
    const finished = entry.finish();
    this.dropped.delete(entry);
    this.cancelDropped();
    if (finished.isActive)
      await this.settleAsync(entry, finished);
    else if (finished.state === WebViewDownloadState.Failed) {
      const isDiskFull = await this.isDiskFullAsync(entry, finished);
      if (entry.download.isActive)
        entry.settleFailed(finished, isDiskFull);
    }
    if (this.entries.has(entry.id))
      this.report(entry);
    const store = entry.store;
    if (!Object.isNull(store))
      await this.removeAsync(store);
    else
      await this.clearRefusedAsync();
  }

  private async settleAsync(entry: WebViewDownloadEntry, finished: WebViewDownload): Promise<void> {
    const place = await entry.placed;
    const store = entry.store;
    if (Object.isNull(place))
      return entry.settleCancelled(finished);
    if (Object.isNull(store)) {
      if (!Object.isNull(finished.path))
        await this.markAsync(finished.path, null);
      return entry.settle(finished, finished.path, false);
    }
    try {
      entry.settle(finished, await store.publishAsync((path, source) => this.markAsync(path, source), place.chosen), false);
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadNotSaved(String(error)));
      if (!Object.isNull(store.keptPath))
        this.log(Resources.formatWebViewDownloadKept(store.keptPath));
      entry.settle(finished, null, error instanceof Error && "code" in error && error.code === Resources.fullDiskErrorCode);
    }
  }

  private allow(entry: WebViewDownloadEntry): void {
    entry.allow();
    if (!entry.isEnded)
      entry.item.resume();
    if (entry.asks)
      void this.askAsync(entry);
    else
      entry.put(new WebViewDownloadPlace(null));
    this.count(entry);
  }

  private async askAsync(entry: WebViewDownloadEntry): Promise<void> {
    const folder = this.findFolder();
    const name = entry.download.name;
    entry.isAsking = true;
    const chosen = await this.askPathAsync(entry.windowId, Object.isNull(folder) ? name : join(folder, name)).catch((error: unknown) => {
      this.log(Resources.formatWebViewDownloadNotAsked(String(error)));
      return null;
    });
    entry.isAsking = false;
    if (Object.isNull(chosen))
      entry.cancel();
    else
      entry.put(new WebViewDownloadPlace(chosen));
  }

  private async isDiskFullAsync(entry: WebViewDownloadEntry, failed: WebViewDownload): Promise<boolean> {
    const path = entry.store?.path ?? failed.path;
    if (await this.isEngineDiskFullAsync(path))
      return true;
    if (Object.isNull(path))
      return false;
    try {
      const { bavail, bsize } = await this.files.statfs(dirname(path));
      const written = await this.files.stat(path).then(t => t.size, () => 0);
      const received = Math.max(failed.received, written);
      const room = bavail * bsize - (received - written);
      return room < Math.max(failed.total - received, Resources.webViewDownloadRoomFloor);
    }
    catch {
      return false;
    }
  }

  private async isEngineDiskFullAsync(path: string | null): Promise<boolean> {
    const folder = this.engineFolder.path;
    if (Object.isNull(folder) || (!Object.isNull(path) && await this.files.stat(path).then(() => true, () => false)))
      return false;
    return await this.files.statfs(folder).then(t => t.bavail * t.bsize < Resources.webViewDownloadRoomFloor, () => false);
  }

  private async markAsync(path: string, source: string | null): Promise<void> {
    if (this.mark.isNeeded)
      await this.mark.writeAsync(path);
    else if (!Object.isNull(source))
      await this.mark.carryAsync(source, path);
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

  private createStore(folder: string, name: WebViewDownloadName, isHeld: boolean): WebViewDownloadStore | null {
    try {
      const store = WebViewDownloadStore.create(folder, name, this.files, this.waitAsync, isHeld);
      this.stores.add(store);
      return store;
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadNotSaved(String(error)));
      return null;
    }
  }

  private isAsking(view: string): boolean {
    return [...this.entries.values()].some(t => t.view === view && t.isChoosing);
  }

  private hasWaiting(view: string): boolean {
    return [...this.entries.values()].some(t => t.view === view && t.download.state === WebViewDownloadState.Waiting);
  }

  private count(entry: WebViewDownloadEntry): void {
    const { module, view } = entry;
    const running = [...this.entries.values()].map(t => t.download).filter(t => t.view === view && t.isActive && t.state !== WebViewDownloadState.Waiting).length;
    const known = this.running.get(view)?.details[Resources.runningField] ?? 0;
    if (running === known)
      return;
    const event = new WebViewEvent(module, view, WebViewEventKind.DownloadsRunning, { [Resources.runningField]: running });
    if (running === 0)
      this.running.delete(view);
    else
      this.running.set(view, event);
    this.tellRuntime(event);
  }

  private report(entry: WebViewDownloadEntry): void {
    this.count(entry);
    const download = entry.download;
    const now = this.now();
    const wait = entry.sentAt + Resources.webViewDownloadProgressInterval - now;
    const isSame = download.state === entry.sentState && download.failure === entry.sentFailure;
    if (isSame && download.state !== WebViewDownloadState.Progressing)
      return;
    if (isSame && wait > 0)
      return this.reportLater(entry, wait);
    entry.sentState = download.state;
    entry.sentFailure = download.failure;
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
      return this.engineFolder.readPersonFolder();
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadsFolderUnread(String(error)));
      return null;
    }
  }

  private static isShown(download: WebViewDownload): boolean {
    return download.state === WebViewDownloadState.Completed || download.failure === WebViewDownloadFailure.Kept;
  }
}
