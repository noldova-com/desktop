/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ScrollPosition {
  public readonly x: number;
  public readonly y: number;

  public constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  public get isTop(): boolean {
    return this.x === 0 && this.y === 0;
  }

  public equals(other: ScrollPosition): boolean {
    return this.x === other.x && this.y === other.y;
  }
}
