/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class RecordedWheelTurn {
  public readonly time: number;
  public readonly down: number;
  public readonly hasCmd: boolean;
  public readonly isFree: boolean;

  public constructor(time: number, down: number, hasCmd: boolean, isFree: boolean) {
    this.time = time;
    this.down = down;
    this.hasCmd = hasCmd;
    this.isFree = isFree;
  }
}
