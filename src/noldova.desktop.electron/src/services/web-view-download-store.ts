/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import "@noldova/context.core";

import type { IWebViewDownloadFiles } from "../interfaces/i-web-view-download-files.js";
import type { WebViewDownloadName } from "../models/web-view-download-name.js";
import { Resources } from "../resources.js";

export class WebViewDownloadStore {
  private readonly folder: string;
  private readonly temporary: string;
  private readonly files: IWebViewDownloadFiles;
  private readonly waitAsync: (milliseconds: number) => Promise<void>;
  private isAbandoned: boolean = false;
  private reserved: string | null = null;
  private kept: string | null = null;

  public readonly name: WebViewDownloadName;

  private constructor(folder: string, temporary: string, name: WebViewDownloadName, files: IWebViewDownloadFiles,
    waitAsync: (milliseconds: number) => Promise<void>) {
    this.folder = folder;
    this.temporary = temporary;
    this.name = name;
    this.files = files;
    this.waitAsync = waitAsync;
  }

  public static create(folder: string, name: WebViewDownloadName, files: IWebViewDownloadFiles,
    waitAsync: (milliseconds: number) => Promise<void>): WebViewDownloadStore {
    mkdirSync(folder, { recursive: true });
    return new WebViewDownloadStore(folder, mkdtempSync(join(folder, Resources.webViewDownloadFolderPrefix)), name, files, waitAsync);
  }

  public get path(): string {
    return join(this.temporary, this.name.text);
  }

  public get keptPath(): string | null {
    return this.kept;
  }

  public abandon(): void {
    this.isAbandoned = true;
  }

  public async publishAsync(markAsync: (path: string) => Promise<void>): Promise<string | null> {
    await markAsync(this.path);
    try {
      return await this.placeAsync();
    }
    catch (error) {
      if (!this.isAbandoned && existsSync(this.path))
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
        await (this.holdsOnlyItsFile() ? this.files.rm(this.temporary, Resources.webViewDownloadFolderRemoval)
          : this.files.rm(this.path, Resources.webViewDownloadFileRemoval));
    }
  }

  public remove(): void {
    const reserved = this.reserved;
    try {
      if (!Object.isNull(reserved) && WebViewDownloadStore.isReservation(reserved))
        this.files.rmSync(reserved, Resources.webViewDownloadFileRemoval);
      this.reserved = null;
    }
    finally {
      if (Object.isNull(this.kept)) {
        if (this.holdsOnlyItsFile())
          this.files.rmSync(this.temporary, Resources.webViewDownloadFolderRemoval);
        else
          this.files.rmSync(this.path, Resources.webViewDownloadFileRemoval);
      }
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
        if (attempt >= Resources.webViewDownloadMoveAttempts || !WebViewDownloadStore.hasCode(error, ...Resources.busyFileErrorCodes))
          throw error;
      }
      await this.waitAsync(Resources.webViewDownloadMoveDelay);
    }
    return null;
  }

  private holdsOnlyItsFile(): boolean {
    const names = [this.name.text, Resources.formatAppleDoubleName(this.name.text)].map(t => t.normalize());
    return !existsSync(this.temporary) || readdirSync(this.temporary, { withFileTypes: true }).every(t => t.isFile() && names.includes(t.name.normalize()));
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
