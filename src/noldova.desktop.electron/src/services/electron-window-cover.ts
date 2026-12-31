/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BrowserWindow, WebContentsView, screen } from "electron";

import "@noldova/context.core";

import type { ICoverView } from "../interfaces/i-cover-view.js";
import type { IWindowCover } from "../interfaces/i-window-cover.js";
import { Resources } from "../resources.js";
import { WindowCover } from "./window-cover.js";

export class ElectronWindowCover implements ICoverView {
  private readonly window: BrowserWindow;
  private readonly lost: () => void;
  private readonly view: WebContentsView = new WebContentsView({ webPreferences: { sandbox: true, focusOnNavigation: false } });
  private readonly fitted: () => void = () => this.fit();

  private constructor(window: BrowserWindow, lost: () => void) {
    this.window = window;
    this.lost = lost;
    this.view.setBackgroundColor(Resources.fullScreenCoverColor);
    this.view.setVisible(false);
    window.contentView.addChildView(this.view);
    window.on(Resources.resizeEvent, this.fitted);
    window.once(Resources.closedEvent, lost);
    this.view.webContents.once(Resources.renderProcessGoneEvent, lost);
  }

  public static create(windowId: number): IWindowCover {
    const window = BrowserWindow.fromId(windowId);
    const cover = new WindowCover(lost => window?.isDestroyed() === false ? new ElectronWindowCover(window, lost) : null);
    if (process.platform === Resources.macPlatform)
      window?.webContents.once(Resources.didAttachWebviewEvent, () => cover.prepare());
    return cover;
  }

  public loadAsync(): Promise<void> {
    return this.view.webContents.loadURL(Resources.fullScreenCoverAddress);
  }

  public show(): void {
    this.window.contentView.addChildView(this.view);
    this.view.setVisible(true);
    this.fit();
  }

  public async paintAsync(): Promise<void> {
    for (let paint = 0; paint < Resources.fullScreenCoverPaints; paint += 1)
      await this.view.webContents.executeJavaScript(Resources.paintedScript);
  }

  public hide(): void {
    if (!this.window.isDestroyed())
      this.view.setVisible(false);
  }

  public close(): void {
    if (!this.window.isDestroyed()) {
      this.window.removeListener(Resources.resizeEvent, this.fitted);
      this.window.removeListener(Resources.closedEvent, this.lost);
      this.window.contentView.removeChildView(this.view);
    }
    this.view.webContents.close();
  }

  private fit(): void {
    if (!this.view.getVisible())
      return;
    const own = this.window.getBounds();
    const display = screen.getDisplayMatching(own).bounds;
    this.view.setBounds({ x: 0, y: 0, width: Math.max(own.width, display.width), height: Math.max(own.height, display.height) });
  }
}
