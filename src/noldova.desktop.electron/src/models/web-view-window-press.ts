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
import type { WebViewHeldMouse } from "./web-view-held-mouse.js";
import { WebViewPlace } from "./web-view-place.js";
import { WebViewPoint } from "./web-view-point.js";

export class WebViewWindowPress implements IWebViewHeldPress {
  private readonly input: IWebViewPointerEvent;
  private readonly followers: Map<IWebViewPressTarget, WebViewHeldMouse> = new Map();
  private readonly droppedIn: Set<IWebViewPressTarget> = new Set();
  private page: IWebViewPressTarget | null = null;

  public readonly keys: IWebViewMouseEvent["modifiers"];

  public constructor(input: IWebViewPointerEvent, keys: IWebViewMouseEvent["modifiers"]) {
    this.input = input;
    this.keys = keys;
  }

  public takes(event: IWebViewMouseEvent): boolean {
    return this.input.type === event.type && this.input.button === event.button;
  }

  public presses(button: string | undefined): boolean {
    return this.input.type === Resources.mouseDownType && this.input.button === button;
  }

  public isRelayedBy(event: IWebViewMouseEvent): boolean {
    return this.takes(event) && !Object.isUndefined(event.globalX) && this.isOnScreenAt(event) && Math.max(1, this.input.clickCount ?? 0) === event.clickCount;
  }

  public follow(held: WebViewHeldMouse): void {
    if (!this.followers.has(held.view))
      this.followers.set(held.view, held);
  }

  public drop(view: IWebViewPressTarget): void {
    if (this.input.type === Resources.mouseDownType && !this.isWithPage(view))
      this.droppedIn.add(view);
  }

  public isDroppedIn(view: IWebViewPressTarget): boolean {
    return this.droppedIn.has(view);
  }

  public isWithPage(view: IWebViewPressTarget): boolean {
    return this.page === view;
  }

  public isOnScreenAt(input: IWebViewPointerEvent): boolean {
    return new WebViewPoint(this.screenX, this.screenY).isOnScreenAt(input);
  }

  public toEvent(event: IWebViewMouseEvent): IWebViewMouseEvent {
    return { ...event, globalX: this.screenX, globalY: this.screenY };
  }

  public isTakenAt(view: IWebViewPressTarget, input: IWebViewPointerEvent): boolean {
    if (this.followers.get(view)?.hasPressAt(input, this.screenX, this.screenY) === false)
      this.drop(view);
    if (this.isDroppedIn(view))
      return false;
    this.page = view;
    return true;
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
