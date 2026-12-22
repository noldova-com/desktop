/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewStoragePage } from "../interfaces/i-web-view-storage-page.js";
import type { IWebViewStorageReader } from "../interfaces/i-web-view-storage.reader.js";
import { Resources } from "../resources.js";

export class WebViewStorageReader implements IWebViewStorageReader {
  private readonly readCookies: () => Promise<readonly string[]>;
  private readonly createPage: () => IWebViewStoragePage;
  private page: IWebViewStoragePage | null = null;
  private isClosed: boolean = false;

  public constructor(readCookies: () => Promise<readonly string[]>, createPage: () => IWebViewStoragePage) {
    this.readCookies = readCookies;
    this.createPage = createPage;
  }

  public get contentsId(): number | null {
    return this.page?.id ?? null;
  }

  public readCookieHostsAsync(): Promise<readonly string[]> {
    return this.readCookies();
  }

  public async openAsync(origin: string): Promise<void> {
    await this.open().loadURL(Resources.emptyPage, Resources.formatSitePage(origin));
  }

  public sendAsync(method: string, params: object): Promise<unknown> {
    return this.open().sendCommand(method, params);
  }

  public close(): void {
    this.isClosed = true;
    this.page?.close();
    this.page = null;
  }

  private open(): IWebViewStoragePage {
    if (this.isClosed)
      throw new Error(Resources.storageReaderClosedMessage);
    this.page ??= this.createPage();
    return this.page;
  }
}
