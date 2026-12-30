/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ILayerPressTarget } from "../interfaces/i-layer-press-target.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import { Resources } from "../resources.js";

export class LayerPress {
  private readonly first: IWebViewMouseEvent;
  private events: readonly IWebViewMouseEvent[];
  private target: ILayerPressTarget | null = null;
  private keys: IWebViewMouseEvent["modifiers"] = [];
  private hasEnded: boolean = false;

  public constructor(first: IWebViewMouseEvent) {
    this.first = first;
    this.events = [first];
  }

  public get isPassed(): boolean {
    return !Object.isNull(this.target);
  }

  public get isHeld(): boolean {
    return !this.hasEnded;
  }

  public get button(): IWebViewMouseEvent["button"] {
    return this.first.button;
  }

  public get x(): number {
    return this.first.x;
  }

  public get y(): number {
    return this.first.y;
  }

  public add(event: IWebViewMouseEvent): void {
    this.hasEnded = event.type === Resources.mouseUpType;
    if (Object.isNull(this.target))
      this.events = [...this.events, event];
    else
      this.send(this.target, event);
  }

  public passTo(target: ILayerPressTarget, keys: IWebViewMouseEvent["modifiers"]): void {
    this.target = target;
    this.keys = keys;
    target.focus();
    for (const event of this.events)
      this.send(target, event);
    this.events = [];
  }

  private send(target: ILayerPressTarget, event: IWebViewMouseEvent): void {
    const held = event.type === Resources.mouseUpType ? [] : [Resources.heldButtonModifiers[this.button]];
    target.sendMouse({ ...event, button: this.button, modifiers: [...this.keys, ...held] });
  }
}
