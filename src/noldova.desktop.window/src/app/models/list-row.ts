/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class ListRow {
  public readonly key: number;
  public readonly text: string;

  public constructor(key: number, text: string) {
    this.key = key;
    this.text = text;
  }

  public static follow(rows: readonly ListRow[], items: readonly string[], known: readonly (readonly ListRow[])[] = []): readonly ListRow[] {
    if (ListRow.areSame(rows, items))
      return rows;
    const own = [...known].reverse().find(t => ListRow.areSame(t, items) && rows.every(u => ListRow.has(t, u) || t.every(v => v.text !== u.text || ListRow.has(rows, v))));
    if (!Object.isUndefined(own))
      return own;
    const kept = ListRow.match(rows, items);
    const next = Math.max(-1, ...[rows, ...known].flatMap(t => t.map(u => u.key))) + 1;
    return items.map((t, index) => kept.get(index) ?? new ListRow(next + index, t));
  }

  private static has(rows: readonly ListRow[], row: ListRow): boolean {
    return rows.some(t => t.key === row.key);
  }

  private static areSame(rows: readonly ListRow[], items: readonly string[]): boolean {
    return rows.length === items.length && rows.every((t, index) => t.text === items[index]);
  }

  private static match(rows: readonly ListRow[], items: readonly string[]): ReadonlyMap<number, ListRow> {
    const lengths = ListRow.measure(rows, items);
    const kept = new Map<number, ListRow>();
    const left = new Set(rows);
    let start = 0;
    for (const [index, row] of rows.entries()) {
      const place = items.indexOf(row.text, start);
      if (place < 0 || ListRow.lengthAt(lengths, index + 1, start) > ListRow.lengthAt(lengths, index + 1, place + 1) + 1)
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
        line[item] = rows[index]?.text === items[item] ? ListRow.lengthAt(lengths, index + 1, item + 1) + 1
          : Math.max(ListRow.lengthAt(lengths, index + 1, item), ListRow.lengthAt(lengths, index, item + 1));
    return lengths;
  }

  private static lengthAt(lengths: readonly (readonly number[])[], row: number, item: number): number {
    return lengths[row]?.[item] ?? 0;
  }
}
