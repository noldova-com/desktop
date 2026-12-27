/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewWheelTurn } from "../interfaces/i-web-view-wheel-turn.js";
import { Resources } from "../resources.js";

export class WebViewWheelSteps {
  private isNotched: boolean = false;
  private scale: number = 1;
  private way: number = 0;
  private rest: number = 0;

  public count(turn: IWebViewWheelTurn, zoom: number): number {
    if (turn.isNew)
      this.start(turn, zoom);
    this.isNotched &&= this.isWhole(turn);
    const way = Math.sign(turn.down);
    if (this.isNotched)
      return -way;
    if (way !== this.way && way * this.rest > 0)
      this.rest = 0;
    this.way = way;
    this.rest += Math.round(turn.down * turn.ratio / this.scale);
    const steps = Math.round(Math.abs(this.rest) / Resources.wheelZoomDistance);
    this.rest -= way * steps * Resources.wheelZoomDistance;
    return steps === 0 ? 0 : -way;
  }

  private start(turn: IWebViewWheelTurn, zoom: number): void {
    this.scale = turn.ratio / zoom;
    this.isNotched = true;
  }

  private isWhole(turn: IWebViewWheelTurn): boolean {
    const notches = Math.abs(turn.notches) * turn.ratio / this.scale;
    return notches > Resources.wheelNotchDrift && Math.abs(notches - Math.round(notches)) < Resources.wheelNotchDrift;
  }
}
