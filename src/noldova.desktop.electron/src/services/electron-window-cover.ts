/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BrowserWindow, View } from "electron";

import "@noldova/context.core";

import type { IWindowCover } from "../interfaces/i-window-cover.js";
import { Resources } from "../resources.js";

export class ElectronWindowCover implements IWindowCover {
  private readonly window: BrowserWindow | null;
  private view: View | null = null;

  public constructor(windowId: number) {
    this.window = BrowserWindow.fromId(windowId);
  }

  public show(): void {
    if (Object.isNull(this.window) || this.window.isDestroyed())
      return;
    this.view ??= ElectronWindowCover.create();
    this.window.contentView.addChildView(this.view);
  }

  public hide(): void {
    const view = this.view;
    this.view = null;
    if (!Object.isNull(view) && this.window?.isDestroyed() === false)
      this.window.contentView.removeChildView(view);
  }

  private static create(): View {
    const view = new View();
    view.setBackgroundColor(Resources.fullScreenCoverColor);
    view.setBounds({ ...Resources.fullScreenCoverBounds });
    return view;
  }
}
