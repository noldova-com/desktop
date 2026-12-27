/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { Resources } from "../../resources.js";
import type { ListEdit } from "./list-edit.js";
import { ListItem } from "./list-item.js";

export class ListRow {
  public readonly key: string;
  public readonly item: ListItem;

  private constructor(key: string, item: ListItem) {
    this.key = key;
    this.item = item;
  }

  public static list(items: readonly string[], edited: ListEdit | null): readonly ListRow[] {
    const counts = new Map<string, number>();
    const rows: ListRow[] = [];
    for (const [index, text] of [...items.entries()].reverse()) {
      const item = new ListItem(text, index);
      if (index === edited?.item?.index) {
        rows.unshift(new ListRow(Resources.formatSettingListEditedRowKey(edited.session), item));
        continue;
      }
      const count = (counts.get(text) ?? 0) + 1;
      counts.set(text, count);
      rows.unshift(new ListRow(Resources.formatSettingListRowKey(text, count), item));
    }
    return rows;
  }
}
