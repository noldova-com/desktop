/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BrowserWindow, WebContentsView, screen } from "electron";

import "@noldova/context.core";

import type { IWindowCover } from "../interfaces/i-window-cover.js";
import { Resources } from "../resources.js";

export class ElectronWindowCover implements IWindowCover {
  private readonly window: BrowserWindow | null;
  private view: WebContentsView | null = null;
  private loading: Promise<void> = Promise.resolve();
  private isWanted: boolean = false;

  public constructor(windowId: number) {
    this.window = BrowserWindow.fromId(windowId);
    this.window?.once(Resources.closedEvent, () => this.close());
  }

  public async showAsync(): Promise<void> {
    this.isWanted = true;
    if (Object.isNull(this.view))
      this.load();
    const view = this.view;
    await this.loading;
    if (!this.isWanted || Object.isNull(view) || view !== this.view || this.window?.isDestroyed() !== false)
      return;
    const own = this.window.getBounds();
    const { width, height } = screen.getDisplayMatching(own).bounds;
    view.setBounds({ x: 0, y: 0, width: Math.max(own.width, width), height: Math.max(own.height, height) });
    this.window.contentView.addChildView(view);
    await view.webContents.executeJavaScript(Resources.paintedScript);
  }

  public hide(): void {
    this.isWanted = false;
    if (Object.isNull(this.view) || this.window?.isDestroyed() !== false)
      return;
    this.window.contentView.removeChildView(this.view);
    if (!this.window.isFullScreen())
      this.close();
  }

  private load(): void {
    const view = new WebContentsView({ webPreferences: { sandbox: true, focusOnNavigation: false } });
    view.setBackgroundColor(Resources.fullScreenCoverColor);
    this.view = view;
    this.loading = view.webContents.loadURL(Resources.fullScreenCoverAddress);
  }

  private close(): void {
    this.view?.webContents.close();
    this.view = null;
  }
}
