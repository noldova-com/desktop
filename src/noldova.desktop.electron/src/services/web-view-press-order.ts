/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { WebViewHeldMouse } from "../models/web-view-held-mouse.js";
import { WebViewPlace } from "../models/web-view-place.js";
import { WebViewRelayedPress } from "../models/web-view-relayed-press.js";
import { WebViewWindowPress } from "../models/web-view-window-press.js";
import { Resources } from "../resources.js";

export class WebViewPressOrder {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly places: Map<number | null, WebViewPlace> = new Map();
  private readonly relayedKeys: Map<IWebViewMouseEvent["modifiers"], IWebViewMouseEvent["modifiers"]> = new Map();
  private entries: readonly (WebViewWindowPress | WebViewRelayedPress | WebViewHeldMouse)[] = [];
  private keys: IWebViewMouseEvent["modifiers"] = [];

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public noteKey(input: IWebViewInput): void {
    const own = input.key.toLowerCase();
    const keys = Resources.heldKeys.filter(t => t === own ? input.type !== Resources.keyUpType : input[t]);
    if (keys.join() !== this.keys.join())
      this.keys = keys;
  }

  public forgetKeys(): void {
    this.keys = [];
  }

  public noteWindow(input: IWebViewPointerEvent, askAsync: () => Promise<unknown>): void {
    if (!Resources.everyFrameMouseTypes.includes(input.type))
      return;
    const press = new WebViewWindowPress(input, this.keys);
    this.entries = [...this.entries, press];
    const limit = new AbortController();
    const answered = askAsync().then(t => {
      if (!limit.signal.aborted)
        this.notePlaces(press, t);
    }).catch(() => undefined);
    void Promise.race([answered, this.waitAsync(Resources.pressOrderMilliseconds, limit.signal).catch(() => undefined)]).then(() => {
      limit.abort();
      this.entries = this.entries.filter(t => t !== press);
      this.flush();
    });
  }

  public hold(view: IWebViewPressTarget, input: IWebViewPointerEvent): boolean {
    const { globalX, globalY, clickCount = 0 } = input;
    const type = Resources.heldMouseTypes.find(t => t === input.type);
    const button = Resources.mouseButtons.find(t => t === input.button);
    if (Object.isUndefined(type) || Object.isUndefined(globalX) || Object.isUndefined(globalY) || this.entries.length === 0)
      return false;
    const isHovering = type === Resources.mouseMoveType && input.button === Resources.noMouseButton;
    const held = this.entries.filter(t => t instanceof WebViewHeldMouse);
    if (isHovering ? !held.some(t => t.view === view) : Object.isUndefined(button))
      return false;
    const onScreen: IWebViewMouseEvent = { type, x: globalX, y: globalY, button: button ?? Resources.mainMouseButton, clickCount, modifiers: this.keys };
    const press = type === Resources.mouseDownType ? null : held.findLast(t => t.presses(view, button)) ?? null;
    this.entries = [...this.entries, new WebViewHeldMouse(view, onScreen, input, isHovering, press)];
    return true;
  }

  public relay(view: IWebViewPressTarget, event: IWebViewMouseEvent): void {
    const press = this.entries.find(t => t instanceof WebViewWindowPress && t.takes(event));
    if (!(press instanceof WebViewWindowPress)) {
      view.sendMouse(event, null);
      return;
    }
    this.entries = this.entries.map(t => t === press ? new WebViewRelayedPress(view, event, press) : t);
    this.flush();
  }

  public forget(view: IWebViewPressTarget): void {
    this.entries = this.entries.filter(t => t instanceof WebViewWindowPress || t.view !== view);
  }

  public clear(): void {
    this.entries = [];
    this.flush();
  }

  private flush(): void {
    const next = this.entries.findIndex(t => t instanceof WebViewWindowPress);
    const due = next < 0 ? this.entries : this.entries.slice(0, next);
    this.entries = next < 0 ? [] : this.entries.slice(next);
    for (const entry of due)
      if (entry instanceof WebViewRelayedPress)
        this.sendRelayed(entry);
      else if (entry instanceof WebViewHeldMouse)
        this.sendHeld(entry);
    if (this.entries.length > 0)
      return;
    this.places.clear();
    this.relayedKeys.clear();
  }

  private sendRelayed(relayed: WebViewRelayedPress): void {
    this.places.set(relayed.view.contentsId, relayed.place);
    this.relayedKeys.set(relayed.press.keys, relayed.event.modifiers);
    relayed.view.sendMouse(relayed.event, null);
  }

  private sendHeld(held: WebViewHeldMouse): void {
    const place = this.places.get(held.view.contentsId);
    if (Object.isUndefined(place) || held.isDropped)
      held.drop();
    else
      held.view.sendMouse(held.toEvent(place, this.relayedKeys.get(held.keys) ?? held.keys), held);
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
