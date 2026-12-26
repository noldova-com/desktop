/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BrowserWindow, type BrowserWindowConstructorOptions, type Rectangle, type WebContents, WebContentsView, type WindowOpenHandlerResponse } from "electron";

import "@noldova/context.core";

import type { IWindowLayer } from "../interfaces/i-window-layer.js";
import { Resources } from "../resources.js";

export class ElectronWindowLayer implements IWindowLayer {
  private readonly window: BrowserWindow | null;
  private view: WebContentsView | null = null;
  private released: () => void = () => undefined;

  public readonly opening: WindowOpenHandlerResponse;

  public constructor(windowId: number) {
    this.window = BrowserWindow.fromId(windowId);
    this.opening = {
      action: Resources.allowWindowOpen,
      outlivesOpener: false,
      overrideBrowserWindowOptions: { webPreferences: { ...Resources.layerPreferences } },
      createWindow: t => this.create(t)
    };
  }

  public onReleased(listener: () => void): void {
    this.released = listener;
  }

  public show(bounds: Rectangle): void {
    const view = this.view;
    if (Object.isNull(view))
      return;
    view.setBounds(bounds);
    if (view.getVisible())
      return;
    this.window?.contentView.addChildView(view);
    view.setVisible(true);
  }

  public hide(): void {
    this.view?.setVisible(false);
  }

  public focus(): void {
    this.view?.webContents.focus();
  }

  public close(): void {
    const view = this.view;
    this.view = null;
    if (Object.isNull(view))
      return;
    if (this.window?.isDestroyed() === false)
      this.window.contentView.removeChildView(view);
    if (!view.webContents.isDestroyed())
      view.webContents.close();
  }

  private create(options: BrowserWindowConstructorOptions): WebContents {
    const view = new WebContentsView(options);
    this.view = view;
    view.setBackgroundColor(Resources.clearBackground);
    view.setVisible(false);
    this.window?.contentView.addChildView(view);
    const contents = view.webContents;
    contents.on(Resources.willFrameNavigateEvent, t => t.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: Resources.denyWindowOpen }));
    contents.on(Resources.beforeMouseEvent, (_event, mouse) => {
      if (mouse.type === Resources.mouseUpType)
        this.released();
    });
    return contents;
  }
}
