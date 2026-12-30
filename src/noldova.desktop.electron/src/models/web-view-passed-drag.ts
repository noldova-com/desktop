/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPassedMove } from "../interfaces/i-web-view-passed-move.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { WebViewPoint } from "./web-view-point.js";
import { WebViewRelayedPress } from "./web-view-relayed-press.js";
import type { WebViewWindowPress } from "./web-view-window-press.js";

export class WebViewPassedDrag {
  private moves: readonly IWebViewMouseEvent[] = [];
  private relayed: WebViewRelayedPress | null = null;
  private hasEnded: boolean = false;

  public readonly press: WebViewWindowPress;

  public constructor(press: WebViewWindowPress) {
    this.press = press;
  }

  public get isBound(): boolean {
    return !Object.isNull(this.relayed);
  }

  public get isOver(): boolean {
    return this.hasEnded;
  }

  public get hasMoves(): boolean {
    return this.moves.length > 0;
  }

  public isIn(view: IWebViewPressTarget): boolean {
    return this.relayed?.view === view;
  }

  public hasBegun(button: string | undefined): boolean {
    return this.isBound && this.press.presses(button);
  }

  public awaits(event: IWebViewMouseEvent): boolean {
    return !this.isBound && this.press.isRelayedBy(event);
  }

  public begin(view: IWebViewPressTarget, event: IWebViewMouseEvent): void {
    this.relayed = new WebViewRelayedPress(view, event, this.press);
  }

  public drop(view: IWebViewPressTarget): void {
    this.press.drop(view);
  }

  public note(event: IWebViewMouseEvent, isMove: boolean): void {
    if (this.hasEnded)
      return;
    if (isMove)
      this.moves = [...this.moves, event];
    else
      this.hasEnded = this.press.presses(event.button);
  }

  public take(view: IWebViewPressTarget, event: IWebViewMouseEvent): IWebViewPassedMove | null {
    const relayed = this.relayed;
    const at = this.moves.findIndex(t => WebViewPassedDrag.placeOnScreen(t).isOnScreenAt(event));
    const move = this.moves[at];
    if (relayed?.view !== view || relayed.isDropped || Object.isUndefined(move))
      return null;
    this.moves = this.moves.slice(at + 1);
    const { x, y } = WebViewPassedDrag.placeOnScreen(move);
    const onScreen = { ...move, button: event.button, x, y, globalX: x, globalY: y };
    return { onScreen, inPage: { ...onScreen, x: x - relayed.place.x, y: y - relayed.place.y } };
  }

  private static placeOnScreen(move: IWebViewMouseEvent): WebViewPoint {
    return new WebViewPoint(move.globalX ?? move.x, move.globalY ?? move.y);
  }
}
