/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BrowserWindow, type BrowserWindowConstructorOptions, type Rectangle, type WebContents, WebContentsView, type WindowOpenHandlerResponse, systemPreferences } from "electron";

import "@noldova/context.core";

import type { ILayerPressTarget } from "../interfaces/i-layer-press-target.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWindowLayer } from "../interfaces/i-window-layer.js";
import { Resources } from "../resources.js";
import { ElectronLayerPressTarget } from "./electron-layer-press-target.js";

export class ElectronWindowLayer implements IWindowLayer {
  private readonly window: BrowserWindow | null;
  private view: WebContentsView | null = null;
  private released: () => void = () => undefined;
  private moused: (input: IWebViewPointerEvent) => void = () => undefined;
  private keyed: (input: IWebViewInput) => void = () => undefined;

  public readonly opening: WindowOpenHandlerResponse;
  public readonly secondPressTime: number;

  public constructor(windowId: number) {
    this.window = BrowserWindow.fromId(windowId);
    this.secondPressTime = process.platform === Resources.macPlatform ? ElectronWindowLayer.readDoubleClickTime() : 0;
    this.opening = {
      action: Resources.allowWindowOpen,
      outlivesOpener: false,
      overrideBrowserWindowOptions: { webPreferences: { ...Resources.layerPreferences } },
      createWindow: t => this.create(t)
    };
  }

  public onMouse(listener: (input: IWebViewPointerEvent) => void): void {
    this.moused = listener;
  }

  public onKey(listener: (input: IWebViewInput) => void): void {
    this.keyed = listener;
  }

  public onReleased(listener: () => void): void {
    this.released = listener;
  }

  public async readPressAsync(press: IWebViewMouseEvent): Promise<unknown> {
    const view = this.view;
    if (Object.isNull(view))
      return null;
    const box = view.getBounds();
    const asked = JSON.stringify({ x: press.x - box.x, y: press.y - box.y, button: Resources.mouseButtons.indexOf(press.button), count: press.clickCount });
    return await this.runAsync(view, Resources.formatLayerPressScript(asked));
  }

  public forgetPresses(): void {
    if (!Object.isNull(this.view))
      this.runAsync(this.view, Resources.layerForgetScript).catch(() => undefined);
  }

  public findUnder(x: number, y: number): ILayerPressTarget | null {
    const window = this.window;
    if (Object.isNull(window) || window.isDestroyed())
      return null;
    for (const view of window.contentView.children.toReversed()) {
      const box = view.getBounds();
      if (view !== this.view && view instanceof WebContentsView && view.getVisible() && x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height)
        return new ElectronLayerPressTarget(view.webContents, box, false);
    }
    return new ElectronLayerPressTarget(window.webContents, { x: 0, y: 0 }, true);
  }

  public show(bounds: Rectangle): void {
    const view = this.view;
    if (Object.isNull(view))
      return;
    view.setBounds(bounds);
    if (view.getVisible())
      return;
    this.watch(view);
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

  private static readDoubleClickTime(): number {
    const seconds = systemPreferences.getUserDefault(Resources.doubleClickSetting, Resources.doubleSettingType);
    return seconds > 0 ? seconds * 1000 : Resources.doubleClickTime;
  }

  private runAsync(view: WebContentsView, code: string): Promise<unknown> {
    return view.webContents.executeJavaScriptInIsolatedWorld(Resources.layerPressWorld, [{ code }]);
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
    contents.on(Resources.beforeInputEvent, (_event, input) => this.keyed(input));
    contents.on(Resources.beforeMouseEvent, (_event, mouse) => {
      const { x, y } = view.getBounds();
      this.moused({ ...mouse, x: mouse.x + x, y: mouse.y + y });
      if (mouse.type === Resources.mouseUpType)
        this.released();
    });
    this.watch(view);
    return contents;
  }

  private watch(view: WebContentsView): void {
    this.runAsync(view, Resources.layerWatchScript).catch(() => undefined);
  }
}
