/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ButtonRowGeometry {
  public readonly tops: readonly number[];
  public readonly heights: readonly number[];
  public readonly gaps: readonly number[];

  public constructor(tops: readonly number[], heights: readonly number[], gaps: readonly number[]) {
    this.tops = tops;
    this.heights = heights;
    this.gaps = gaps;
  }
}
