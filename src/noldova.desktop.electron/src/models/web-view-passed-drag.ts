/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import { WebViewPoint } from "./web-view-point.js";
import type { WebViewRelayedPress } from "./web-view-relayed-press.js";

export class WebViewPassedDrag {
  private readonly down: IWebViewMouseEvent;
  private moves: readonly IWebViewMouseEvent[] = [];
  private relayed: WebViewRelayedPress | null = null;

  public constructor(down: IWebViewMouseEvent) {
    this.down = down;
  }

  public presses(button: string | undefined): boolean {
    return this.down.button === button;
  }

  public isIn(view: IWebViewPressTarget): boolean {
    return this.relayed?.view === view;
  }

  public add(move: IWebViewMouseEvent): void {
    this.moves = [...this.moves, move];
  }

  public begin(relayed: WebViewRelayedPress): void {
    if (Object.isNull(this.relayed) && this.presses(relayed.event.button) && relayed.isReportedAt(this.down))
      this.relayed = relayed;
  }

  public take(view: IWebViewPressTarget, event: IWebViewMouseEvent): IWebViewMouseEvent | null {
    const at = this.moves.findIndex(t => WebViewPassedDrag.placeOnScreen(t).isOnScreenAt(event));
    const move = this.moves[at];
    if (this.relayed?.view !== view || Object.isUndefined(move))
      return null;
    this.moves = this.moves.slice(at + 1);
    const { x, y } = WebViewPassedDrag.placeOnScreen(move);
    return { ...move, globalX: x, globalY: y, x: x - this.relayed.place.x, y: y - this.relayed.place.y };
  }

  private static placeOnScreen(move: IWebViewMouseEvent): WebViewPoint {
    return new WebViewPoint(move.globalX ?? move.x, move.globalY ?? move.y);
  }
}
