/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import type { WebViewPlace } from "./web-view-place.js";
import type { WebViewWindowPress } from "./web-view-window-press.js";

export class WebViewRelayedPress {
  public readonly view: IWebViewPressTarget;
  public readonly event: IWebViewMouseEvent;
  public readonly press: WebViewWindowPress;

  public constructor(view: IWebViewPressTarget, event: IWebViewMouseEvent, press: WebViewWindowPress) {
    this.view = view;
    this.event = event;
    this.press = press;
  }

  public get place(): WebViewPlace {
    return this.press.placeOf(this.view.contentsId, this.event);
  }
}
