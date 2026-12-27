/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class CountedWheelTurn {
  public readonly time: number;
  public readonly down: number;
  public readonly step: number;

  public constructor(time: number, down: number, step: number) {
    this.time = time;
    this.down = down;
    this.step = step;
  }
}
