/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, mkdtempSync } from "node:fs";
import { constants, copyFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";

import type { IWebViewDownloadFiles } from "../interfaces/i-web-view-download-files.js";
import type { WebViewDownloadName } from "../models/web-view-download-name.js";
import { Resources } from "../resources.js";

export class WebViewDownloadStore {
  private readonly folder: string;
  private readonly temporary: string;
  private readonly files: IWebViewDownloadFiles;
  private isAbandoned: boolean = false;

  public readonly name: WebViewDownloadName;

  private constructor(folder: string, temporary: string, name: WebViewDownloadName, files: IWebViewDownloadFiles) {
    this.folder = folder;
    this.temporary = temporary;
    this.name = name;
    this.files = files;
  }

  public static create(folder: string, name: WebViewDownloadName, files: IWebViewDownloadFiles): WebViewDownloadStore {
    mkdirSync(folder, { recursive: true });
    return new WebViewDownloadStore(folder, mkdtempSync(join(folder, Resources.webViewDownloadFolderPrefix)), name, files);
  }

  public get path(): string {
    return join(this.temporary, this.name.text);
  }

  public abandon(): void {
    this.isAbandoned = true;
  }

  public async publishAsync(markAsync: (path: string) => Promise<void>): Promise<string | null> {
    await markAsync(this.path);
    let path = join(this.folder, this.name.text);
    for (let copy = 1; !this.isAbandoned; copy += 1) {
      if (await this.tryPublishAsync(path, markAsync))
        return path;
      path = join(this.folder, this.name.copy(copy));
    }
    return null;
  }

  public removeAsync(): Promise<void> {
    return this.files.rm(this.temporary, Resources.webViewDownloadFolderRemoval);
  }

  public remove(): void {
    this.files.rmSync(this.temporary, Resources.webViewDownloadFolderRemoval);
  }

  private async tryPublishAsync(path: string, markAsync: (path: string) => Promise<void>): Promise<boolean> {
    try {
      await this.files.link(this.path, path);
      return true;
    }
    catch (error) {
      return !WebViewDownloadStore.isTaken(error) && !this.isAbandoned && await this.tryCopyAsync(path, markAsync);
    }
  }

  private async tryCopyAsync(path: string, markAsync: (path: string) => Promise<void>): Promise<boolean> {
    try {
      await copyFile(this.path, path, constants.COPYFILE_EXCL);
      await markAsync(path);
      return true;
    }
    catch (error) {
      if (WebViewDownloadStore.isTaken(error))
        return false;
      throw error;
    }
  }

  private static isTaken(error: unknown): boolean {
    return error instanceof Error && "code" in error && error.code === Resources.existingErrorCode;
  }
}
