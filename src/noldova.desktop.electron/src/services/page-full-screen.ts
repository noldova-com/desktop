/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import type { IWindowCover } from "../interfaces/i-window-cover.js";
import { Resources } from "../resources.js";
import type { WindowBoundsKeeper } from "./window-bounds-keeper.js";

export class PageFullScreen {
  private readonly window: IMainProcessWindow;
  private readonly bounds: WindowBoundsKeeper;
  private readonly isMac: boolean;
  private readonly cover: IWindowCover | null;
  private readonly moves: boolean[] = [];
  private endPage: (() => void) | null = null;
  private isFilled: boolean = false;
  private wasMaximized: boolean = false;
  private timer: NodeJS.Timeout | undefined;
  private coverTimer: NodeJS.Timeout | undefined;
  private turn: Promise<void> = Promise.resolve();
  private waiting: symbol | null = null;
  private whenPaintedAsync: () => Promise<unknown> = PageFullScreen.answerAtOnceAsync;

  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string, cover: IWindowCover | null = null) {
    this.window = window;
    this.bounds = bounds;
    this.isMac = platform === Resources.macPlatform;
    this.cover = cover;
    this.timer = undefined;
    this.coverTimer = undefined;
    window.on(Resources.leaveFullScreenEvent, () => this.noteLeft());
    if (!this.isMac)
      return;
    window.on(Resources.enterFullScreenEvent, () => this.noteEntered());
    window.on(Resources.maximizeEvent, () => this.settle());
    window.on(Resources.willMoveEvent, () => this.settle());
    window.on(Resources.willResizeEvent, () => this.noteResizing());
  }

  public enter(endPage: () => void, whenPaintedAsync: () => Promise<unknown> = PageFullScreen.answerAtOnceAsync): void {
    if (!Object.isNull(this.endPage))
      return;
    this.endPage = endPage;
    this.whenPaintedAsync = whenPaintedAsync;
    if (this.withdraw()) {
      this.isFilled = true;
      this.refreshLater();
      return;
    }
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
    if (this.withdraw())
      this.uncoverPage();
    else if (!this.window.isDestroyed()) {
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
      const isTurned = this.moves.push(isFilled) > 1;
      this.awaitAnswer();
      if (isTurned && !Object.isUndefined(this.coverTimer))
        this.limitCover();
      if (!isTurned && !Object.isNull(this.cover)) {
        const shown = this.coverPageAsync(this.cover);
        const change = Symbol();
        this.waiting = change;
        this.turn = this.turn.then(() => shown).then(() => this.fillCovered(isFilled, change));
        return;
      }
    }
    this.window.setFullScreen(isFilled);
  }

  private fillCovered(isFilled: boolean, change: symbol): void {
    if (this.waiting !== change)
      return;
    this.waiting = null;
    if (this.window.isDestroyed())
      return;
    this.window.setFullScreen(isFilled);
  }

  private withdraw(): boolean {
    if (Object.isNull(this.waiting))
      return false;
    this.waiting = null;
    this.moves.length = 0;
    this.awaitAnswer();
    return true;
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
    this.waiting = null;
    this.isFilled = false;
    this.awaitAnswer();
    this.uncoverPage();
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

  private async coverPageAsync(cover: IWindowCover): Promise<void> {
    const end = this.limitCover();
    const limit = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => limit.resolve(false), Resources.fullScreenCoverShowTimeout);
    const isShown = await Promise.race([cover.showAsync(), limit.promise]).catch(() => false);
    clearTimeout(timer);
    if (!isShown && this.coverTimer === end)
      this.uncoverPage();
  }

  private limitCover(): NodeJS.Timeout {
    clearTimeout(this.coverTimer);
    this.coverTimer = setTimeout(() => this.uncoverPage(), Resources.fullScreenCoverTimeout).unref();
    return this.coverTimer;
  }

  private uncoverPage(): void {
    clearTimeout(this.coverTimer);
    this.coverTimer = undefined;
    this.cover?.hide();
  }

  private async uncoverPaintedAsync(): Promise<void> {
    const timer = this.coverTimer;
    if (Object.isUndefined(timer) || this.moves.length > 0)
      return;
    await this.window.webContents.executeJavaScript(Resources.paintedScript).then(() => this.whenPaintedAsync()).catch(() => undefined);
    if (this.coverTimer === timer)
      this.uncoverPage();
  }

  private refreshLater(): void {
    setImmediate(() => {
      if (this.window.isDestroyed())
        return;
      const contents = this.window.webContents;
      const factor = contents.getZoomFactor();
      contents.setZoomFactor(factor * Resources.refreshZoomStep);
      contents.setZoomFactor(factor);
      void this.uncoverPaintedAsync();
    });
  }

  private static answerAtOnceAsync(): Promise<void> {
    return Promise.resolve();
  }
}
