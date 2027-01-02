/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type IFindInPageOptions, type IIsolatedScript, type IWebViewBoxRequest, type IWebViewContents, type IWebViewFrame, type IWebViewKeyEvent, type IWebViewMenuFrame, type IWebViewMouseEvent, type IWindowOpenBody, type IWindowOpenDetails, WebViewHistory, type WebViewSentForm, type WindowOpenAnswer } from "@noldova/desktop.electron";

import { FakeFrameNavigation } from "./fake-frame-navigation.fixture.js";
import { FakePreventableEvent } from "./fake-preventable-event.fixture.js";
import { FakeWebViewDebugger } from "./fake-web-view-debugger.fixture.js";
import { FakeWebViewMenuFrame } from "./fake-web-view-menu-frame.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeWebViewContents implements IWebViewContents {
  public static readonly MAIN_FRAME: string = "main";
  public static readonly PROCESS: number = 7;
  private static readonly ASK: string = "true";
  private static readonly FULL_SCREEN_WORLD: number = 1996;
  private static readonly LINK_WORLD: string = "noldova.linkRecord";
  private static readonly MOUSE_TYPES: readonly string[] = ["mouseDown", "mouseUp", "mouseMove", "mouseEnter", "mouseLeave", "contextMenu"];
  private static readonly KEY_TYPES: readonly string[] = ["rawKeyDown", "keyDown", "keyUp"];

  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  private openHandler: ((details: IWindowOpenDetails) => WindowOpenAnswer) | null = null;
  private runDialog: (request: IWebViewBoxRequest, answer: (isAccepted: boolean, text: string) => void) => void = () => undefined;
  private cancelDialogs: () => void = () => undefined;
  private begin: () => void = () => undefined;
  private isReloading: boolean = false;
  public readonly id: number;
  public readonly debugger: FakeWebViewDebugger = new FakeWebViewDebugger();
  public readonly calls: string[] = [];
  public readonly started: Promise<void> = new Promise(resolve => {
    this.begin = resolve;
  });
  public url: string = String.empty;
  public origin: string | null = null;
  public title: string = String.empty;
  public loading: boolean = false;
  public isFormPage: boolean = false;
  public staysOnPage: boolean = false;
  public isProcessShared: boolean = false;
  public processPeers: readonly number[] = [];
  public processStarts: number = 0;
  public destroyed: boolean = false;
  public isAudible: boolean = false;
  public hasTools: boolean = false;
  public onClose: () => void = () => this.endPage();
  public leaving: () => Promise<boolean> = () => Promise.resolve(true);
  public frames: readonly number[] = [];
  public frameOrigins: readonly string[] = [];
  public history: string[] = [];
  public index: number = -1;
  public rtcPolicy: string | null = null;
  public loadCompletion: Promise<void> = Promise.resolve();
  public loadFailure: Error | null = null;
  public historyFailure: Error | null = null;
  public restoreAnswer: () => Promise<void> = () => Promise.resolve();
  public restoredUrl: string | null = null;
  public findRequest: number = 0;
  public zoomFactor: number = 1;
  public isMuted: boolean = false;
  public readonly inputs: IWebViewKeyEvent[] = [];
  public readonly linkAsks: string[] = [];
  public pointedLinks: readonly string[] = [];
  public readonly mouseEvents: IWebViewMouseEvent[] = [];
  public readonly mouseScales: number[] = [];
  public readonly magnifies: number[] = [];
  public readonly texts: string[] = [];
  public readonly styles: string[] = [];
  public stylesFailure: Error | null = null;
  public readonly isolated: string[] = [];
  public readonly entries: (string | null)[] = [];
  public onInput: (event: IWebViewKeyEvent) => void = () => undefined;
  public onMouseEvent: (event: IWebViewMouseEvent) => void = () => undefined;
  public onText: (text: string) => Promise<void> = () => Promise.resolve();
  public onIsolated: () => Promise<unknown> = () => Promise.resolve(0);
  public onEntry: () => Promise<unknown> = () => Promise.resolve(true);
  public onEditableFocused: () => Promise<boolean> = () => Promise.resolve(false);
  public readonly links: string[] = [];
  public isMouseEnded: boolean = false;
  public isKeyboardOnHostValue: boolean = false;
  public focusedFrame: IWebViewMenuFrame | null = new FakeWebViewMenuFrame();
  public asks: number = 0;
  public onAsk: () => Promise<unknown> = () => Promise.resolve(0);
  public onNavigate: (call: string) => void = () => undefined;
  public onLink: (code: string) => Promise<unknown> = () => Promise.resolve(false);

  public constructor(id: number) {
    this.id = id;
  }

  public loadURL(url: string, form: WebViewSentForm | null = null): Promise<void> {
    this.calls.push(`load ${url}${Object.isNull(form) ? String.empty : ` with ${form.contentType}`}`);
    this.begin();
    this.onNavigate("load");
    return Object.isNull(this.loadFailure) ? this.loadCompletion : Promise.reject(this.loadFailure);
  }

  public startProcess(): void {
    this.processStarts += 1;
    this.begin();
  }

  public readOrigin(): string {
    return this.origin ?? URL.parse(this.url)?.origin ?? "null";
  }

  public getURL(): string {
    return this.url;
  }

  public getTitle(): string {
    return this.title;
  }

  public isLoading(): boolean {
    return this.loading || this.isReloading;
  }

  public isLoadingMainFrame(): boolean {
    return this.loading && !this.staysOnPage;
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public isCurrentlyAudible(): boolean {
    return this.isAudible;
  }

  public isDevToolsOpened(): boolean {
    return this.hasTools;
  }

  public closeUnlessRefusedAsync(): Promise<boolean> {
    this.calls.push("close");
    this.onClose();
    return this.leaving();
  }

  public endPage(): void {
    this.destroyed = true;
    this.emit("destroyed");
  }

  public canGoBack(): boolean {
    return this.index > 0;
  }

  public canGoForward(): boolean {
    return this.index < this.history.length - 1;
  }

  public readHistoryEntry(offset: number): string | null {
    return this.history[this.index + offset] ?? null;
  }

  public removeHistoryEntry(offset: number): void {
    this.history = this.history.filter((_, place) => place !== this.index + offset);
    if (offset < 0)
      this.index -= 1;
  }

  public readFrameId(processId: number, routingId: number): number | null {
    return processId === FakeWebViewContents.PROCESS ? routingId : null;
  }

  public readFrameIds(): readonly number[] {
    return this.frames;
  }

  public readFrameOrigins(): readonly string[] {
    return [URL.parse(this.url)?.origin ?? "null", ...this.frameOrigins];
  }

  public readHistory(): WebViewHistory {
    if (!Object.isNull(this.historyFailure))
      throw this.historyFailure;
    return new WebViewHistory(this.history.map(t => ({ url: t, title: String.empty, pageState: `state of ${t}` })), this.index);
  }

  public restoreHistoryAsync(history: WebViewHistory): Promise<void> {
    this.calls.push(`restore ${history.index} ${history.entries.map(t => `${t.url} ${t.pageState ?? String.empty}`).join(" ")}`);
    this.begin();
    this.onNavigate("restore");
    return this.restoreAnswer().then(() => {
      this.url = this.restoredUrl ?? history.currentUrl ?? String.empty;
      this.history = history.entries.map(t => t.url);
      this.index = history.index;
    });
  }

  public goBack(): void {
    this.calls.push("back");
    this.onNavigate("back");
  }

  public goForward(): void {
    this.calls.push("forward");
    this.onNavigate("forward");
  }

  public reload(): void {
    this.calls.push("reload");
    if (this.isFormPage)
      return;
    this.isReloading = true;
    this.onNavigate("reload");
    queueMicrotask(() => {
      this.isReloading = false;
    });
  }

  public stop(): void {
    this.calls.push("stop");
  }

  public takeDialogs(run: (request: IWebViewBoxRequest, answer: (isAccepted: boolean, text: string) => void) => void, cancel: () => void): void {
    this.runDialog = run;
    this.cancelDialogs = cancel;
  }

  public askBox(request: IWebViewBoxRequest, answer: (isAccepted: boolean, text: string) => void): void {
    this.runDialog(request, answer);
  }

  public cancelBoxes(): void {
    this.cancelDialogs();
  }

  public sharesProcess(other?: number): boolean {
    return Object.isUndefined(other) ? this.isProcessShared || this.processPeers.length > 0 : this.processPeers.includes(other);
  }

  public endProcess(): void {
    this.calls.push("end process");
  }

  public setWindowOpenHandler(handler: (details: IWindowOpenDetails) => WindowOpenAnswer): void {
    this.openHandler = handler;
  }

  public setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void {
    this.rtcPolicy = policy;
  }

  public getZoomFactor(): number {
    return this.zoomFactor;
  }

  public setZoomFactor(factor: number): void {
    this.zoomFactor = factor;
    this.calls.push(`zoom ${factor}`);
  }

  public allowMagnify(maximum: number): void {
    this.magnifies.push(maximum);
  }

  public setAudioMuted(isMuted: boolean): void {
    this.isMuted = isMuted;
  }

  public findInPage(text: string, options: IFindInPageOptions): number {
    this.findRequest += 1;
    this.calls.push(`find ${this.findRequest} ${text} ${options.forward} ${options.findNext} ${options.matchCase}`);
    return this.findRequest;
  }

  public stopFindInPage(action: "clearSelection"): void {
    this.calls.push(`stop find ${action}`);
  }

  public sendInputEvent(event: IWebViewKeyEvent): void {
    this.inputs.push(event);
    this.onInput(event);
  }

  public sendMouseEvent(event: IWebViewMouseEvent, scale: number = 1): Promise<boolean> {
    this.mouseScales.push(scale);
    this.mouseEvents.push(event);
    this.onMouseEvent(event);
    return Promise.resolve(this.isMouseEnded);
  }

  public isKeyboardOnHost(): boolean {
    return this.isKeyboardOnHostValue;
  }

  public readFocusedFrame(): IWebViewMenuFrame | null {
    return this.focusedFrame;
  }

  public isEditableFocusedAsync(): Promise<boolean> {
    return this.onEditableFocused();
  }

  public hasLinkAsync(address: string, isFocusCounted: boolean, sessions: readonly string[]): Promise<boolean> {
    this.linkAsks.push([address, isFocusCounted, ...sessions].join(" "));
    return Promise.resolve(this.pointedLinks.includes(address));
  }

  public insertText(text: string): Promise<void> {
    this.texts.push(text);
    return this.onText(text);
  }

  public undo(): void {
    this.calls.push("undo");
  }

  public redo(): void {
    this.calls.push("redo");
  }

  public cut(): void {
    this.calls.push("cut");
  }

  public copy(): void {
    this.calls.push("copy");
  }

  public paste(): void {
    this.calls.push("paste");
  }

  public pasteAndMatchStyle(): void {
    this.calls.push("pasteAndMatchStyle");
  }

  public delete(): void {
    this.calls.push("delete");
  }

  public selectAll(): void {
    this.calls.push("selectAll");
  }

  public replaceMisspelling(text: string): void {
    this.calls.push(`replaceMisspelling ${text}`);
  }

  public copyImageAt(x: number, y: number): void {
    this.calls.push(`copyImageAt ${x} ${y}`);
  }

  public downloadURL(url: string, referrer: string | null): void {
    this.calls.push(`downloadURL ${url} ${String(referrer)}`);
  }

  public insertUserStylesAsync(styles: string): Promise<void> {
    this.styles.push(styles);
    return Object.isNull(this.stylesFailure) ? Promise.resolve() : Promise.reject(this.stylesFailure);
  }

  public executeJavaScriptInIsolatedWorld(worldId: number, scripts: IIsolatedScript[]): Promise<unknown> {
    this.isolated.push(`${worldId} ${scripts.map(t => t.code).join(";")}`);
    if (worldId === FakeWebViewContents.FULL_SCREEN_WORLD) {
      this.entries.push(null);
      return this.onEntry();
    }
    return this.onIsolated();
  }

  public executeJavaScriptInNamedWorld(worldName: string, code: string, isPress: boolean = false): Promise<unknown> {
    if (worldName === FakeWebViewContents.LINK_WORLD) {
      this.links.push(code);
      return this.onLink(code);
    }
    this.isolated.push(`${worldName} ${isPress ? "pressed " : String.empty}${code}`);
    return this.onIsolated();
  }

  public executeJavaScriptInMainFrame(code: string): Promise<unknown> {
    if (code === FakeWebViewContents.ASK) {
      this.asks += 1;
      return this.onAsk();
    }
    this.isolated.push(`${FakeWebViewContents.MAIN_FRAME} ${code}`);
    return this.onIsolated();
  }

  public executeJavaScriptInFrame(url: string, code: string): Promise<unknown> {
    this.isolated.push(`${url} ${code}`);
    this.entries.push(url);
    return this.onEntry();
  }

  public on(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public removeListener(event: string, listener: (...values: never[]) => void): this {
    this.listeners.remove(event, listener);
    return this;
  }

  public countListeners(event: string): number {
    return this.listeners.count(event);
  }

  public heard(): string[] {
    return this.listeners.names();
  }

  public emit(event: string, ...values: unknown[]): void {
    this.listeners.emit(event, ...values);
  }

  public inputInPage(type: string, key: string = String.empty): void {
    if (FakeWebViewContents.MOUSE_TYPES.includes(type))
      this.listeners.emit("before-mouse-event", new FakePreventableEvent(), { type });
    if (FakeWebViewContents.KEY_TYPES.includes(type))
      this.keyInFrame(type, key);
    this.listeners.emit("input-event", {}, { type, key });
  }

  public mouseInFrame(type: string, globalY?: number, y: number = 0): void {
    this.listeners.emit("before-mouse-event", new FakePreventableEvent(), { type, ...Object.isUndefined(globalY) ? {} : { y, globalY } });
  }

  public keyInFrame(type: string, key: string): void {
    const reported = type === "rawKeyDown" ? "keyDown" : type;
    this.listeners.emit("before-input-event", new FakePreventableEvent(), { type: reported, key, code: String.empty, isAutoRepeat: false, control: false, alt: false, shift: false, meta: false });
  }

  public prevent(event: string, ...values: unknown[]): boolean {
    const preventable = new FakePreventableEvent();
    this.listeners.emit(event, preventable, ...values);
    return preventable.isPrevented;
  }

  public navigateFrame(url: string, isMainFrame: boolean, frame: IWebViewFrame | null = null, initiator: IWebViewFrame | null = frame): boolean {
    const navigation = new FakeFrameNavigation(url, isMainFrame, frame, initiator);
    this.listeners.emit("will-frame-navigate", navigation, url, false, isMainFrame);
    return navigation.isPrevented;
  }

  public openWindow(url: string, referrer: string = String.empty, disposition: string | null = "foreground-tab", features?: string,
    postBody: IWindowOpenBody | null = null, loginUrl?: string): WindowOpenAnswer | undefined {
    return this.openHandler?.({ url, ...Object.isUndefined(loginUrl) ? {} : { loginUrl }, referrer: { url: referrer }, ...Object.isNull(disposition) ? {} : { disposition }, ...Object.isUndefined(features) ? {} : { features }, postBody });
  }

  public show(url: string, title: string = String.empty): void {
    this.commit(url, title);
    this.emit("did-navigate", {}, url);
  }

  public showEntry(offset: number): void {
    this.index += offset;
    this.url = this.history[this.index] ?? String.empty;
    this.emit("did-navigate", {}, this.url);
  }

  public showInPage(url: string): void {
    this.commit(url, this.title);
    this.emit("did-navigate-in-page", {}, url, true, 1, 1);
  }

  public showError(url: string): void {
    this.commit(url, url);
  }

  private commit(url: string, title: string): void {
    this.url = url;
    this.title = title;
    this.history = [...this.history.slice(0, this.index + 1), url];
    this.index = this.history.length - 1;
  }
}
