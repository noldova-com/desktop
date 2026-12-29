/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import type { AppDetailsOptions, BrowserWindowConstructorOptions, Rectangle, TitleBarOverlayOptions } from "electron";

import type { IMainProcessWindow } from "@noldova/desktop.electron";

import { FakePreventableEvent } from "./fake-preventable-event.fixture.js";
import { FakeWindowContents } from "./fake-window-contents.fixture.js";
import { FakeWindowSession } from "./fake-window-session.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeMainProcessWindow implements IMainProcessWindow {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();

  public readonly id: number;
  public readonly options: BrowserWindowConstructorOptions;
  public readonly webContents: FakeWindowContents;
  public readonly calls: string[] = [];
  public readonly buttonPositions: string[] = [];
  public loadedUrl: string | null = null;
  public servedAtLoad: readonly string[] = [];
  public backgroundColor: string | null = null;
  public readonly backgroundColors: string[] = [];
  public overlay: TitleBarOverlayOptions | null = null;
  public readonly materials: string[] = [];
  public readonly vibrancies: (string | null)[] = [];
  public readonly shadows: boolean[] = [];
  public appDetails: AppDetailsOptions | null = null;
  public readonly icons: string[] = [];
  public isShown: boolean = false;
  public isGone: boolean = false;
  public isMinimizedNow: boolean = false;
  public isFocusedNow: boolean = false;
  public readonly children: FakeMainProcessWindow[] = [];
  public isMaximizedNow: boolean = false;
  public isFullScreenNow: boolean = false;
  public bounds: Rectangle = { x: 100, y: 80, width: 1280, height: 800 };
  public boundsReads: number = 0;
  public mediaSourceId: string;
  public mediaSourceReads: number = 0;
  public title: string = "Electron";
  public onFilling: () => void = () => undefined;

  public constructor(options: BrowserWindowConstructorOptions, contentsId: number, session: FakeWindowSession = new FakeWindowSession(), id: number = contentsId) {
    this.id = id;
    this.options = options;
    this.webContents = new FakeWindowContents(contentsId, session);
    this.mediaSourceId = `window:${String(contentsId * 1000)}:0`;
  }

  public loadURL(url: string): Promise<void> {
    this.loadedUrl = url;
    this.servedAtLoad = [...this.webContents.session.protocol.handled];
    this.webContents.url = url;
    return Promise.resolve();
  }

  public setBackgroundColor(color: string): void {
    this.backgroundColor = color;
    this.backgroundColors.push(color);
  }

  public setAppDetails(options: AppDetailsOptions): void {
    this.appDetails = options;
  }

  public setIcon(iconPath: string): void {
    this.icons.push(iconPath);
  }

  public setTitleBarOverlay(options: TitleBarOverlayOptions): void {
    this.overlay = options;
  }

  public setWindowButtonPosition({ x, y }: { x: number; y: number }): void {
    this.buttonPositions.push(`${x} ${y}`);
  }

  public setBackgroundMaterial(material: "acrylic" | "none"): void {
    this.materials.push(material);
    this.backgroundColor = "#FFFFFF";
  }

  public setVibrancy(type: "hud" | "under-window" | null): void {
    this.vibrancies.push(type);
  }

  public setHasShadow(hasShadow: boolean): void {
    this.shadows.push(hasShadow);
  }

  public getNormalBounds(): Rectangle {
    this.boundsReads++;
    return { ...this.bounds };
  }

  public getContentBounds(): Rectangle {
    return { ...this.bounds };
  }

  public getMediaSourceId(): string {
    this.mediaSourceReads++;
    return this.mediaSourceId;
  }

  public getTitle(): string {
    return this.title;
  }

  public setPageTitle(title: string): void {
    this.listeners.emit("page-title-updated", new FakePreventableEvent(), title);
    this.title = title;
  }

  public hide(): void {
    this.isShown = false;
    this.listeners.emit("hide");
  }

  public setBounds(bounds: Partial<Rectangle>): void {
    this.calls.push(`setBounds ${JSON.stringify(bounds)}`);
    this.bounds = { ...this.bounds, ...bounds };
  }

  public isMaximized(): boolean {
    return this.isMaximizedNow;
  }

  public isFullScreen(): boolean {
    return this.isFullScreenNow;
  }

  public setFullScreen(isFullScreen: boolean): void {
    this.calls.push(`setFullScreen ${isFullScreen}`);
    this.isFullScreenNow = isFullScreen;
    this.listeners.emit(isFullScreen ? "enter-full-screen" : "leave-full-screen");
  }

  public setSimpleFullScreen(isFullScreen: boolean): void {
    this.calls.push(`setSimpleFullScreen ${isFullScreen}`);
    this.isMaximizedNow = isFullScreen;
    if (isFullScreen)
      this.onFilling();
  }

  public maximize(): void {
    this.calls.push("maximize");
    this.isMaximizedNow = true;
    if (this.isShown)
      return;
    this.isShown = true;
    this.listeners.emit("show");
  }

  public unmaximize(): void {
    this.calls.push("unmaximize");
    this.isMaximizedNow = false;
  }

  public minimize(): void {
    this.calls.push("minimize");
    this.isMinimizedNow = true;
  }

  public change(event: string): void {
    this.listeners.emit(event);
  }

  public command(command: string): void {
    this.listeners.emit("app-command", new FakePreventableEvent(), command);
  }

  public swipe(direction: string): void {
    this.listeners.emit("swipe", new FakePreventableEvent(), direction);
  }

  public isVisible(): boolean {
    return this.isShown;
  }

  public isDestroyed(): boolean {
    return this.isGone;
  }

  public isMinimized(): boolean {
    return this.isMinimizedNow;
  }

  public isFocused(): boolean {
    return this.isFocusedNow;
  }

  public getChildWindows(): readonly FakeMainProcessWindow[] {
    return this.children;
  }

  public show(): void {
    this.calls.push("show");
    this.isShown = true;
    this.listeners.emit("show");
  }

  public restore(): void {
    this.calls.push("restore");
  }

  public focus(): void {
    this.calls.push("focus");
  }

  public gainFocus(): void {
    this.isFocusedNow = true;
    this.listeners.emit("focus");
  }
  public close(): void {
    this.calls.push("close");
    const event = new FakePreventableEvent();
    this.listeners.emit("close", event);
    if (!event.isPrevented)
      this.destroy();
  }

  public on(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public once(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public destroy(): void {
    this.webContents.destroyed = true;
    this.isGone = true;
    this.listeners.emit("closed");
  }
}
