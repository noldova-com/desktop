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
  private askPage: (() => void) | null = null;
  private isFilled: boolean = false;
  private wasMaximized: boolean = false;
  private isFocusLost: boolean = false;

  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string) {
    this.window = window;
    this.bounds = bounds;
    this.isMac = platform === Resources.macPlatform;
    window.on(Resources.focusEvent, () => this.restoreFocus());
  }

  public enter(askPage: () => void): void {
    if (!Object.isNull(this.askPage))
      return;
    this.askPage = askPage;
    if (this.window.isDestroyed() || this.window.isFullScreen())
      return;
    this.wasMaximized = this.window.isMaximized();
    this.bounds.keep();
    this.isFilled = true;
    this.fill(true);
  }

  public leave(): void {
    this.askPage = null;
    if (!this.isFilled)
      return;
    this.isFilled = false;
    if (!this.window.isDestroyed()) {
      this.fill(false);
      if (this.wasMaximized && !this.window.isMaximized())
        this.window.maximize();
    }
    this.bounds.release();
  }

  public askToLeave(): void {
    this.askPage?.();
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

  private restoreFocus(): void {
    if (!this.isFocusLost)
      return;
    this.isFocusLost = false;
    this.window.webContents.focus();
  }
}
