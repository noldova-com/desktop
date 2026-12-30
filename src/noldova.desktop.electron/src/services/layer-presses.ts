/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { ILayerPressTarget } from "../interfaces/i-layer-press-target.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import { LayerPress } from "../models/layer-press.js";
import { Resources } from "../resources.js";

export class LayerPresses {
  private readonly findUnder: (x: number, y: number) => ILayerPressTarget | null;
  private asked: readonly LayerPress[] = [];
  private held: readonly LayerPress[] = [];

  public hasPassedLast: boolean = false;
  public releasedAt: number = 0;

  public constructor(findUnder: (x: number, y: number) => ILayerPressTarget | null) {
    this.findUnder = findUnder;
  }

  public get isHeld(): boolean {
    return this.held.length > 0;
  }

  public note(input: IWebViewPointerEvent): void {
    const type = Resources.heldMouseTypes.find(t => t === input.type);
    const button = Resources.mouseButtons.find(t => t === input.button);
    if (Object.isUndefined(type))
      return;
    const { x, y, globalX = x, globalY = y, clickCount = 0 } = input;
    const event: IWebViewMouseEvent = { type, x, y, globalX, globalY, button: button ?? Resources.mainMouseButton, clickCount, modifiers: [] };
    if (type === Resources.mouseDownType) {
      if (!Object.isUndefined(button))
        this.start(new LayerPress(event));
      return;
    }
    if (input.button === Resources.noMouseButton) {
      for (const lost of this.held)
        lost.add({ ...event, type: Resources.mouseUpType });
      this.held = [];
      return;
    }
    const press = type === Resources.mouseUpType ? this.held.find(t => t.button === button) : this.held.at(-1);
    press?.add(event);
    this.held = this.held.filter(t => t.isHeld);
    if (type === Resources.mouseUpType) {
      this.hasPassedLast = press?.isPassed === true;
      this.releasedAt = Date.now();
    }
  }

  public answer(value: unknown): void {
    const json = JsonReader.fromValue(value);
    const isPassed = json.readBoolean(Resources.isPassedField);
    const names = json.readStringArray(Resources.modifiersField);
    const [press, ...later] = this.asked;
    this.asked = later;
    if (!isPassed || Object.isUndefined(press))
      return;
    const target = this.findUnder(press.x, press.y);
    if (!Object.isNull(target))
      press.passTo(target, Resources.mouseModifiers.filter(t => names.includes(t)));
  }

  private start(press: LayerPress): void {
    this.asked = [...this.asked, press];
    this.held = [...this.held.filter(t => t.button !== press.button), press];
  }
}
