/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import { Resources } from "../resources.js";

export class WebViewMouseCommand {
  private readonly event: IWebViewMouseEvent;
  private readonly zoom: number;

  public constructor(event: IWebViewMouseEvent, zoom: number) {
    this.event = event;
    this.zoom = zoom;
  }

  public toParams(): JsonObject {
    const { type, button, clickCount, modifiers } = this.event;
    const isDown = type === Resources.mouseDownType || modifiers.includes(Resources.heldButtonModifiers[button]);
    return {
      [Resources.typeField]: Resources.mouseCommandTypes[type],
      [Resources.xField]: this.event.x / this.zoom,
      [Resources.yField]: this.event.y / this.zoom,
      [Resources.buttonField]: button,
      [Resources.buttonsField]: isDown ? Resources.mouseButtonBits[button] : 0,
      [Resources.clickCountField]: clickCount,
      [Resources.modifiersField]: Array.from(Resources.mouseModifierBits, ([t, bit]) => modifiers.includes(t) ? bit : 0).reduce((bits, t) => bits | t, 0)
    };
  }
}
