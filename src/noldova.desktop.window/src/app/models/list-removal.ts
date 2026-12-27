/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { ListRow } from "./list-row.js";

export class ListRemoval {
  private readonly items: readonly string[];

  public readonly row: ListRow;
  public readonly index: number;
  public readonly focused: Element | null;

  public constructor(row: ListRow, index: number, items: readonly string[], focused: Element | null) {
    this.row = row;
    this.index = index;
    this.items = items;
    this.focused = focused;
  }

  public isShownBy(rows: readonly ListRow[]): boolean {
    return rows.length === this.items.length && rows.every((t, index) => t.item.text === this.items[index]);
  }
}
