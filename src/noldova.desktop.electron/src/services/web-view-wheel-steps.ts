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
  private size: number = 0;
  private rests: number = 0;
  private distance: number = 0;

  public count(turn: IWebViewWheelTurn, zoom: number): number {
    if (turn.isNew)
      this.start(turn, zoom);
    if (this.isNotched)
      return -Math.sign(turn.down);
    const down = Math.round(turn.down * turn.ratio / this.scale);
    if (down * this.distance < 0)
      this.turnBack();
    this.rests = Math.abs(down) > this.size ? 0 : this.rests + 1;
    this.size = Math.abs(down);
    if (this.rests >= Resources.wheelZoomRests)
      return 0;
    this.distance += down;
    if (Math.abs(this.distance) < Resources.wheelZoomDistance)
      return 0;
    this.distance %= Resources.wheelZoomDistance;
    return -Math.sign(down);
  }

  private start(turn: IWebViewWheelTurn, zoom: number): void {
    this.scale = turn.ratio / zoom;
    const notches = Math.abs(turn.notches) * zoom;
    this.isNotched = notches > Resources.wheelNotchDrift && Math.abs(notches - Math.round(notches)) < Resources.wheelNotchDrift;
    this.turnBack();
  }

  private turnBack(): void {
    this.size = 0;
    this.rests = 0;
    this.distance = 0;
  }
}
