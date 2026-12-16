/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Session, type WebContents, WebContentsView } from "electron";

import type { IWebViewStoragePage } from "../interfaces/i-web-view-storage-page.js";
import { Resources } from "../resources.js";

export class ElectronWebViewStoragePage implements IWebViewStoragePage {
  private readonly page: WebContents;

  public constructor(profile: Session) {
    this.page = new WebContentsView({ webPreferences: { session: profile, sandbox: true, javascript: false } }).webContents;
    this.page.debugger.attach(Resources.webViewProtocolVersion);
  }

  public get id(): number {
    return this.page.id;
  }

  public loadURL(url: string, baseURL: string): Promise<void> {
    return this.page.loadURL(url, { baseURLForDataURL: baseURL });
  }

  public sendCommand(method: string, params: object): Promise<unknown> {
    return this.page.debugger.sendCommand(method, params);
  }

  public close(): void {
    this.page.close();
  }
}
