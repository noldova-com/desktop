/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewHeldPress } from "../interfaces/i-web-view-held-press.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import type { WebViewAgentTurn } from "../models/web-view-agent-turn.js";
import { WebViewHeldMouse } from "../models/web-view-held-mouse.js";
import { WebViewPassedDrag } from "../models/web-view-passed-drag.js";
import { WebViewPlace } from "../models/web-view-place.js";
import { WebViewRelayedPress } from "../models/web-view-relayed-press.js";
import { WebViewSending } from "../models/web-view-sending.js";
import { WebViewWindowPress } from "../models/web-view-window-press.js";
import { Resources } from "../resources.js";
import { WebViewWheelHold } from "./web-view-wheel-hold.js";

export class WebViewPressOrder {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly places: Map<number | null, WebViewPlace> = new Map();
  private readonly relayedKeys: Map<IWebViewMouseEvent["modifiers"], IWebViewMouseEvent["modifiers"]> = new Map();
  private asked: readonly WebViewWindowPress[] = [];
  private entries: readonly (WebViewWindowPress | WebViewRelayedPress | WebViewHeldMouse)[] = [];
  private sending: readonly WebViewSending[] = [];
  private turns: readonly WebViewAgentTurn[] = [];
  private drags: readonly WebViewPassedDrag[] = [];
  private keys: IWebViewMouseEvent["modifiers"] = [];
  private lastKeys: IWebViewMouseEvent["modifiers"] = [];

  public readonly wheel: WebViewWheelHold = new WebViewWheelHold();

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public get heardKeys(): IWebViewMouseEvent["modifiers"] {
    return this.lastKeys;
  }

  public noteKey(input: IWebViewInput): void {
    const own = input.key.toLowerCase();
    const keys = Resources.heldKeys.filter(t => t === own ? input.type !== Resources.keyUpType : input[t]);
    if (keys.join() !== this.keys.join())
      this.keys = keys;
    this.lastKeys = keys;
    this.wheel.noteKey(input);
  }

  public forgetKeys(): void {
    this.keys = [];
    this.wheel.forgetKeys();
  }

  public noteWindow(input: IWebViewPointerEvent, askAsync: () => Promise<unknown>): void {
    if (!Resources.everyFrameMouseTypes.includes(input.type))
      return;
    const press = new WebViewWindowPress(input, this.keys);
    this.entries = [...this.entries, press];
    this.asked = [...this.asked, press];
    const limit = new AbortController();
    const answered = askAsync().then(t => {
      if (!limit.signal.aborted)
        this.notePlaces(press, t);
    }).catch(() => undefined).then(() => {
      this.asked = this.asked.filter(t => t !== press);
    });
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
    if (type === Resources.mouseUpType)
      this.dropLate(view, button);
    if (Object.isUndefined(type) || Object.isUndefined(globalX) || Object.isUndefined(globalY) || !this.isWaiting(view))
      return false;
    const isHovering = type === Resources.mouseMoveType && input.button === Resources.noMouseButton;
    if (isHovering ? !this.entries.some(t => t instanceof WebViewHeldMouse && t.view === view) : Object.isUndefined(button))
      return false;
    const onScreen: IWebViewMouseEvent = { type, x: globalX, y: globalY, button: button ?? Resources.mainMouseButton, clickCount, modifiers: this.keys };
    const press = type === Resources.mouseDownType || isHovering ? null : this.findPress(view, button);
    const held = new WebViewHeldMouse(view, onScreen, input, isHovering, press);
    if (press instanceof WebViewWindowPress)
      press.follow(held);
    this.entries = [...this.entries, held];
    return true;
  }

  public notePassed(event: IWebViewMouseEvent): void {
    if (event.type !== Resources.mouseDownType) {
      for (const drag of this.drags)
        drag.note(event, event.type === Resources.mouseMoveType);
      return;
    }
    const press = this.asked.findLast(t => t.takes(event) && t.isOnScreenAt(event));
    if (Object.isUndefined(press))
      return;
    const drag = new WebViewPassedDrag(press);
    this.drags = [...this.drags, drag];
    void this.waitAsync(Resources.pressOrderMilliseconds, new AbortController().signal).then(() => {
      this.drags = this.drags.filter(t => t !== drag || t.isBound);
    });
  }

  public relay(view: IWebViewPressTarget, event: IWebViewMouseEvent): void {
    if (event.type === Resources.mouseMoveType) {
      this.relayMove(view, event);
      return;
    }
    this.drags = this.drags.filter(t => !t.hasBegun(event.button));
    const drag = this.takeDrag(event);
    drag?.begin(view, event);
    const press = this.asked.find(t => Object.isNull(drag) ? t.takes(event) : t === drag.press);
    if (Object.isUndefined(press)) {
      void view.sendMouseAsync(event, null);
      return;
    }
    const relayed = new WebViewRelayedPress(view, event, press);
    this.asked = this.asked.filter(t => t !== press);
    if (!this.entries.includes(press)) {
      if (!relayed.isDropped)
        this.send(relayed, relayed.toEvent());
      return;
    }
    this.entries = this.entries.map(t => t === press ? relayed : t);
    this.flush();
  }

  public takeTurn(turn: WebViewAgentTurn): void {
    if (this.isWaiting(turn.view))
      this.turns = [...this.turns, turn];
    else
      turn.start();
  }

