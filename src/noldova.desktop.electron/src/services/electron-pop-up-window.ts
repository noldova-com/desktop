/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { EventEmitter } from "node:events";

import { BrowserWindow, type BrowserWindowConstructorOptions, type MessageBoxOptions, type MessageBoxReturnValue, type WebContents, dialog } from "electron";

import "@noldova/context.core";

import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";
import { ElectronWebViewContents } from "./electron-web-view-contents.js";
import { MessageBoxButtons } from "./message-box-buttons.js";
import type { WebViewEngineGate } from "./web-view-engine-gate.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";

export class ElectronPopUpWindow implements IPopUpWindow {
  private readonly window: BrowserWindow;

  public readonly contents: IWebViewContents;
  public readonly openerOrigin: string | null;

  public constructor(options: BrowserWindowConstructorOptions & { readonly webContents?: WebContents }, opener: WebContents, gate: WebViewEngineGate) {
    const host = opener.hostWebContents;
    const parent = Object.isNullOrUndefined(host) ? null : BrowserWindow.fromWebContents(host);
    const engine = { webContents: options.webContents };
    this.window = new BrowserWindow({
      ...engine,
      width: ElectronPopUpWindow.fit(options.width, Resources.popUpWidth, Resources.popUpMaximumWidth),
      height: ElectronPopUpWindow.fit(options.height, Resources.popUpHeight, Resources.popUpMaximumHeight),
      ...Object.isNull(parent) ? {} : { parent },
      show: true,
      title: String.empty,
      fullscreenable: false,
      autoHideMenuBar: true,
      webPreferences: { ...options.webPreferences, ...Resources.popUpPreferences }
    });
    this.window.removeMenu();
    this.window.on(Resources.pageTitleUpdatedEvent, event => event.preventDefault());
    this.window.webContents.on(Resources.willPreventUnloadEvent, event => event.preventDefault());
    this.contents = gate.guard(new ElectronWebViewContents(this.window.webContents, gate, true));
    const origin = WebViewFrameValues.readOne(() => this.window.webContents.mainFrame.origin);
    this.openerOrigin = Object.isNull(origin) || origin === Resources.nullOrigin ? null : origin;
  }

  public get page(): WebContents {
    return this.window.webContents;
  }

  public showOrigin(hint?: string): void {
    if (this.window.isDestroyed())
      return;
    const page = this.window.webContents;
    const origin = WebViewFrameValues.readOne(() => page.mainFrame.origin);
    const shown = Object.isNull(origin) || origin === Resources.nullOrigin ? URL.parse(page.getURL())?.origin ?? Resources.nullOrigin : origin;
    const title = shown === Resources.nullOrigin ? Resources.popUpUnknownOrigin : shown;
    this.window.setTitle(Object.isUndefined(hint) ? title : title + Resources.popUpHintSeparator + hint);
  }

  public askAsync(options: MessageBoxOptions): Promise<MessageBoxReturnValue> {
    return dialog.showMessageBox(this.window, MessageBoxButtons.adapt(options, process.platform));
  }

  public close(): void {
    this.window.destroy();
  }

  public isDestroyed(): boolean {
    return this.window.isDestroyed();
  }

  public isFocused(): boolean {
    return !this.window.isDestroyed() && this.window.isFocused();
  }

  public on(event: "closed" | "focus", listener: () => void): unknown {
    const events: EventEmitter = this.window;
    return events.on(event, listener);
  }

  private static fit(asked: number | undefined, usual: number, most: number): number {
    return Object.isUndefined(asked) || !Number.isFinite(asked) ? usual : Math.min(most, Math.max(Resources.popUpMinimumSize, Math.round(asked)));
  }
}
