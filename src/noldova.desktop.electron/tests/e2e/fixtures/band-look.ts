/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class BandLook {
  public readonly rowHeight: number;
  public readonly itemHeight: number;
  public readonly itemWidth: number;
  public readonly gripWidth: number;

  public constructor(rowHeight: number, itemHeight: number, itemWidth: number, gripWidth: number) {
    this.rowHeight = rowHeight;
    this.itemHeight = itemHeight;
    this.itemWidth = itemWidth;
    this.gripWidth = gripWidth;
  }
}
