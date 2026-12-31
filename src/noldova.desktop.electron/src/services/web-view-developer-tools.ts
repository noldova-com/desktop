/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import "@noldova/context.core";
import { KeyChord, type WebViewToolsDock } from "@noldova/desktop.protocol";

import type { IDeveloperToolsWindow } from "../interfaces/i-developer-tools-window.js";
import type { IDisplayHost } from "../interfaces/i-display-host.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewEngine } from "../interfaces/i-web-view-engine.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { DeveloperToolsLook } from "../models/developer-tools-look.js";
import { ScreenArea } from "../models/screen-area.js";
import { WindowState } from "../models/window-state.js";
import { Resources } from "../resources.js";
import type { DeveloperToolsPlaceStore } from "./developer-tools-place-store.js";

export class WebViewDeveloperTools {
  private static readonly KEYS: readonly KeyChord[] = Resources.developerToolsKeys.map(t => KeyChord.parse(t));

  private readonly contents: IWebViewContents;
  private readonly engine: IWebViewEngine;
  private readonly store: DeveloperToolsPlaceStore;
  private readonly displays: IDisplayHost;
  private readonly platform: string;
  private readonly readTitle: () => string;
  private readonly readLook: () => DeveloperToolsLook | null;
  private readonly openLink: (address: string) => void;
  private readonly report: (dock: WebViewToolsDock | null, share: number) => void;
  private readonly notePress: () => void;
  private readonly noteKey: (input: IWebViewInput) => void;
  private readonly log: (text: string) => void;
  private window: IDeveloperToolsWindow | null = null;
  private opening: Promise<IDeveloperToolsWindow | null> | null = null;
  private stop: AbortController = new AbortController();
  private isEnded: boolean = false;
  private dock: WebViewToolsDock | null = null;

  public constructor(contents: IWebViewContents, engine: IWebViewEngine, store: DeveloperToolsPlaceStore, displays: IDisplayHost, platform: string,
    readTitle: () => string, readLook: () => DeveloperToolsLook | null, openLink: (address: string) => void, report: (dock: WebViewToolsDock | null, share: number) => void,
    notePress: () => void, noteKey: (input: IWebViewInput) => void, log: (text: string) => void) {
    this.contents = contents;
    this.engine = engine;
    this.store = store;
    this.displays = displays;
    this.platform = platform;
    this.readTitle = readTitle;
    this.readLook = readLook;
    this.openLink = openLink;
    this.report = report;
    this.notePress = notePress;
    this.noteKey = noteKey;
    this.log = log;
    contents.on(Resources.destroyedEvent, () => this.end());
    contents.on(Resources.renderProcessGoneEvent, () => this.close());
  }

  public isFor(contents: IWebViewContents): boolean {
    return this.contents.id === contents.id;
  }

  public async openAsync(dock: WebViewToolsDock | null = null): Promise<boolean> {
    if (!Object.isNull(dock))
      await this.moveAsync(dock);
    const window = await this.showAsync();
    window?.show();
    return !Object.isNull(window);
  }

  public async inspectAsync(x: number, y: number): Promise<boolean> {
    const window = await this.showAsync();
    window?.inspect(x, y);
    window?.show();
    return !Object.isNull(window);
  }

  public close(): void {
    this.stop.abort();
    this.stop = new AbortController();
    this.opening = null;
    this.window?.close();
  }

  public end(): void {
    this.isEnded = true;
    this.close();
  }

  public place(bounds: Rectangle | null, isAway: boolean, hasKeyboard: boolean): void {
    this.window?.place(bounds, isAway, hasKeyboard);
  }

  public async showPartAsync(part: Rectangle | null): Promise<boolean> {
    if (Object.isNullOrUndefined(this.window))
      return false;
    try {
      await this.window.showPartAsync(part);
      return true;
    }
    catch (error) {
      this.log(Resources.formatDeveloperToolsPartNotShown(String(error)));
      return false;
    }
  }

  public async captureAsync(): Promise<string | null> {
    return await this.window?.captureAsync().catch(() => null) ?? null;
  }

