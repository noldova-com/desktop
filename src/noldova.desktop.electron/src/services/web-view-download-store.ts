/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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
  private isPublished: boolean = false;
  private reserved: string | null = null;
  private kept: string | null = null;
  private beside: WebViewDownloadFolder | null = null;
  private isHeld: boolean;

  public readonly name: WebViewDownloadName;

  private constructor(folder: string, own: WebViewDownloadFolder, name: WebViewDownloadName, files: IWebViewDownloadFiles,
    waitAsync: (milliseconds: number) => Promise<void>, isHeld: boolean) {
    this.folder = folder;
    this.own = own;
    this.name = name;
    this.files = files;
    this.waitAsync = waitAsync;
    this.isHeld = isHeld;
  }

  public static create(folder: string, name: WebViewDownloadName, files: IWebViewDownloadFiles,
    waitAsync: (milliseconds: number) => Promise<void>, isHeld: boolean = false): WebViewDownloadStore {
    mkdirSync(folder, { recursive: true });
    return new WebViewDownloadStore(folder, WebViewDownloadFolder.create(folder), name, files, waitAsync, isHeld);
  }

  public get path(): string {
    return join(this.own.path, this.fileName);
  }

  public get keptPath(): string | null {
    return this.kept;
  }

  private get fileName(): string {
    return this.isHeld ? Resources.webViewDownloadHeldName : this.name.text;
  }

  public abandon(): void {
    this.isAbandoned = true;
  }

  public async publishAsync(markAsync: (path: string, source: string | null) => Promise<void>, chosen: string | null = null): Promise<string | null> {
    this.isPublished = true;
    this.own.throwIfReplaced();
    await markAsync(this.path, null);
    try {
      if (this.isHeld)
        await this.nameAsync();
      return Object.isNull(chosen) ? await this.placeAsync() : await this.replaceAsync(chosen, markAsync);
    }
    catch (error) {
      if (!this.isAbandoned && this.own.holds(this.fileName))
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
      try {
        await this.clearBesideAsync();
      }
      finally {
        if (Object.isNull(this.kept))
          await this.clearAsync();
      }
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
      try {
        this.clearBeside();
      }
      finally {
        if (Object.isNull(this.kept))
          this.clear(this.own, this.fileName);
      }
    }
  }

  private async clearAsync(): Promise<void> {
    await this.waitForFileAsync();
    await this.clearFolderAsync(this.own, this.fileName);
  }

  private async clearBesideAsync(): Promise<void> {
    if (!Object.isNull(this.beside))
      await this.clearFolderAsync(this.beside, this.name.text);
    this.beside = null;
  }

  private async clearFolderAsync(folder: WebViewDownloadFolder, name: string): Promise<void> {
    const path = join(folder.path, name);
    await this.retryAsync(() => this.files.rm(path, Resources.webViewDownloadFileRemoval), () => !folder.holds(name));
    try {
      await this.retryAsync(async () => {
        await this.files.rm(path, Resources.webViewDownloadFileRemoval);
        await this.files.rmdir(folder.path);
      }, () => !folder.holdsOnly(name));
    }
    catch (error) {
      if (folder.isOwn)
        throw error;
    }
  }

  private async waitForFileAsync(): Promise<void> {
    for (let attempt = 1; !this.isPublished && attempt < Resources.webViewDownloadMoveAttempts && this.own.isEmpty; attempt += 1)
      await this.waitAsync(Resources.webViewDownloadMoveDelay);
  }

  private clearBeside(): void {
    if (!Object.isNull(this.beside))
      this.clear(this.beside, this.name.text);
    this.beside = null;
  }

  private clear(folder: WebViewDownloadFolder, name: string): void {
    const path = join(folder.path, name);
    this.retry(() => this.files.rmSync(path, Resources.webViewDownloadFileRemoval), () => !folder.holds(name));
    this.retry(() => {
      this.files.rmSync(path, Resources.webViewDownloadFileRemoval);
      this.files.rmdirSync(folder.path);
    }, () => !folder.holdsOnly(name));
  }

  private async nameAsync(): Promise<void> {
    await this.retryAsync(() => {
      this.own.throwIfReplaced();
      this.files.renameSync(this.path, join(this.own.path, this.name.text));
    }, () => false);
    this.isHeld = false;
  }

  private async replaceAsync(chosen: string, markAsync: (path: string, source: string | null) => Promise<void>): Promise<string | null> {
    try {
      return await this.moveAsync(this.own, chosen);
    }
    catch (error) {
      if (!WebViewDownloadStore.hasCode(error, Resources.otherDriveErrorCode))
        throw error;
    }
    const beside = WebViewDownloadFolder.create(dirname(chosen));
    this.beside = beside;
    const copy = join(beside.path, this.name.text);
    await this.copyAsync(copy);
    if (this.isAbandoned)
      return null;
    await markAsync(copy, this.path);
    return await this.moveAsync(beside, chosen);
  }

  private async copyAsync(path: string): Promise<void> {
    const from = await this.files.open(this.path, Resources.readOnlyFlag);
    try {
      const to = await this.files.open(path, Resources.createOnlyFlag);
      try {
        const chunk = Buffer.alloc(Resources.webViewDownloadCopyChunk);
        let count = 0;
        do {
          count = (await from.read(chunk)).bytesRead;
          await to.writeFile(chunk.subarray(0, count));
        } while (count > 0 && !this.isAbandoned);
        await to.sync();
      }
      finally {
        await to.close();
      }
    }
    finally {
      await from.close();
    }
  }

  private async moveAsync(folder: WebViewDownloadFolder, chosen: string): Promise<string | null> {
    const moved = await this.retryAsync(() => {
      folder.throwIfReplaced();
      this.files.renameSync(join(folder.path, this.name.text), chosen);
      return true;
    }, () => this.isAbandoned);
    return moved === true ? chosen : null;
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
    if (attempt >= Resources.webViewDownloadMoveAttempts || !WebViewDownloadStore.hasCode(error, ...Resources.busyFileErrorCodes, ...Resources.filledFolderErrorCodes))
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
