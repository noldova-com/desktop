/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWindowLayer } from "../interfaces/i-window-layer.js";
import { Resources } from "../resources.js";
import { LayerPresses } from "./layer-presses.js";

export class OpenLayer {
  private readonly layer: IWindowLayer;
  private isLeaving: boolean = false;
  private staysForSecondPress: boolean = false;
  private hiding: NodeJS.Timeout | null = null;

  public readonly presses: LayerPresses;

  public constructor(layer: IWindowLayer) {
    this.layer = layer;
    this.presses = new LayerPresses((x, y) => layer.findUnder(x, y));
    layer.onMouse(t => this.hear(t));
  }

  public show(bounds: Rectangle): void {
    this.stay();
    this.isLeaving = false;
    this.layer.show(bounds);
  }

  public leave(hadKeyboard: boolean): void {
    this.isLeaving = true;
    this.staysForSecondPress = !hadKeyboard;
    this.hideInTime();
  }

  public focus(): void {
    this.layer.focus();
  }

  public close(): void {
    this.stay();
    this.isLeaving = false;
    this.layer.close();
  }

  private hear(input: IWebViewPointerEvent): void {
    this.presses.note(input);
    if (!this.isLeaving)
      return;
    if (Object.isNull(this.hiding) || input.type === Resources.mouseDownType)
      this.hideInTime();
    else if (input.type === Resources.mouseLeaveType)
      this.hide();
  }

  private hideInTime(): void {
    this.stay();
    if (this.presses.isHeld)
      return;
    const wait = this.staysForSecondPress ? this.presses.releasedAt + this.layer.secondPressTime - Date.now() : 0;
    if (wait > 0)
      this.hiding = setTimeout(() => this.hide(), wait);
    else
      this.hide();
  }

  private hide(): void {
    this.stay();
    this.isLeaving = false;
    this.layer.hide();
  }

  private stay(): void {
    if (!Object.isNull(this.hiding))
      clearTimeout(this.hiding);
    this.hiding = null;
  }
}
