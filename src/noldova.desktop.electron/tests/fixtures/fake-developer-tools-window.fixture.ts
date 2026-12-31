/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import type { IDeveloperToolsWindow } from "@noldova/desktop.electron";
import { WebViewToolsDock } from "@noldova/desktop.protocol";

import { FakePreventableEvent } from "./fake-preventable-event.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeDeveloperToolsWindow implements IDeveloperToolsWindow {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  public readonly calls: string[] = [];
  public bounds: Rectangle = { x: 100, y: 50, width: 900, height: 600 };
  public maximized: boolean = false;
  public title: string | null = null;
  public styles: string | null = null;
  public closed: boolean = false;
  public hasOwnWindow: boolean = false;
  public partFailure: Error | null = null;

  public show(): void {
    this.calls.push("show");
  }

  public close(): void {
    if (this.closed)
      return;
    this.listeners.emit("closing");
    this.closed = true;
    this.calls.push("close");
    this.listeners.emit("closed");
  }

  public moveTo(dock: WebViewToolsDock, bounds: Rectangle, isMaximized: boolean): void {
    this.calls.push(`move ${dock} ${Object.values(bounds).join(" ")} ${isMaximized}`);
    if (this.hasOwnWindow && dock !== WebViewToolsDock.Window)
      this.listeners.emit("closing");
    this.hasOwnWindow = dock === WebViewToolsDock.Window;
  }

  public place(bounds: Rectangle | null, isAway: boolean, hasKeyboard: boolean): void {
    this.calls.push(`place ${Object.values(bounds ?? {}).join(" ")} ${isAway} ${hasKeyboard}`);
  }

  public showPartAsync(part: Rectangle | null): Promise<void> {
    this.calls.push(`part ${Object.values(part ?? {}).join(" ")}`);
    return Object.isNull(this.partFailure) ? Promise.resolve() : Promise.reject(this.partFailure);
  }

  public captureAsync(): Promise<string> {
    return Promise.resolve("data:image/png;base64,");
  }

  public pressInside(): void {
    this.listeners.emit("pressed");
  }

  public choose(dock: WebViewToolsDock): void {
    this.listeners.emit("dock-chosen", dock);
  }

  public setTitle(title: string): void {
    this.title = title;
  }

  public setStyles(styles: string): void {
    this.styles = styles;
  }

  public inspect(x: number, y: number): void {
    this.calls.push(`inspect ${x} ${y}`);
  }

  public getNormalBounds(): Rectangle {
    return this.bounds;
  }

  public isMaximized(): boolean {
    return this.maximized;
  }

  public on(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public press(key: string, code: string, modifiers: readonly string[] = [], type: string = "keyDown", isAutoRepeat: boolean = false): boolean {
    const event = new FakePreventableEvent();
    const [control, alt, shift, meta] = ["control", "alt", "shift", "meta"].map(t => modifiers.includes(t));
    this.listeners.emit("before-input-event", event, { type, key, code, isAutoRepeat, control, alt, shift, meta });
    return event.isPrevented;
  }
}
