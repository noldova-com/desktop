/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Rectangle } from "electron";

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
  private isFilling: boolean = false;
  private start: Rectangle | null = null;
  private returned: Rectangle | null = null;
  private reentered: Rectangle | null = null;
  private isResizing: boolean = false;
  private timer: NodeJS.Timeout | undefined;

  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string) {
    this.window = window;
    this.bounds = bounds;
    this.isMac = platform === Resources.macPlatform;
    this.timer = undefined;
    window.on(Resources.focusEvent, () => this.restoreFocus());
    if (!this.isMac)
      return;
    window.on(Resources.enterFullScreenEvent, () => this.refreshLater());
    window.on(Resources.leaveFullScreenEvent, () => this.refreshLater());
    window.on(Resources.maximizeEvent, () => this.settle());
    window.on(Resources.willMoveEvent, () => this.settle());
    window.on(Resources.willResizeEvent, () => this.noteResizing());
    window.on(Resources.movedEvent, () => this.noteMoved());
    window.on(Resources.resizedEvent, () => this.noteResized());
  }

  public enter(endPage: () => void): void {
    if (!Object.isNull(this.endPage))
      return;
    this.endPage = endPage;
    if (this.isFilled || this.window.isDestroyed() || this.window.isFullScreen())
      return;
    this.reentered = this.returned;
    if (Object.isNull(this.reentered)) {
      this.wasMaximized = this.window.isMaximized();
      this.start = this.window.getNormalBounds();
      this.bounds.keep();
    }
    this.stopFollowing();
    this.isFilled = true;
    this.isFilling = true;
    this.fill(true);
    this.isFilling = false;
    this.restoreLeft();
  }

  public leave(): void {
    this.endPage = null;
    this.restoreLeft();
  }

  public end(): boolean {
    if (Object.isNull(this.endPage))
      return false;
    this.endPage();
    return true;
  }

  private restoreLeft(): void {
    if (Object.isNull(this.endPage) && this.isFilled && !this.isFilling)
      this.restore();
  }

  private restore(): void {
    this.isFilled = false;
    if (!this.window.isDestroyed()) {
      this.fill(false);
      if (!Object.isNull(this.reentered))
        this.window.setBounds(this.reentered);
      if (this.wasMaximized && !this.window.isMaximized())
        this.window.maximize();
      if (this.isMac && !this.wasMaximized) {
        this.follow();
        return;
      }
    }
    this.bounds.release();
  }

  private follow(): void {
    this.returned = this.start;
    this.timer = setTimeout(() => {
      if (!this.isResizing)
        this.settle();
    }, Resources.windowReturnMilliseconds);
  }

  private stopFollowing(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.returned = null;
    this.isResizing = false;
  }

  private settle(): void {
    if (Object.isNull(this.returned))
      return;
    this.stopFollowing();
    this.bounds.release();
  }

  private noteResizing(): void {
    this.isResizing = !Object.isNull(this.returned);
  }

  private noteMoved(): void {
    if (this.isResizing)
      this.settle();
  }

  private noteResized(): void {
    if (!this.isResizing || Object.isNull(this.returned))
      return;
    if (this.window.isMaximized() && !this.window.isFullScreen())
      this.window.setBounds(this.returned);
    this.settle();
  }

  private fill(isFilled: boolean): void {
    if (!this.isMac) {
      this.window.setFullScreen(isFilled);
      return;
    }
    this.window.setSimpleFullScreen(isFilled);
    this.isFocusLost = true;
    if (this.window.isFocused())
      this.restoreFocus();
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
