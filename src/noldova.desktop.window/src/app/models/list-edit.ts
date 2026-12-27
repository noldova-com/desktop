/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

import type { ListItem } from "./list-item.js";

export class ListEdit {
  public readonly item: ListItem | null;
  public readonly text: string;
  public readonly message: string | null;

  public constructor(item: ListItem | null, text: string, message: string | null = null) {
    this.item = item;
    this.text = text;
    this.message = message;
  }

  public follow(items: readonly string[]): ListEdit | null {
    const item = this.item?.follow(items) ?? null;
    return Object.isNull(this.item) || !Object.isNull(item) ? new ListEdit(item, this.text, this.message) : null;
  }
}
