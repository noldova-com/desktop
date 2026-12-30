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
import { LayerPressStep } from "./layer-press-step.js";
import { WebViewPoint } from "./web-view-point.js";

export class LayerPress {
  private readonly under: ILayerPressTarget | null;
  private readonly first: LayerPressStep;
  private readonly passed: (event: IWebViewMouseEvent) => void;
  private steps: readonly LayerPressStep[];
  private target: ILayerPressTarget | null = null;
  private keys: IWebViewMouseEvent["modifiers"] = [];

  public readonly down: IWebViewMouseEvent;

  public constructor(down: IWebViewMouseEvent, heardKeys: IWebViewMouseEvent["modifiers"], under: ILayerPressTarget | null, passed: (event: IWebViewMouseEvent) => void) {
    this.down = down;
    this.under = under;
    this.passed = passed;
    this.first = new LayerPressStep(down, heardKeys);
    this.steps = [this.first];
  }

  public get isPassed(): boolean {
    return !Object.isNull(this.target);
  }

  public isLike(other: LayerPress): boolean {
    const { x, y, button, clickCount } = this.down;
    return other.down.button === button && other.down.clickCount === clickCount && new WebViewPoint(x, y).isAt(other.down);
  }

  public add(event: IWebViewMouseEvent, heardKeys: IWebViewMouseEvent["modifiers"]): void {
    const step = new LayerPressStep(event, heardKeys);
    if (Object.isNull(this.target))
      this.steps = [...this.steps, step];
    else
      this.send(this.target, step);
  }

  public passTo(target: ILayerPressTarget | null, keys: IWebViewMouseEvent["modifiers"]): void {
    if (Object.isNull(target) || Object.isNull(this.under) || !target.isSameAs(this.under))
      return;
    this.target = target;
    this.keys = keys;
    target.focus();
    for (const step of this.steps)
      this.send(target, step);
    this.steps = [];
  }

  private send(target: ILayerPressTarget, step: LayerPressStep): void {
    const event = step.toEvent(this.down.button, step.hasHeardNoKeySince(this.first) ? this.keys : null);
    target.sendMouse(event);
    if (target.isPage)
      this.passed(event);
  }
}
