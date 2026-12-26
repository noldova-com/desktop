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
  private time: number = 0;
  private interval: number = Infinity;
  private size: number = 0;
  private rests: number = 0;
  private distance: number = 0;

  public count(turn: IWebViewWheelTurn, zoom: number): number {
    if (turn.isNew)
      this.start(turn, zoom);
    const turns = this.countTurns(turn.time);
    this.isNotched &&= this.isWhole(turn);
    if (this.isNotched)
      return -Math.sign(turn.down);
    const down = Math.round(turn.down * turn.ratio / this.scale);
    if (down * this.distance < 0)
      this.turnBack();
    const size = Math.round(Math.abs(down) / turns);
    if (size > this.size)
      this.rests = 0;
    else if (size < this.size)
      this.rests += 1;
    this.size = size;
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
    this.isNotched = true;
    this.time = turn.time;
    this.interval = Infinity;
    this.turnBack();
  }

  private countTurns(time: number): number {
    const gap = Math.max(time - this.time, Resources.wheelTurnInterval);
    if (time > this.time)
      this.interval = Math.min(this.interval, gap);
    this.time = time;
    return Math.max(1, Math.round(gap / this.interval));
  }

  private turnBack(): void {
    this.size = 0;
    this.rests = 0;
    this.distance = 0;
  }

  private isWhole(turn: IWebViewWheelTurn): boolean {
    const notches = Math.abs(turn.notches) * turn.ratio / this.scale;
    return notches > Resources.wheelNotchDrift && Math.abs(notches - Math.round(notches)) < Resources.wheelNotchDrift;
  }
}
