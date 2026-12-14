/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import { Resources } from "../resources.js";
import type { WindowBoundsKeeper } from "./window-bounds-keeper.js";

export class PageFullScreen {
  private readonly window: IMainProcessWindow;
  private readonly bounds: WindowBoundsKeeper;
  private readonly isMac: boolean;
  private endPage: (() => void) | null = null;
  private isFilled: boolean = false;
  private wasMaximized: boolean = false;
  private isFocusLost: boolean = false;
  private isSettling: boolean = false;

  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string) {
    this.window = window;
    this.bounds = bounds;
    this.isMac = platform === Resources.macPlatform;
    window.on(Resources.focusEvent, () => this.restoreFocus());
    if (!this.isMac)
      return;
    window.on(Resources.enterFullScreenEvent, () => this.refreshLater());
    window.on(Resources.leaveFullScreenEvent, () => this.refreshLater());
  }

  public enter(endPage: () => void): void {
    if (!Object.isNull(this.endPage))
      return;
    this.endPage = endPage;
    if (this.isFilled || this.window.isDestroyed() || this.window.isFullScreen())
      return;
    this.wasMaximized = this.window.isMaximized();
    this.bounds.keep();
    this.isFilled = true;
    this.fill(true);
  }

  public leave(): void {
    this.endPage = null;
    if (this.isFilled && !this.isSettling)
      this.restore();
  }

  public end(): boolean {
    if (Object.isNull(this.endPage))
      return false;
    this.endPage();
    return true;
  }

  private restore(): void {
    this.isFilled = false;
    if (!this.window.isDestroyed()) {
      this.fill(false);
      if (this.wasMaximized && !this.window.isMaximized())
        this.window.maximize();
    }
    this.bounds.release();
  }

  private fill(isFilled: boolean): void {
    if (!this.isMac) {
      this.window.setFullScreen(isFilled);
      return;
    }
    this.isSettling = isFilled;
    this.window.setSimpleFullScreen(isFilled);
    if (isFilled)
      this.settleLater();
    this.isFocusLost = true;
    if (this.window.isFocused())
      this.restoreFocus();
  }

  private settleLater(): void {
    setTimeout(() => {
      this.isSettling = false;
      if (Object.isNull(this.endPage))
        this.restore();
    }, Resources.fullScreenSettleMilliseconds);
  }

  private refreshLater(): void {
    setImmediate(() => {
      if (this.window.isDestroyed())
        return;
      const contents = this.window.webContents;
      const factor = contents.getZoomFactor();
      contents.setZoomFactor(factor * Resources.refreshZoomStep);
      contents.setZoomFactor(factor);
    });
  }

  private restoreFocus(): void {
    if (!this.isFocusLost)
      return;
    this.isFocusLost = false;
    this.window.webContents.focus();
  }
}
