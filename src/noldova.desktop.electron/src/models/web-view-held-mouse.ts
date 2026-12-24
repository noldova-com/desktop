/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { Resources } from "../resources.js";
import type { WebViewPlace } from "./web-view-place.js";

export class WebViewHeldMouse {
  private readonly onScreen: IWebViewMouseEvent;
  private readonly inPage: IWebViewPointerEvent;
  private readonly isHovering: boolean;
  private readonly press: WebViewHeldMouse | null;
  private isOwnDropped: boolean = false;

  public readonly view: IWebViewPressTarget;

  public constructor(view: IWebViewPressTarget, onScreen: IWebViewMouseEvent, inPage: IWebViewPointerEvent, isHovering: boolean, press: WebViewHeldMouse | null) {
    this.view = view;
    this.onScreen = onScreen;
    this.inPage = inPage;
    this.isHovering = isHovering;
    this.press = press;
  }

  public get keys(): IWebViewMouseEvent["modifiers"] {
    return this.onScreen.modifiers;
  }

  public get isDropped(): boolean {
    return this.isOwnDropped || this.press?.isDropped === true;
  }

  public drop(): void {
    this.isOwnDropped = true;
  }

  public presses(view: IWebViewPressTarget, button: string | undefined): boolean {
    return this.view === view && this.onScreen.type === Resources.mouseDownType && this.onScreen.button === button;
  }

  public isWhereItWas(input: IWebViewPointerEvent): boolean {
    return Math.max(Math.abs(input.x - this.inPage.x), Math.abs(input.y - this.inPage.y)) <= Resources.pointTolerance;
  }

  public toEvent(place: WebViewPlace, keys: IWebViewMouseEvent["modifiers"]): IWebViewMouseEvent {
    const { type, x, y, button, clickCount } = this.onScreen;
    const isDragging = type === Resources.mouseMoveType && !this.isHovering;
    return { type, x: x - place.x, y: y - place.y, button, clickCount, modifiers: isDragging ? [...keys, Resources.heldButtonModifiers[button]] : keys };
  }
}
