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
  private endPage: (() => void) | null = null;
  private isFilled: boolean = false;
  private wasMaximized: boolean = false;
  private timer: NodeJS.Timeout | undefined;

  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string) {
    this.window = window;
    this.bounds = bounds;
    this.isMac = platform === Resources.macPlatform;
    this.timer = undefined;
    window.on(Resources.leaveFullScreenEvent, () => this.noteLeft());
    if (!this.isMac)
      return;
    window.on(Resources.enterFullScreenEvent, () => this.noteEntered());
    window.on(Resources.maximizeEvent, () => this.settle());
    window.on(Resources.willMoveEvent, () => this.settle());
    window.on(Resources.willResizeEvent, () => this.noteResizing());
  }

  public enter(endPage: () => void): void {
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
    if (this.isMac) {
      this.moves.push(isFilled);
      this.awaitAnswer();
    }
    this.window.setFullScreen(isFilled);
  }

  private noteEntered(): void {
    if (this.moves[0] === true) {
      this.moves.shift();
      this.awaitAnswer();
    }
    this.refreshLater();
  }

  private noteLeft(): void {
    if (this.isMac)
      this.refreshLater();
    if (this.moves[0] === false) {
      this.moves.shift();
      this.awaitAnswer();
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

  private noteResizing(): void {
    if (this.moves[0] === true)
      this.settle();
  }

  private settle(): void {
    const isRefused = this.moves[0] === true && !this.window.isFullScreen();
    if (this.moves.length === 0 || (this.isFilled && !isRefused))
      return;
    this.moves.length = 0;
    this.isFilled = false;
    this.awaitAnswer();
    this.bounds.release();
  }

  private awaitAnswer(): void {
    clearTimeout(this.timer);
    this.timer = this.moves[0] === true ? setTimeout(() => this.giveUp(), Resources.fullScreenAnswerTimeout) : undefined;
  }

  private giveUp(): void {
    if (this.window.isDestroyed())
      return;
    if (this.window.isFullScreen()) {
      this.awaitAnswer();
      return;
    }
    this.moves.length = 0;
    if (this.isFilled) {
      this.isFilled = false;
      this.bounds.release();
    }
    else
      this.finish();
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
}
