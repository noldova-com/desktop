/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewHeldPress } from "../interfaces/i-web-view-held-press.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { Resources } from "../resources.js";
import type { WebViewPlace } from "./web-view-place.js";
import { WebViewPoint } from "./web-view-point.js";

export class WebViewHeldMouse implements IWebViewHeldPress {
  private readonly onScreen: IWebViewMouseEvent;
  private readonly isHovering: boolean;
  private readonly passed: IWebViewMouseEvent | null;
  private press: IWebViewHeldPress | null;
  private isOwnDropped: boolean = false;
  private isTaken: boolean = false;

  public readonly view: IWebViewPressTarget;
  public readonly inPage: IWebViewPointerEvent;

  public constructor(view: IWebViewPressTarget, onScreen: IWebViewMouseEvent, inPage: IWebViewPointerEvent, isHovering: boolean, press: IWebViewHeldPress | null,
    passed: IWebViewMouseEvent | null = null) {
    this.view = view;
    this.onScreen = onScreen;
    this.inPage = inPage;
    this.isHovering = isHovering;
    this.press = press;
    this.passed = passed;
  }

  public get isPassed(): boolean {
    return !Object.isNull(this.passed);
  }

  public get keys(): IWebViewMouseEvent["modifiers"] {
    return this.onScreen.modifiers;
  }

  public get isDropped(): boolean {
    return this.isOwnDropped || this.press?.isDroppedIn(this.view) === true;
  }

  public follow(press: IWebViewHeldPress, instead: IWebViewHeldPress): void {
    if (this.press === instead)
      this.press = press;
  }

  public drop(): void {
    if (this.isTaken || this.endsPressOfPage())
      return;
    this.isOwnDropped = true;
    this.press?.drop(this.view);
  }

  public isDroppedIn(): boolean {
    return this.isDropped;
  }

  public isWithPage(): boolean {
    return this.isTaken;
  }

  public presses(view: IWebViewPressTarget, button: string | undefined): boolean {
    return this.view === view && this.onScreen.type === Resources.mouseDownType && this.onScreen.button === button;
  }

  public isLike(event: IWebViewMouseEvent): boolean {
    return this.onScreen.type === event.type && this.onScreen.button === event.button;
  }

  public isReportedAt(input: IWebViewPointerEvent): boolean {
    return new WebViewPoint(this.onScreen.x, this.onScreen.y).isOnScreenAt(input) || new WebViewPoint(this.inPage.x, this.inPage.y).isAt(input);
  }

  public takes(input: IWebViewPointerEvent): boolean {
    if (!new WebViewPoint(this.inPage.x, this.inPage.y).isAt(input))
      this.drop();
    this.isTaken = !this.isDropped;
    return this.isTaken;
  }

  public hasPressAt(input: IWebViewPointerEvent, screenX: number, screenY: number): boolean {
    return new WebViewPoint(screenX - this.onScreen.x + this.inPage.x, screenY - this.onScreen.y + this.inPage.y).isAt(input);
  }

  public toEvent(place: WebViewPlace | undefined, keys: IWebViewMouseEvent["modifiers"]): IWebViewMouseEvent {
    if (!Object.isNull(this.passed))
      return this.passed;
    const { type, button, clickCount } = this.onScreen;
    const isDragging = type === Resources.mouseMoveType && !this.isHovering;
    const x = Object.isUndefined(place) ? this.inPage.x : this.onScreen.x - place.x;
    const y = Object.isUndefined(place) ? this.inPage.y : this.onScreen.y - place.y;
    return { type, x, y, globalX: this.onScreen.x, globalY: this.onScreen.y, button, clickCount, modifiers: isDragging ? [...keys, Resources.heldButtonModifiers[button]] : keys };
  }

  private endsPressOfPage(): boolean {
    return this.onScreen.type === Resources.mouseUpType && (Object.isNull(this.press) || this.press.isWithPage(this.view));
  }
}
