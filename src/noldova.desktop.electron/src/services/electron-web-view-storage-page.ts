/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Session, WebContentsView } from "electron";

import type { IWebViewStoragePage } from "../interfaces/i-web-view-storage-page.js";
import { Resources } from "../resources.js";

export class ElectronWebViewStoragePage implements IWebViewStoragePage {
  private readonly view: WebContentsView;

  public constructor(profile: Session) {
    this.view = new WebContentsView({ webPreferences: { session: profile, sandbox: true, javascript: false } });
    this.view.webContents.debugger.attach(Resources.webViewProtocolVersion);
  }

  public get id(): number {
    return this.view.webContents.id;
  }

  public loadURL(url: string, baseURL: string): Promise<void> {
    return this.view.webContents.loadURL(url, { baseURLForDataURL: baseURL });
  }

  public sendCommand(method: string, params: object): Promise<unknown> {
    return this.view.webContents.debugger.sendCommand(method, params);
  }

  public close(): void {
    this.view.webContents.close();
  }
}