  public forget(view: IWebViewPressTarget): void {
    const refused = this.turns.filter(t => t.view === view && t.isPress);
    this.turns = this.turns.filter(t => !refused.includes(t));
    for (const turn of refused)
      turn.refuse();
    for (const press of this.asked)
      press.drop(view);
    for (const drag of this.drags)
      drag.drop(view);
    this.drags = this.drags.filter(t => !t.isIn(view));
    for (const entry of this.entries)
      if (!(entry instanceof WebViewWindowPress) && entry.view === view)
        entry.drop();
    this.entries = this.entries.filter(t => t instanceof WebViewWindowPress || t.view !== view || !t.isDropped);
  }

  public clear(): void {
    this.drags = [];
    this.asked = [];
    this.entries = [];
    this.sending = [];
    this.flush();
  }

  private relayMove(view: IWebViewPressTarget, event: IWebViewMouseEvent): void {
    const move = this.drags.find(t => t.isIn(view) && t.hasBegun(event.button))?.take(view, event) ?? null;
    if (Object.isNull(move))
      return;
    if (this.isWaiting(view))
      this.entries = [...this.entries, new WebViewHeldMouse(view, move.onScreen, move.inPage, false, this.findPress(view, event.button), move.inPage)];
    else
      void view.sendMouseAsync(move.inPage, null);
  }

  private takeDrag(event: IWebViewMouseEvent): WebViewPassedDrag | null {
    const waiting = this.drags.filter(t => t.awaits(event) && (!t.isOver || t.hasMoves || this.asked.includes(t.press)));
    const [drag] = waiting;
    if (Object.isUndefined(drag))
      return null;
    const isUnclear = drag.isOver && drag.hasMoves && waiting.length > 1;
    const before = this.drags.slice(0, this.drags.indexOf(drag));
    this.drags = this.drags.filter(t => t.isBound || !(before.includes(t) || (isUnclear && waiting.includes(t))));
    return isUnclear ? null : drag;
  }

  private isWaiting(view: IWebViewPressTarget): boolean {
    return this.isUnreported(view) || this.entries.some(t => t instanceof WebViewWindowPress || t.view === view);
  }

  private isUnreported(view: IWebViewPressTarget): boolean {
    return this.sending.some(t => t.view === view && !t.isReported);
  }

  private findPress(view: IWebViewPressTarget, button: string | undefined): IWebViewHeldPress | null {
    const press = [...this.sending.map(t => t.source), ...this.entries].findLast(t => t instanceof WebViewWindowPress ? t.presses(button)
      : t instanceof WebViewRelayedPress ? t.view === view && t.press.presses(button) : t.presses(view, button));
    return press instanceof WebViewRelayedPress ? press.press : press ?? null;
  }

  private dropLate(view: IWebViewPressTarget, button: string | undefined): void {
    for (const press of this.asked)
      if (press.presses(button) && !this.entries.includes(press))
        press.drop(view);
  }

  private flush(): void {
    const next = this.entries.findIndex(t => t instanceof WebViewWindowPress);
    const ready = next < 0 ? this.entries : this.entries.slice(0, next);
    for (const entry of ready) {
      if (entry instanceof WebViewWindowPress || this.isUnreported(entry.view))
        continue;
      this.entries = this.entries.filter(t => t !== entry);
      if (entry instanceof WebViewRelayedPress)
        this.sendRelayed(entry);
      else
        this.sendHeld(entry);
    }
    if (this.entries.length === 0 && this.sending.length === 0) {
      this.places.clear();
      this.relayedKeys.clear();
    }
    const turns = this.turns.filter(t => !this.isWaiting(t.view));
    this.turns = this.turns.filter(t => !turns.includes(t));
    for (const turn of turns)
      turn.start();
  }

  private sendRelayed(relayed: WebViewRelayedPress): void {
    if (relayed.isDropped)
      return;
    this.places.set(relayed.view.contentsId, relayed.place);
    this.relayedKeys.set(relayed.press.keys, relayed.event.modifiers);
    this.send(relayed, relayed.toEvent());
  }

  private sendHeld(held: WebViewHeldMouse): void {
    const place = this.places.get(held.view.contentsId);
    if (Object.isUndefined(place) && !held.isPassed)
      held.drop();
    if (!held.isDropped)
      this.send(held, held.toEvent(place, this.relayedKeys.get(held.keys) ?? held.keys));
  }

  private send(source: WebViewRelayedPress | WebViewHeldMouse, event: IWebViewMouseEvent, hasPlace: boolean = true): void {
    const sending = new WebViewSending(source, event, this.entries, hasPlace);
    this.sending = [...this.sending, sending];
    const limit = new AbortController();
    void Promise.race([source.view.sendMouseAsync(event, sending), this.waitAsync(Resources.pressOrderMilliseconds, limit.signal)]).catch(() => undefined).then(() => {
      limit.abort();
      this.sending = this.sending.filter(t => t !== sending);
      if (this.takesReport(sending))
        this.send(source, event, false);
      else
        this.flush();
    });
    void sending.reported.then(() => this.waitAsync(0, limit.signal)).then(() => this.flush(), () => undefined);
  }

  private takesReport(sending: WebViewSending): boolean {
    const report = sending.findReport(this.entries);
    if (Object.isNull(report))
      return false;
    this.entries = this.entries.filter(t => t !== report);
    for (const entry of this.entries)
      if (entry instanceof WebViewHeldMouse)
        entry.follow(sending.press, report);
    return sending.source.takes(report.inPage);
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
