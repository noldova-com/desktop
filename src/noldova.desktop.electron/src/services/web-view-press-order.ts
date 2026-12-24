/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { WebViewHeldMouse } from "../models/web-view-held-mouse.js";
import { WebViewPlace } from "../models/web-view-place.js";
import { WebViewWindowPress } from "../models/web-view-window-press.js";
import { Resources } from "../resources.js";

export class WebViewPressOrder {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly places: Map<number, WebViewPlace> = new Map();
  private entries: readonly (WebViewWindowPress | WebViewHeldMouse)[] = [];
  private keys: IWebViewMouseEvent["modifiers"] = [];

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public noteWindow(input: IWebViewPointerEvent, askAsync: () => Promise<unknown>): void {
    if (!Resources.everyFrameMouseTypes.includes(input.type))
      return;
    const press = new WebViewWindowPress(input);
    this.entries = [...this.entries, press];
    const limit = new AbortController();
    const answered = askAsync().then(t => this.notePlaces(press, t)).catch(() => undefined);
    void Promise.race([answered, this.waitAsync(Resources.pressOrderMilliseconds, limit.signal).catch(() => undefined)]).then(() => {
      limit.abort();
      this.settle(press);
    });
  }

  public hold(view: IWebViewPressTarget, input: IWebViewPointerEvent): boolean {
    const type = Resources.heldMouseTypes.find(t => t === input.type);
    if (Object.isUndefined(type) || this.entries.length === 0)
      return false;
    const isHovering = type === Resources.mouseMoveType && !Resources.mouseButtons.some(t => t === input.button);
    if (isHovering && !this.entries.some(t => t instanceof WebViewHeldMouse && t.view === view))
      return false;
    this.entries = [...this.entries, new WebViewHeldMouse(view, type, input)];
    return true;
  }

  public relay(view: IWebViewPressTarget, event: IWebViewMouseEvent): void {
    const index = this.entries.findIndex(t => t instanceof WebViewWindowPress && t.takes(event));
    const press = this.entries[index];
    if (!(press instanceof WebViewWindowPress)) {
      view.sendMouse(event);
      return;
    }
    const held = this.entries.slice(0, index);
    this.entries = this.entries.slice(index + 1);
    this.send(held);
    this.keys = event.modifiers;
    if (!Object.isNull(view.contentsId))
      this.places.set(view.contentsId, press.placeOf(view.contentsId, event));
    view.sendMouse(event);
    this.sendFirst();
  }

  public forget(view: IWebViewPressTarget): void {
    this.entries = this.entries.filter(t => t instanceof WebViewWindowPress || t.view !== view);
  }

  public clear(): void {
    this.entries = [];
    this.places.clear();
  }

  private settle(press: WebViewWindowPress): void {
    const index = this.entries.indexOf(press);
    if (index < 0)
      return;
    const held = this.entries.slice(0, index);
    this.entries = this.entries.slice(index + 1);
    this.send(held);
    this.keys = [];
    this.sendFirst();
  }

  private sendFirst(): void {
    const next = this.entries.findIndex(t => t instanceof WebViewWindowPress);
    const held = next < 0 ? this.entries : this.entries.slice(0, next);
    this.entries = next < 0 ? [] : this.entries.slice(next);
    this.send(held);
  }

  private send(entries: readonly (WebViewWindowPress | WebViewHeldMouse)[]): void {
    for (const entry of entries)
      if (entry instanceof WebViewHeldMouse)
        entry.view.sendMouse(entry.toEvent(Object.isNull(entry.view.contentsId) ? undefined : this.places.get(entry.view.contentsId), this.keys));
  }

  private notePlaces(press: WebViewWindowPress, answer: unknown): void {
    if (!Array.isArray(answer))
      return;
    for (const value of answer) {
      const place = press.onScreen(WebViewPlace.read(JsonReader.fromValue(value)));
      this.places.set(place.contentsId, place);
    }
  }
}
