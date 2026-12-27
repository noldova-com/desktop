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

  public static follow(rows: readonly ListRow[], items: readonly string[], removed: number | null = null): readonly ListRow[] {
    const rest = rows.filter(t => t.key !== removed);
    if (rest.length === items.length && rest.every((t, index) => t.text === items[index]))
      return rest;
    const shorter = Math.min(rows.length, items.length);
    let start = 0;
    while (start < shorter && rows[start]?.text === items[start])
      start++;
    let end = 0;
    while (end < shorter - start && rows.at(-1 - end)?.text === items.at(-1 - end))
      end++;
    const isSameLength = rows.length === items.length;
    const next = Math.max(-1, ...rows.map(t => t.key)) + 1;
    const known = items.map((_t, index) => isSameLength || index < start ? rows[index] : index >= items.length - end ? rows[index + rows.length - items.length] : undefined);
    return items.map((t, index) => new ListRow(known[index]?.key ?? next + index, t));
  }
}
