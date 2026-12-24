/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import { WebViewPlace } from "./web-view-place.js";

export class WebViewWindowPress {
  private readonly input: IWebViewPointerEvent;

  public readonly keys: IWebViewMouseEvent["modifiers"];

  public constructor(input: IWebViewPointerEvent, keys: IWebViewMouseEvent["modifiers"]) {
    this.input = input;
    this.keys = keys;
  }

  public takes(event: IWebViewMouseEvent): boolean {
    return this.input.type === event.type && this.input.button === event.button;
  }

  public placeOf(contentsId: number | null, event: IWebViewMouseEvent): WebViewPlace {
    return new WebViewPlace(contentsId, this.screenX - event.x, this.screenY - event.y);
  }

  public onScreen(place: WebViewPlace): WebViewPlace {
    return new WebViewPlace(place.contentsId, this.screenX - this.input.x + place.x, this.screenY - this.input.y + place.y);
  }

  private get screenX(): number {
    return this.input.globalX ?? this.input.x;
  }

  private get screenY(): number {
    return this.input.globalY ?? this.input.y;
  }
}
