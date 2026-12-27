/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

import type { ListItems } from "./list-items.js";
import { ListRow } from "./list-row.js";

export class ListRows {
  public static readonly empty: ListRows = new ListRows([], [], [], 0);

  private readonly stored: readonly ListRow[];
  private readonly changes: readonly (readonly ListRow[])[];
  private readonly nextKey: number;

  public readonly shown: readonly ListRow[];

  private constructor(shown: readonly ListRow[], stored: readonly ListRow[], changes: readonly (readonly ListRow[])[], nextKey: number) {
    this.shown = shown;
    this.stored = stored;
    this.changes = changes;
    this.nextKey = nextKey;
  }

  public add(text: string): ListRows {
    return this.change([...this.shown, new ListRow(this.nextKey, text)], this.nextKey + 1);
  }

  public replace(key: number, text: string): ListRows {
    return this.change(this.shown.map(t => t.key === key ? new ListRow(key, text) : t), this.nextKey);
  }

  public remove(key: number): ListRows {
    return this.change(this.shown.filter(t => t.key !== key), this.nextKey);
  }

  public follow(items: ListItems): ListRows {
    const held = this.store(items.stored ?? items.shown);
    const shown = held.show(items.shown, this.changes.at(-1) ?? held.stored);
    return Object.isNull(items.stored) ? new ListRows(shown.shown, shown.shown, [], shown.nextKey) : shown;
  }

  private change(rows: readonly ListRow[], nextKey: number): ListRows {
    return new ListRows(this.shown, this.stored, [...this.changes, rows], nextKey);
  }

  private store(items: readonly string[]): ListRows {
    if (ListRows.areSame(this.stored, items))
      return this;
    const index = this.changes.findIndex(t => ListRows.areSame(t, items));
    return new ListRows(this.shown, this.changes[index] ?? this.match(this.stored, items), this.changes.slice(index + 1), this.nextKey + items.length);
  }

  private show(items: readonly string[], last: readonly ListRow[]): ListRows {
    const known = [this.shown, last, this.stored].find(t => ListRows.areSame(t, items));
    if (!Object.isUndefined(known))
      return new ListRows(known, this.stored, this.changes, this.nextKey);
    const rows = this.match(this.shown.length === 0 ? this.stored : this.shown, items);
    return new ListRows(rows, this.stored, [...this.changes, rows], this.nextKey + items.length);
  }

  private match(rows: readonly ListRow[], items: readonly string[]): readonly ListRow[] {
    const kept = ListRows.keep(rows, items);
    return items.map((t, index) => kept.get(index) ?? new ListRow(this.nextKey + index, t));
  }

  private static areSame(rows: readonly ListRow[], items: readonly string[]): boolean {
    return rows.length === items.length && rows.every((t, index) => t.text === items[index]);
  }

  private static keep(rows: readonly ListRow[], items: readonly string[]): ReadonlyMap<number, ListRow> {
    const lengths = ListRows.measure(rows, items);
    const kept = new Map<number, ListRow>();
    const left = new Set(rows);
    let start = 0;
    for (const [index, row] of rows.entries()) {
      const place = items.indexOf(row.text, start);
      if (place < 0 || ListRows.lengthAt(lengths, index + 1, start) > ListRows.lengthAt(lengths, index + 1, place + 1) + 1)
        continue;
      kept.set(place, row);
      left.delete(row);
      start = place + 1;
    }
    for (const [index, text] of items.entries()) {
      const moved = kept.has(index) ? undefined : [...left].find(t => t.text === text);
      if (Object.isUndefined(moved))
        continue;
      kept.set(index, moved);
      left.delete(moved);
    }
    return kept;
  }

  private static measure(rows: readonly ListRow[], items: readonly string[]): readonly (readonly number[])[] {
    const lengths: number[][] = rows.map(() => []);
    for (const [index, line] of [...lengths.entries()].reverse())
      for (let item = items.length - 1; item >= 0; item--)
        line[item] = rows[index]?.text === items[item] ? ListRows.lengthAt(lengths, index + 1, item + 1) + 1
          : Math.max(ListRows.lengthAt(lengths, index + 1, item), ListRows.lengthAt(lengths, index, item + 1));
    return lengths;
  }

  private static lengthAt(lengths: readonly (readonly number[])[], row: number, item: number): number {
    return lengths[row]?.[item] ?? 0;
  }
}
