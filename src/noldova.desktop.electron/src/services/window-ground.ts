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

export class WindowGround {
  private readonly window: IMainProcessWindow;
  private color: string = Resources.clearBackground;
  private isClear: boolean = false;
  private isCovered: boolean = false;
  private uncoverTimer: NodeJS.Timeout | undefined;

  public constructor(window: IMainProcessWindow, isCoveredWhileMinimized: boolean) {
    this.window = window;
    this.uncoverTimer = undefined;
    if (!isCoveredWhileMinimized)
      return;
    window.on(Resources.minimizeEvent, () => this.cover(true));
    window.on(Resources.restoreEvent, () => {
      this.stopTimer();
      this.uncoverTimer = setTimeout(() => this.cover(false), Resources.windowUncoverMilliseconds).unref();
    });
    window.once(Resources.closedEvent, () => this.stopTimer());
  }

  public paint(color: string, isClear: boolean): void {
    this.color = color;
    this.isClear = isClear;
    this.window.setBackgroundColor(isClear && !this.isCovered ? Resources.clearBackground : color);
  }

  private cover(isCovered: boolean): void {
    this.stopTimer();
    this.isCovered = isCovered;
    if (this.isClear)
      this.paint(this.color, true);
  }

  private stopTimer(): void {
    if (!Object.isUndefined(this.uncoverTimer))
      clearTimeout(this.uncoverTimer);
    this.uncoverTimer = undefined;
  }
}
