/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { EventEmitter } from "node:events";

import { type Event, type NavigationHistory, type WebContents, type WebContentsDidStartNavigationEventParams, webContents } from "electron";

import type { IFindInPageOptions } from "../interfaces/i-find-in-page-options.js";
import type { IIsolatedScript } from "../interfaces/i-isolated-script.js";
import type { IWebViewBoxRequest } from "../interfaces/i-web-view-box-request.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewDebugger } from "../interfaces/i-web-view-debugger.js";
import type { IWebViewDialog } from "../interfaces/i-web-view-dialog.js";
import type { IWebViewKeyEvent } from "../interfaces/i-web-view-key-event.js";
import type { IWebViewMenuFrame } from "../interfaces/i-web-view-menu-frame.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWindowOpenDetails } from "../interfaces/i-window-open-details.js";
import { WebViewBoxRequest } from "../models/web-view-box-request.js";
import { WebViewHistory } from "../models/web-view-history.js";
import { WebViewMouseCommand } from "../models/web-view-mouse-command.js";
import type { WebViewSentForm } from "../models/web-view-sent-form.js";
import type { WindowOpenAnswer } from "../models/window-open-answer.js";
import { Resources } from "../resources.js";
import { ElectronPopUpWindow } from "./electron-pop-up-window.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";
import { WebViewLinkSearch } from "./web-view-link-search.js";
import { WebViewLogins } from "./web-view-logins.js";

export class ElectronWebViewContents implements IWebViewContents {
  private readonly page: WebContents;
  private readonly history: NavigationHistory;
  private readonly events: EventEmitter;
  private readonly logins: WebViewLogins;
  private readonly listeners: WeakMap<object, (...values: unknown[]) => void> = new WeakMap();

  public readonly id: number;
  public readonly debugger: IWebViewDebugger;

  public constructor(page: WebContents, logins: WebViewLogins) {
    this.page = page;
    this.logins = logins;
    this.history = page.navigationHistory;
    this.events = page;
    this.id = page.id;
    this.debugger = page.debugger;
  }

  public loadURL(url: string, form: WebViewSentForm | null = null): Promise<void> {
    return Object.isNull(form) ? this.page.loadURL(url)
      : this.page.loadURL(url, {
        postData: form.body.map(t => ({ type: Resources.rawDataType, bytes: Buffer.from(t) })),
        extraHeaders: `${Resources.contentTypeHeader}: ${form.contentType}`
      });
  }

  public startProcess(): void {
    void this.page.loadURL(Resources.processStartPage).catch(() => undefined);
    this.page.stop();
  }

  public getURL(): string {
    return this.logins.hide(this.page.getURL());
  }

  public getTitle(): string {
    return this.logins.hideText(this.page.getTitle());
  }

  public isLoading(): boolean {
    return this.page.isLoading();
  }

  public isLoadingMainFrame(): boolean {
    return this.page.isLoadingMainFrame();
  }

  public isDestroyed(): boolean {
    return this.page.isDestroyed();
  }

  public isCurrentlyAudible(): boolean {
    return this.page.isCurrentlyAudible();
  }

  public isDevToolsOpened(): boolean {
    return this.page.isDevToolsOpened();
  }

  public async closeUnlessRefusedAsync(): Promise<boolean> {
    const left = Promise.withResolvers<boolean>();
    let isLeaving: boolean | null = null;
    const leave = (details: Event<WebContentsDidStartNavigationEventParams>): void => {
      if (!details.isMainFrame || details.isSameDocument)
        return;
      isLeaving ??= details.url === Resources.blankPage;
      setImmediate(() => left.resolve(isLeaving === true));
    };
    this.page.on(Resources.didStartNavigationEvent, leave);
    this.page.loadURL(Resources.blankPage).then(() => left.resolve(isLeaving === true), () => left.resolve(isLeaving === true));
    const hasLeft = await left.promise;
    if (this.page.isDestroyed())
      return true;
    this.page.removeListener(Resources.didStartNavigationEvent, leave);
    if (hasLeft)
      this.page.close();
    return hasLeft;
  }

  public canGoBack(): boolean {
    return this.history.canGoBack();
  }

  public canGoForward(): boolean {
    return this.history.canGoForward();
  }

  public readHistoryEntry(offset: number): string | null {
    const index = this.history.getActiveIndex() + offset;
    return index >= 0 && index < this.history.length() ? this.logins.hide(this.history.getEntryAtIndex(index).url) : null;
  }

  public removeHistoryEntry(offset: number): void {
    this.history.removeEntryAtIndex(this.history.getActiveIndex() + offset);
  }

