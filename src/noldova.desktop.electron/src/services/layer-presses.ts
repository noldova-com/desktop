/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { ILayerPressRecord } from "../interfaces/i-layer-press-record.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWindowLayer } from "../interfaces/i-window-layer.js";
import { LayerPress } from "../models/layer-press.js";
import { Resources } from "../resources.js";

export class LayerPresses {
  private readonly layer: IWindowLayer;
  private readonly windowId: number;
  private readonly record: ILayerPressRecord;
  private readonly hasKeyboard: () => boolean;
  private readonly answered: () => void;
  private readonly log: (text: string) => void;
  private readonly asked: Map<LayerPress, NodeJS.Timeout> = new Map<LayerPress, NodeJS.Timeout>();
  private held: readonly LayerPress[] = [];

  public hasPassedLast: boolean = false;
  public releasedAt: number = 0;

  public constructor(layer: IWindowLayer, windowId: number, record: ILayerPressRecord, hasKeyboard: () => boolean, answered: () => void, log: (text: string) => void) {
    this.layer = layer;
    this.windowId = windowId;
    this.record = record;
    this.hasKeyboard = hasKeyboard;
    this.answered = answered;
    this.log = log;
  }

  public get isOpen(): boolean {
    return this.held.length > 0 || this.asked.size > 0;
  }

  public note(input: IWebViewPointerEvent): void {
    const type = Resources.heldMouseTypes.find(t => t === input.type);
    const button = Resources.mouseButtons.find(t => t === input.button);
    if (type === Resources.mouseDownType) {
      if (!Object.isUndefined(button))
        this.start(input, button);
    }
    else if (input.button === Resources.noMouseButton) {
      if (!Object.isUndefined(type))
        for (const lost of this.held)
          this.end(lost, input);
    }
    else if (type === Resources.mouseMoveType) {
      const press = this.held.at(-1);
      press?.add(this.read(input, type, press.down.button), this.keys);
    }
    else if (type === Resources.mouseUpType) {
      const press = this.held.find(t => t.down.button === button);
      if (!Object.isUndefined(press))
        this.end(press, input);
      this.hasPassedLast = press?.isPassed === true;
      this.releasedAt = Date.now();
    }
  }

  public forget(): void {
    if (this.asked.size === 0)
      return;
    for (const limit of this.asked.values())
      clearTimeout(limit);
    this.asked.clear();
    this.layer.forgetPresses();
  }

  private start(input: IWebViewPointerEvent, button: IWebViewMouseEvent["button"]): void {
    const lost = this.held.find(t => t.down.button === button);
    if (!Object.isUndefined(lost))
      this.end(lost, input);
    const under = this.hasKeyboard() ? null : this.layer.findUnder(input.x, input.y);
    const until = this.record.now() + Resources.pressOrderMilliseconds;
    const press = new LayerPress({ ...this.read(input, Resources.mouseDownType, button), modifiers: this.heldButtons(button) }, this.keys, under,
      t => this.record.notePassedPress(this.windowId, t));
    this.held = [...this.held, press];
    this.asked.set(press, setTimeout(() => this.expire(press), Resources.pressOrderMilliseconds));
    this.layer.readPressAsync(press.down).then(t => {
      if (this.record.now() < until)
        this.settle(press, LayerPresses.readKeys(t));
      else
        this.expire(press);
    }).catch((error: unknown) => {
      if (this.asked.has(press))
        this.log(Resources.formatLayerPressInvalid(this.windowId, String(error)));
      this.settle(press, null);
    });
  }

  private end(press: LayerPress, input: IWebViewPointerEvent): void {
    this.held = this.held.filter(t => t !== press);
    press.add(this.read(input, Resources.mouseUpType, press.down.button), this.keys);
  }

  private expire(press: LayerPress): void {
    if (this.asked.has(press))
      this.layer.forgetPresses();
    this.settle(press, null);
  }

  private settle(press: LayerPress, keys: IWebViewMouseEvent["modifiers"] | null): void {
    const limit = this.asked.get(press);
    if (Object.isUndefined(limit))
      return;
    clearTimeout(limit);
    this.asked.delete(press);
    if (!Object.isNull(keys) && ![...this.asked.keys()].some(t => t.isLike(press)))
      press.passTo(this.layer.findUnder(press.down.x, press.down.y), keys);
    this.answered();
  }

  private read(input: IWebViewPointerEvent, type: IWebViewMouseEvent["type"], button: IWebViewMouseEvent["button"]): IWebViewMouseEvent {
    const { x, y, globalX = x, globalY = y, clickCount = 0 } = input;
    return { type, x, y, globalX, globalY, button, clickCount, modifiers: this.heldButtons() };
  }

  private heldButtons(...pressed: readonly IWebViewMouseEvent["button"][]): IWebViewMouseEvent["modifiers"] {
    return [...this.held.map(t => t.down.button), ...pressed].map(t => Resources.heldButtonModifiers[t]);
  }

  private get keys(): IWebViewMouseEvent["modifiers"] {
    return this.record.keysOf(this.windowId);
  }

  private static readKeys(answer: unknown): IWebViewMouseEvent["modifiers"] | null {
    const json = JsonReader.fromValue(answer);
    const names = json.readStringArray(Resources.modifiersField);
    return json.readBoolean(Resources.isEmptyField) ? Resources.mouseModifiers.filter(t => names.includes(t)) : null;
  }
}
