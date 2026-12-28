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
  private heard: number = 0;
  private way: number = 0;
  private size: number = 0;
  private rest: number = 0;
  private isRising: boolean = false;
  private isTurning: boolean = false;
  private isOwed: boolean = false;

  public count(turn: IWebViewWheelTurn, zoom: number): number {
    if (turn.isNew)
      this.start(turn, zoom);
    this.isNotched &&= this.isWhole(turn);
    const way = Math.sign(turn.down);
    const distance = Math.round(Math.abs(turn.down) * turn.ratio / this.scale);
    const pause = turn.time - this.time;
    const hasWaited = turn.time <= this.heard;
    const isBack = way === -this.way;
    const isFresh = turn.isNew || this.isOwed || !hasWaited && pause > Resources.wheelNotchPause;
    const isWaiting = !this.isNotched && isBack && !this.isTurning && distance < Resources.wheelNotchRise;
    const size = hasWaited && !isFresh ? distance / Math.max(1, Math.round(pause / Resources.wheelFrameTime)) : distance;
    const isNotch = !isWaiting && (this.isNotched || isFresh || isBack !== this.isTurning || this.hasRisen(size));
    this.isOwed = isWaiting && isFresh;
    if (!isWaiting) {
      this.isRising = isFresh || isBack !== this.isTurning || size > this.size;
      this.size = size;
    }
    this.isTurning = isWaiting;
    this.time = turn.time;
    this.heard = turn.heard;
    this.way = way;
    this.rest = isNotch || isWaiting ? 0 : this.rest + distance;
    if (!isNotch && this.rest < Resources.wheelZoomDistance)
      return 0;
    this.rest %= Resources.wheelZoomDistance;
    return -way;
  }

  private start(turn: IWebViewWheelTurn, zoom: number): void {
    this.scale = turn.ratio / zoom;
    this.isNotched = true;
  }

  private hasRisen(size: number): boolean {
    return !this.isRising && size >= this.size * Resources.wheelNotchGrowth && size >= this.size + Resources.wheelNotchRise;
  }

  private isWhole(turn: IWebViewWheelTurn): boolean {
    const notches = Math.abs(turn.notches) * turn.ratio / this.scale;
    return notches > Resources.wheelNotchDrift && Math.abs(notches - Math.round(notches)) < Resources.wheelNotchDrift;
  }
}