  public readHistory(): WebViewHistory {
    return this.logins.hideHistory(new WebViewHistory(this.history.getAllEntries(), this.history.getActiveIndex()));
  }

  public readFrameId(processId: number, routingId: number): number | null {
    return WebViewFrameValues.read(() => this.page.mainFrame.framesInSubtree, t => t.processId === processId && t.routingId === routingId ? t.frameTreeNodeId : null)
      .find(t => !Object.isNull(t)) ?? null;
  }

  public readFrameIds(): readonly number[] {
    return WebViewFrameValues.read(() => this.page.mainFrame.framesInSubtree, t => t.frameTreeNodeId);
  }

  public readFrameOrigins(): readonly string[] {
    return WebViewFrameValues.read(() => this.page.mainFrame.framesInSubtree, t => t.origin);
  }

  public restoreHistoryAsync({ entries, index }: WebViewHistory): Promise<void> {
    return this.history.restore({ entries: [...entries], index });
  }

  public goBack(): void {
    this.history.goBack();
  }

  public goForward(): void {
    this.history.goForward();
  }

  public reload(): void {
    this.page.reload();
  }

  public stop(): void {
    this.page.stop();
  }

  public takeDialogs(run: (request: IWebViewBoxRequest, answer: (isAccepted: boolean, text: string) => void) => void, cancel: () => void): void {
    this.events.removeAllListeners(Resources.runDialogEvent);
    this.events.removeAllListeners(Resources.cancelDialogsEvent);
    this.events.on(Resources.cancelDialogsEvent, cancel);
    this.events.on(Resources.runDialogEvent, (dialog: IWebViewDialog, answer: (isAccepted: boolean, text: string) => void) => {
      const kind = Resources.boxKinds.get(dialog.dialogType);
      if (Object.isUndefined(kind))
        return answer(false, String.empty);
      run(new WebViewBoxRequest(kind, dialog, this.page.mainFrame.frameTreeNodeId), answer);
    });
  }

  public sharesProcess(other?: number): boolean {
    const page = this.page.getOSProcessId();
    if (!Object.isUndefined(other))
      return webContents.fromId(other)?.getOSProcessId() === page;
    const host = this.page.hostWebContents;
    const others = webContents.getAllWebContents().filter(t => t.id !== this.id && t.id !== host?.id && !t.isDestroyed());
    return others.some(t => WebViewFrameValues.read(() => t.mainFrame.framesInSubtree, frame => frame.osProcessId).includes(page));
  }

  public endProcess(): void {
    const page = this.page.getOSProcessId();
    if (page <= 0 || page === process.pid)
      return this.page.forcefullyCrashRenderer();
    try {
      process.kill(page, Resources.killSignal);
    }
    catch {
      this.page.forcefullyCrashRenderer();
    }
  }

  public setWindowOpenHandler(handler: (details: IWindowOpenDetails) => WindowOpenAnswer): void {
    this.page.setWindowOpenHandler(details => {
      const url = this.logins.hide(details.url);
      const open = handler({ ...details, url, ...url === details.url ? {} : { loginUrl: details.url } }).open;
      if (Object.isNull(open))
        return { action: Resources.denyWindowOpen };
      return {
        action: Resources.allowWindowOpen,
        outlivesOpener: false,
        overrideBrowserWindowOptions: { show: false, webPreferences: { ...Resources.popUpPreferences } },
        createWindow: options => {
          const window = new ElectronPopUpWindow(options, this.page, this.logins);
          open(window);
          return window.page;
        }
      };
    });
  }

  public setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void {
    this.page.setWebRTCIPHandlingPolicy(policy);
  }

  public getZoomFactor(): number {
    return this.page.getZoomFactor();
  }

  public setZoomFactor(factor: number): void {
    this.page.setZoomFactor(factor);
  }

  public allowMagnify(maximum: number): void {
    void this.page.setVisualZoomLevelLimits(1, maximum).catch(() => undefined);
    void this.page.hostWebContents?.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
  }

  public setAudioMuted(isMuted: boolean): void {
    this.page.setAudioMuted(isMuted);
  }

  public findInPage(text: string, options: IFindInPageOptions): number {
    return this.page.findInPage(text, options);
  }

  public stopFindInPage(action: "clearSelection"): void {
    this.page.stopFindInPage(action);
  }

  public sendInputEvent(event: IWebViewKeyEvent): void {
    this.page.sendInputEvent({ type: event.type, keyCode: event.keyCode, modifiers: [...event.modifiers] });
  }

