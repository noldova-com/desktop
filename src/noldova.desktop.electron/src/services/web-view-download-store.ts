/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import "@noldova/context.core";

import type { IWebViewDownloadFiles } from "../interfaces/i-web-view-download-files.js";
import { WebViewDownloadFolder } from "../models/web-view-download-folder.js";
import type { WebViewDownloadName } from "../models/web-view-download-name.js";
import { Resources } from "../resources.js";

export class WebViewDownloadStore {
  private readonly folder: string;
  private readonly own: WebViewDownloadFolder;
  private readonly files: IWebViewDownloadFiles;
  private readonly waitAsync: (milliseconds: number) => Promise<void>;
  private isAbandoned: boolean = false;
  private reserved: string | null = null;
  private kept: string | null = null;

  public readonly name: WebViewDownloadName;

  private constructor(folder: string, own: WebViewDownloadFolder, name: WebViewDownloadName, files: IWebViewDownloadFiles,
    waitAsync: (milliseconds: number) => Promise<void>) {
    this.folder = folder;
    this.own = own;
    this.name = name;
    this.files = files;
    this.waitAsync = waitAsync;
  }

  public static create(folder: string, name: WebViewDownloadName, files: IWebViewDownloadFiles,
    waitAsync: (milliseconds: number) => Promise<void>): WebViewDownloadStore {
    mkdirSync(folder, { recursive: true });
    return new WebViewDownloadStore(folder, WebViewDownloadFolder.create(folder), name, files, waitAsync);
  }

  public get path(): string {
    return join(this.own.path, this.name.text);
  }

  public get keptPath(): string | null {
    return this.kept;
  }

  public abandon(): void {
    this.isAbandoned = true;
  }

  public async publishAsync(markAsync: (path: string) => Promise<void>): Promise<string | null> {
    this.own.throwIfReplaced();
    await markAsync(this.path);
    try {
      return await this.placeAsync();
    }
    catch (error) {
      if (!this.isAbandoned && this.own.holds(this.name.text))
        this.kept = this.path;
      throw error;
    }
  }

  public async removeAsync(): Promise<void> {
    const reserved = this.reserved;
    try {
      if (!Object.isNull(reserved))
        await this.retryAsync(() => this.files.rm(reserved, Resources.webViewDownloadFileRemoval), () => !WebViewDownloadStore.isReservation(reserved));
      this.reserved = null;
    }
    finally {
      if (Object.isNull(this.kept))
        await this.clearAsync();
    }
  }

  public remove(): void {
    const reserved = this.reserved;
    try {
      if (!Object.isNull(reserved))
        this.retry(() => this.files.rmSync(reserved, Resources.webViewDownloadFileRemoval), () => !WebViewDownloadStore.isReservation(reserved));
      this.reserved = null;
    }
    finally {
      if (Object.isNull(this.kept))
        this.clear();
    }
  }

  private async clearAsync(): Promise<void> {
    await this.retryAsync(() => this.files.rm(this.path, Resources.webViewDownloadFileRemoval), () => !this.own.holds(this.name.text));
    try {
      await this.retryAsync(() => this.files.rmdir(this.own.path), () => !this.own.isEmpty);
    }
    catch (error) {
      WebViewDownloadStore.throwUnlessFilled(error);
    }
  }

  private clear(): void {
    this.retry(() => this.files.rmSync(this.path, Resources.webViewDownloadFileRemoval), () => !this.own.holds(this.name.text));
    try {
      this.retry(() => this.files.rmdirSync(this.own.path), () => !this.own.isEmpty);
    }
    catch (error) {
      WebViewDownloadStore.throwUnlessFilled(error);
    }
  }

  private async placeAsync(): Promise<string | null> {
    let path = join(this.folder, this.name.text);
    for (let copy = 1; !this.isAbandoned; copy += 1) {
      if (await this.tryPlaceAsync(path))
        return path;
      path = join(this.folder, this.name.copy(copy));
    }
    return null;
  }

  private async tryPlaceAsync(path: string): Promise<boolean> {
    this.own.throwIfReplaced();
    try {
      await this.files.link(this.path, path);
      return true;
    }
    catch (error) {
      return !WebViewDownloadStore.hasCode(error, Resources.existingErrorCode) && !this.isAbandoned && await this.tryMoveAsync(path);
    }
  }

  private async tryMoveAsync(path: string): Promise<boolean> {
    await this.retryAsync(() => this.syncAsync(), () => this.isAbandoned);
    if (this.isAbandoned || !WebViewDownloadStore.tryReserve(path))
      return false;
    this.reserved = path;
    return await this.retryAsync(() => this.tryReplace(path), () => this.isAbandoned) === true;
  }

  private async syncAsync(): Promise<void> {
    const file = await this.files.open(this.path, Resources.readWriteFlag);
    try {
      await file.sync();
    }
    finally {
      await file.close();
    }
  }

  private tryReplace(path: string): boolean {
    this.own.throwIfReplaced();
    const isOwn = WebViewDownloadStore.isReservation(path);
    if (isOwn)
      this.files.renameSync(this.path, path);
    this.reserved = null;
    return isOwn;
  }

  private async retryAsync<T>(action: () => T | Promise<T>, isOver: () => boolean): Promise<T | null> {
    for (let attempt = 1; !isOver(); attempt += 1) {
      try {
        return await action();
      }
      catch (error) {
        WebViewDownloadStore.throwUnlessBusy(error, attempt);
      }
      await this.waitAsync(Resources.webViewDownloadMoveDelay);
    }
    return null;
  }

  private retry(action: () => void, isOver: () => boolean): void {
    for (let attempt = 1; !isOver(); attempt += 1) {
      try {
        action();
        return;
      }
      catch (error) {
        WebViewDownloadStore.throwUnlessBusy(error, attempt);
      }
      this.files.waitSync(Resources.webViewDownloadMoveDelay);
    }
  }

  private static throwUnlessBusy(error: unknown, attempt: number): void {
    if (attempt >= Resources.webViewDownloadMoveAttempts || !WebViewDownloadStore.hasCode(error, ...Resources.busyFileErrorCodes))
      throw error;
  }

  private static throwUnlessFilled(error: unknown): void {
    if (!WebViewDownloadStore.hasCode(error, ...Resources.filledFolderErrorCodes))
      throw error;
  }

  private static tryReserve(path: string): boolean {
    try {
      writeFileSync(path, String.empty, { flag: Resources.createOnlyFlag });
      return true;
    }
    catch (error) {
      if (WebViewDownloadStore.hasCode(error, Resources.existingErrorCode))
        return false;
      throw error;
    }
  }

  private static isReservation(path: string): boolean {
    const found = lstatSync(path, { throwIfNoEntry: false });
    return found?.isFile() === true && found.size === 0;
  }

  private static hasCode(error: unknown, ...codes: string[]): boolean {
    return error instanceof Error && "code" in error && codes.some(t => t === error.code);
  }
}
