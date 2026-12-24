/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { Resources } from "../resources.js";
import type { WebViewPlace } from "./web-view-place.js";

export class WebViewHeldMouse {
  private readonly type: IWebViewMouseEvent["type"];
  private readonly input: IWebViewPointerEvent;

  public readonly view: IWebViewPressTarget;

  public constructor(view: IWebViewPressTarget, type: IWebViewMouseEvent["type"], input: IWebViewPointerEvent) {
    this.view = view;
    this.type = type;
    this.input = input;
  }

  public toEvent(place: WebViewPlace | undefined, keys: IWebViewMouseEvent["modifiers"]): IWebViewMouseEvent {
    const { globalX, globalY, clickCount = 0 } = this.input;
    const button = Resources.mouseButtons.find(t => t === this.input.button);
    const isPlaced = !Object.isUndefined(place) && !Object.isUndefined(globalX) && !Object.isUndefined(globalY);
    return {
      type: this.type,
      x: isPlaced ? globalX - place.x : this.input.x,
      y: isPlaced ? globalY - place.y : this.input.y,
      button: button ?? Resources.mainMouseButton,
      clickCount,
      modifiers: Object.isUndefined(button) || this.type !== Resources.mouseMoveType ? keys : [...keys, Resources.heldButtonModifiers[button]]
    };
  }
}
