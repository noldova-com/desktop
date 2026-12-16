/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Session, type WebContents, WebContentsView } from "electron";

import type { IWebViewStorageReader } from "../interfaces/i-web-view-storage.reader.js";
import { Resources } from "../resources.js";

export class ElectronWebViewStorageReader implements IWebViewStorageReader {
  private readonly profile: Session;
  private page: WebContents | null = null;

  public constructor(profile: Session) {
    this.profile = profile;
  }

  public get contentsId(): number | null {
    return this.page?.id ?? null;
  }

  public async readCookieHostsAsync(): Promise<readonly string[]> {
    return (await this.profile.cookies.get({})).map(t => t.domain ?? String.empty);
  }

  public async openAsync(origin: string): Promise<void> {
    this.page ??= this.create();
    await this.page.loadURL(Resources.emptyPage, { baseURLForDataURL: Resources.formatSitePage(origin) });
  }

  public sendAsync(method: string, params: object): Promise<unknown> {
    this.page ??= this.create();
    return this.page.debugger.sendCommand(method, params);
  }

  public close(): void {
    this.page?.close();
    this.page = null;
  }

  private create(): WebContents {
    const page = new WebContentsView({ webPreferences: { session: this.profile, sandbox: true, javascript: false } }).webContents;
    page.debugger.attach(Resources.webViewProtocolVersion);
    return page;
  }
}