  public setTitle(title: string): void {
    this.window?.setTitle(Resources.formatDeveloperToolsTitle(title));
  }

  public applyLook(): void {
    const look = this.readLook();
    if (!Object.isNull(look))
      this.window?.setStyles(look.toStyles());
  }

  private async showAsync(): Promise<IDeveloperToolsWindow | null> {
    if (!Object.isNull(this.window))
      return this.window;
    if (this.isEnded || this.contents.isDestroyed())
      return null;
    const opening = this.opening ?? this.createAsync(this.stop.signal);
    this.opening = opening;
    const window = await opening;
    if (this.opening === opening && !Object.isNull(window))
      this.keep(window);
    if (this.opening === opening)
      this.opening = null;
    if (this.window === window)
      return window;
    window?.close();
    return null;
  }

  private async createAsync(signal: AbortSignal): Promise<IDeveloperToolsWindow | null> {
    const look = this.readLook();
    const place = await this.store.readAsync();
    if (signal.aborted)
      return null;
    this.dock = place.dock;
    try {
      return await this.engine.openDeveloperToolsAsync?.(this.contents.id, {
        dock: place.dock,
        bounds: this.boundsOf(place.window),
        isMaximized: place.window.isMaximized,
        title: Resources.formatDeveloperToolsTitle(this.readTitle()),
        background: look?.background ?? null,
        faces: look?.faces ?? [],
        signal,
        openLink: t => this.openLink(t)
      }) ?? null;
    }
    catch (error) {
      this.log(Resources.formatDeveloperToolsNotOpened(String(error)));
      return null;
    }
  }

  private keep(window: IDeveloperToolsWindow): void {
    this.window = window;
    this.setTitle(this.readTitle());
    this.applyLook();
    window.on(Resources.beforeInputEvent, (event, input) => {
      this.noteKey(input);
      if (!this.isKey(input))
        return;
      event.preventDefault();
      setImmediate(() => window.close());
    });
    window.on(Resources.pressedEvent, () => this.notePress());
    window.on(Resources.dockChosenEvent, dock => void this.moveAsync(dock));
    window.on(Resources.closingEvent, () => {
      const state = WebViewDeveloperTools.readState(window);
      void this.store.changeAsync(t => t.withWindow(state));
    });
    window.on(Resources.closedEvent, () => {
      this.window = null;
      this.report(null, 0);
    });
    void this.reportPlaceAsync();
  }

  private async moveAsync(dock: WebViewToolsDock): Promise<void> {
    const before = await this.store.readAsync();
    const kept = this.store.changeAsync(t => t.withDock(dock));
    if (this.dock === dock || Object.isNull(this.window)) {
      await kept;
      return;
    }
    this.dock = dock;
    this.window.moveTo(dock, this.boundsOf(before.window), before.window.isMaximized);
    await this.reportPlaceAsync();
    this.window?.show();
    await kept;
  }

  private async reportPlaceAsync(): Promise<void> {
    const place = await this.store.readAsync();
    if (!Object.isNull(this.window) && !Object.isNull(this.dock))
      this.report(this.dock, place.shareAt(this.dock));
  }

  private boundsOf(state: WindowState): Rectangle {
    const { x, y, width, height } = state.placeOn(this.displays.getAllDisplays().map(t => ScreenArea.of(t.workArea)), ScreenArea.of(this.displays.getPrimaryDisplay().workArea));
    return { x, y, width, height };
  }

  private isKey(input: IWebViewInput): boolean {
    const stroke = { key: input.key, code: input.code, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta };
    return Resources.keyDownInputs.includes(input.type) && !input.isAutoRepeat && WebViewDeveloperTools.KEYS.some(t => t.matches(stroke, this.platform));
  }

  private static readState(window: IDeveloperToolsWindow): WindowState {
    const { x, y, width, height } = window.getNormalBounds();
    return new WindowState(x, y, Math.max(Resources.windowMinimumWidth, width), Math.max(Resources.windowMinimumHeight, height), window.isMaximized());
  }
}
