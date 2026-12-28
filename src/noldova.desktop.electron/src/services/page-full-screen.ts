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
  private readonly moves: boolean[] = [];
  private readonly waiting: (() => void)[] = [];
  private endPage: (() => void) | null = null;
  private refreshPages: () => void = () => undefined;
  private isFilled: boolean = false;
  private isLeaving: boolean = false;
  private wasMaximized: boolean = false;

  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string) {
    this.window = window;
    this.bounds = bounds;
    this.isMac = platform === Resources.macPlatform;
    window.on(Resources.leaveFullScreenEvent, () => this.noteLeft());
    if (!this.isMac)
      return;
    window.on(Resources.enterFullScreenEvent, () => this.noteEntered());
    window.on(Resources.maximizeEvent, () => this.settle());
    window.on(Resources.willMoveEvent, () => this.settle());
  }

  public enter(endPage: () => void, refreshPages: () => void = () => undefined): void {
    this.refreshPages = refreshPages;
    if (!Object.isNull(this.endPage))
      return;
    this.endPage = endPage;
    const isReturning = this.moves.length > 0;
    if (this.isFilled || this.window.isDestroyed() || (this.window.isFullScreen() && !isReturning))
      return;
    if (!isReturning) {
      this.wasMaximized = this.window.isMaximized();
      this.bounds.keep();
    }
    this.isFilled = true;
    this.fill(true);
  }

  public leave(): void {
    this.endPage = null;
    if (this.isFilled)
      this.restore();
  }

  public end(): boolean {
    if (Object.isNull(this.endPage))
      return false;
    this.endPage();
    return true;
  }

  public whenStill(run: () => void): void {
    if (this.moves.length === 0 && !this.isLeaving)
      run();
    else
      this.waiting.push(run);
  }

  private restore(): void {
    this.isFilled = false;
    if (!this.window.isDestroyed()) {
      this.fill(false);
      if (this.isMac)
        return;
      if (this.wasMaximized && !this.window.isMaximized())
        this.window.maximize();
    }
    this.bounds.release();
  }

  private fill(isFilled: boolean): void {
    if (this.isMac)
      this.moves.push(isFilled);
    this.window.setFullScreen(isFilled);
  }

  private noteEntered(): void {
    if (this.moves[0] === true)
      this.moves.shift();
    this.refreshLater();
  }

  private noteLeft(): void {
    if (this.isMac) {
      this.isLeaving = true;
      this.refreshLater();
    }
    if (this.moves[0] === false) {
      this.moves.shift();
      if (this.moves.length === 0)
        this.finish();
      return;
    }
    if (this.moves.length > 0)
      return;
    if (this.isMac && this.isFilled) {
      this.isFilled = false;
      this.finish();
    }
    this.end();
  }

  private finish(): void {
    this.bounds.putBack();
    this.bounds.release();
  }

  private settle(): void {
    if (this.isFilled || this.moves.length === 0)
      return;
    this.moves.length = 0;
    this.bounds.release();
    this.runWaiting();
  }

  private async runWaitingAsync(): Promise<void> {
    if (!this.isFilled && this.moves.length === 0)
      await this.window.webContents.executeJavaScript(Resources.documentLeftScript).catch(() => undefined);
    this.isLeaving = false;
    if (!this.window.isDestroyed())
      this.runWaiting();
  }

  private runWaiting(): void {
    if (this.moves.length > 0)
      return;
    for (const run of this.waiting.splice(0))
      run();
  }

  private refreshLater(): void {
    setImmediate(() => {
      if (this.window.isDestroyed())
        return;
      const contents = this.window.webContents;
      const factor = contents.getZoomFactor();
      contents.setZoomFactor(factor * Resources.refreshZoomStep);
      contents.setZoomFactor(factor);
      this.refreshPages();
      void this.runWaitingAsync();
    });
  }
}
