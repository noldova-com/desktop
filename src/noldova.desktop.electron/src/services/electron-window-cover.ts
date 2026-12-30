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
    this.window?.on(Resources.resizeEvent, () => this.fit());
    if (process.platform === Resources.macPlatform)
      this.window?.webContents.once(Resources.didAttachWebviewEvent, () => this.prepare());
  }

  public async showAsync(): Promise<void> {
    this.isWanted = true;
    this.prepare();
    const view = this.view;
    await this.loading;
    if (!this.isWanted || Object.isNull(view) || view !== this.view)
      return;
    this.window?.contentView.addChildView(view);
    this.fit();
    view.setVisible(true);
    for (let paint = 0; paint < Resources.fullScreenCoverPaints; paint += 1)
      await view.webContents.executeJavaScript(Resources.paintedScript);
  }

  public hide(): void {
    this.isWanted = false;
    if (this.window?.isDestroyed() === false)
      this.view?.setVisible(false);
  }

  private prepare(): void {
    if (!Object.isNull(this.view) || this.window?.isDestroyed() !== false)
      return;
    const view = new WebContentsView({ webPreferences: { sandbox: true, focusOnNavigation: false } });
    view.setBackgroundColor(Resources.fullScreenCoverColor);
    view.setVisible(false);
    this.window.contentView.addChildView(view);
    this.view = view;
    view.webContents.once(Resources.renderProcessGoneEvent, () => this.drop(view));
    this.loading = view.webContents.loadURL(Resources.fullScreenCoverAddress).catch(() => this.drop(view));
  }

  private fit(): void {
    if (!this.isWanted || Object.isNull(this.view) || this.window?.isDestroyed() !== false)
      return;
    const own = this.window.getBounds();
    const display = screen.getDisplayMatching(own).bounds;
    this.view.setBounds({ x: 0, y: 0, width: Math.max(own.width, display.width), height: Math.max(own.height, display.height) });
  }

  private drop(view: WebContentsView): void {
    if (view !== this.view)
      return;
    if (this.window?.isDestroyed() === false)
      this.window.contentView.removeChildView(view);
    this.close();
  }

  private close(): void {
    const view = this.view;
    this.view = null;
    view?.webContents.close();
  }
}
