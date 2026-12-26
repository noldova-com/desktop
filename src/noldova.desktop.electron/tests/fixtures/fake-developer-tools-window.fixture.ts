/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import type { IDeveloperToolsWindow } from "@noldova/desktop.electron";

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