  public async sendMouseEvent(event: IWebViewMouseEvent, scale: number = 1): Promise<boolean> {
    if (this.page.debugger.isAttached()) {
      await this.page.debugger.sendCommand(Resources.dispatchMouseEventMethod, new WebViewMouseCommand(event, this.page.getZoomFactor() * scale).toParams()).catch(() => undefined);
      return true;
    }
    const held = event.type === Resources.mouseDownType ? [Resources.heldButtonModifiers[event.button]] : [];
    this.page.sendInputEvent({ type: event.type, x: event.x, y: event.y, globalX: event.globalX ?? 0, globalY: event.globalY ?? 0, button: event.button, clickCount: event.clickCount, modifiers: [...event.modifiers, ...held] });
    return false;
  }

  public readOrigin(): string {
    return WebViewFrameValues.readOne(() => this.page.mainFrame.origin) ?? Resources.nullOrigin;
  }

  public isKeyboardOnHost(): boolean {
    const host = this.page.hostWebContents;
    return !Object.isNull(host) && host.focusedFrame?.frameTreeNodeId === host.mainFrame.frameTreeNodeId;
  }

  public readFocusedFrame(): IWebViewMenuFrame | null {
    return this.page.focusedFrame;
  }

  public async isEditableFocusedAsync(): Promise<boolean> {
    return await this.page.focusedFrame?.executeJavaScript(Resources.editableFocusScript) === true;
  }

  public hasLinkAsync(address: string, isFocusCounted: boolean, sessions: readonly string[]): Promise<boolean> {
    return WebViewLinkSearch.findAsync(this.debugger, sessions, address, isFocusCounted);
  }

  public insertText(text: string): Promise<void> {
    return this.page.insertText(text);
  }

  public undo(): void {
    this.page.undo();
  }

  public redo(): void {
    this.page.redo();
  }

  public cut(): void {
    this.page.cut();
  }

  public copy(): void {
    this.page.copy();
  }

  public paste(): void {
    this.page.paste();
  }

  public pasteAndMatchStyle(): void {
    this.page.pasteAndMatchStyle();
  }

  public delete(): void {
    this.page.delete();
  }

  public selectAll(): void {
    this.page.selectAll();
  }

  public replaceMisspelling(text: string): void {
    this.page.replaceMisspelling(text);
  }

  public copyImageAt(x: number, y: number): void {
    this.page.copyImageAt(x, y);
  }

  public async insertUserStylesAsync(styles: string): Promise<void> {
    await this.page.insertCSS(styles, { cssOrigin: Resources.userCssOrigin });
  }

  public executeJavaScriptInIsolatedWorld(worldId: number, scripts: IIsolatedScript[]): Promise<unknown> {
    return this.page.executeJavaScriptInIsolatedWorld(worldId, scripts);
  }

  public async executeJavaScriptInMainFrame(code: string): Promise<unknown> {
    return await this.page.mainFrame.executeJavaScript(code);
  }

  public async executeJavaScriptInFrame(url: string, code: string): Promise<unknown> {
    const main = this.page.mainFrame;
    const [frame, another] = WebViewFrameValues.read(() => main.framesInSubtree, t => t.frameTreeNodeId !== main.frameTreeNodeId && this.logins.hide(t.url) === url ? [t] : []).flat();
    return Object.isUndefined(frame) || !Object.isUndefined(another) ? null : await frame.executeJavaScript(code);
  }

  public async executeJavaScriptInNamedWorld(worldName: string, code: string, isPress: boolean = false): Promise<unknown> {
    const tree = await this.page.debugger.sendCommand(Resources.getFrameTreeMethod, {});
    const world = await this.page.debugger.sendCommand(Resources.createIsolatedWorldMethod,
      { [Resources.frameIdField]: tree.frameTree.frame.id, [Resources.worldNameField]: worldName });
    if (worldName === Resources.linkRecordWorld && code === Resources.linkRecordScript)
      await this.page.debugger.sendCommand(Resources.addBindingMethod,
        { [Resources.nameField]: Resources.linkBinding, [Resources.executionContextNameField]: worldName }).catch(() => undefined);
    const evaluated = await this.page.debugger.sendCommand(Resources.evaluateMethod,
      { [Resources.contextIdField]: world.executionContextId, [Resources.expressionField]: code, [Resources.returnByValueField]: true, [Resources.userGestureField]: isPress });
    return evaluated.result.value;
  }

  public on<TValues extends unknown[]>(event: string, listener: (...values: TValues) => void): unknown {
    const hear = this.listeners.get(listener) ?? ((...values: unknown[]): void => {
      this.logins.hideIn(values);
      Reflect.apply(listener, undefined, values);
    });
    this.listeners.set(listener, hear);
    return this.events.on(event, hear);
  }

  public removeListener<TValues extends unknown[]>(event: string, listener: (...values: TValues) => void): unknown {
    return this.events.removeListener(event, this.listeners.get(listener) ?? listener);
  }
}
