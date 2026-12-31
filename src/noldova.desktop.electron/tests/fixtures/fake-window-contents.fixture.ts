/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WindowOpenHandlerResponse } from "electron";

import type { IContextMenuParams, IWindowContents, IWindowLayerRequest } from "@noldova/desktop.electron";

import { FakePreventableEvent } from "./fake-preventable-event.fixture.js";
import { FakeWindowSession } from "./fake-window-session.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeWindowContents implements IWindowContents {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  private openHandler: ((request: IWindowLayerRequest) => WindowOpenHandlerResponse) | null = null;

  public readonly id: number;
  public url: string = "about:blank";
  public readonly session: FakeWindowSession;
  public readonly sent: unknown[][] = [];
  public loading: boolean = false;
  public crashed: boolean = false;
  public destroyed: boolean = false;
  public osProcessId: number = 4242;
  public zoomFactor: number = 1;
  public readonly zooms: number[] = [];
  public readonly calls: string[] = [];
  public readonly rtcPolicies: string[] = [];
  public onSent: ((channel: string, values: readonly unknown[]) => void) | null = null;
  public readonly ran: string[] = [];
  public script: (code: string) => Promise<unknown> = () => Promise.resolve("[]");

  public constructor(id: number, session: FakeWindowSession = new FakeWindowSession()) {
    this.id = id;
    this.session = session;
  }

  public on(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public setWindowOpenHandler(handler: (request: IWindowLayerRequest) => WindowOpenHandlerResponse): void {
    this.openHandler = handler;
  }

  public setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void {
    this.rtcPolicies.push(policy);
  }

  public send(channel: string, ...values: unknown[]): void {
    this.sent.push([channel, ...values]);
    this.onSent?.(channel, values);
  }

  public isLoading(): boolean {
    return this.loading;
  }

  public isCrashed(): boolean {
    return this.crashed;
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public focus(): void {
    this.calls.push("focus");
  }

  public reload(): void {
    this.calls.push("reload");
  }

  public forcefullyCrashRenderer(): void {
    this.calls.push("crash");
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

  public selectAll(): void {
    this.calls.push("selectAll");
  }

  public replaceMisspelling(text: string): void {
    this.calls.push(`replaceMisspelling ${text}`);
  }

  public getOSProcessId(): number {
    return this.osProcessId;
  }

  public executeJavaScript(code: string): Promise<unknown> {
    this.ran.push(code);
    return this.script(code);
  }

  public askForMenu(params: IContextMenuParams): void {
    this.listeners.emit("context-menu", {}, params);
  }

  public startLoading(url: string = this.url): void {
    this.listeners.emit("did-start-loading");
    this.listeners.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
  }

  public stopLoading(): void {
    this.loading = false;
    this.listeners.emit("did-stop-loading");
  }

  public commitLoading(url: string = this.url): void {
    this.listeners.emit("did-navigate", {}, url);
  }

  public startFrameLoading(isMainFrame: boolean): void {
    this.listeners.emit("did-start-loading");
    this.listeners.emit("did-start-navigation", { url: this.url, isMainFrame, isSameDocument: isMainFrame });
  }

  public goAway(reason: string, exitCode: number = 0): void {
    this.listeners.emit("render-process-gone", {}, { reason, exitCode });
  }

  public navigate(event: string, url?: string): boolean {
    const preventable = new FakePreventableEvent();
    this.listeners.emit(event, preventable, url);
    return preventable.isPrevented;
  }

  public getZoomFactor(): number {
    return this.zoomFactor;
  }

  public setZoomFactor(factor: number): void {
    this.zoomFactor = factor;
    this.zooms.push(factor);
  }

  public pressKey(type: string, key: string, isAutoRepeat: boolean = false): boolean {
    const preventable = new FakePreventableEvent();
    this.listeners.emit("before-input-event", preventable, { type, key, code: key, isAutoRepeat, control: false, alt: false, shift: false, meta: false });
    return preventable.isPrevented;
  }

  public pressMouse(type: string, button: string, x: number, y: number): void {
    this.listeners.emit("before-mouse-event", new FakePreventableEvent(), { type, button, clickCount: 1, x, y });
  }

  public sendInput(type: string): void {
    this.listeners.emit("input-event", {}, { type });
  }

  public scroll(phase: string): void {
    this.listeners.emit("input-event", {}, { type: `gestureScroll${phase}` });
  }

  public navigateFrame(url: string): boolean {
    const navigation = Object.assign(new FakePreventableEvent(), { url, isMainFrame: false, frame: null });
    this.listeners.emit("will-frame-navigate", navigation);
    return navigation.isPrevented;
  }

  public openWindow(url: string = "https://example.com/", frameName: string = ""): WindowOpenHandlerResponse | undefined {
    return this.openHandler?.({ url, frameName });
  }
}
