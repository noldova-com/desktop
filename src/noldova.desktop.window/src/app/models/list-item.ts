/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

export class ListItem {
  public readonly text: string;
  public readonly index: number;

  public constructor(text: string, index: number) {
    this.text = text;
    this.index = index;
  }

  public follow(items: readonly string[]): ListItem | null {
    let nearest: ListItem | null = null;
    for (const [index, text] of items.entries())
      if (text === this.text && (Object.isNull(nearest) || Math.abs(index - this.index) < Math.abs(nearest.index - this.index)))
        nearest = new ListItem(text, index);
    return nearest;
  }
}
