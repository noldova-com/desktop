/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { Resources } from "../../resources.js";
import { ListItem } from "./list-item.js";

export class ListRow {
  public readonly key: string;
  public readonly item: ListItem;

  private constructor(key: string, item: ListItem) {
    this.key = key;
    this.item = item;
  }

  public static list(items: readonly string[], edited: ListItem | null): readonly ListRow[] {
    const counts = new Map<string, number>();
    const rows: ListRow[] = [];
    for (const [index, text] of [...items.entries()].reverse()) {
      const count = index === edited?.index ? 0 : (counts.get(text) ?? 0) + 1;
      if (count > 0)
        counts.set(text, count);
      rows.unshift(new ListRow(count > 0 ? Resources.formatSettingListRowKey(text, count) : Resources.settingListEditedRowKey, new ListItem(text, index)));
    }
    return rows;
  }
}
