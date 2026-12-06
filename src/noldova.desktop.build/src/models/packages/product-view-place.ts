/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ProductViewPlace {
  public readonly side: string | null;
  public readonly group: number | null;
  public readonly order: number | null;

  public constructor(side: string | null, group: number | null, order: number | null) {
    this.side = side;
    this.group = group;
    this.order = order;
  }

  public toJson(): Readonly<Record<string, string | number | null>> {
    return { side: this.side, group: this.group, order: this.order };
  }
}
