/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { ListItems } from "../../../src/app/models/list-items.js";
import { ListRows } from "../../../src/app/models/list-rows.js";

describe("ListRows", () => {
  const follow = (rows: ListRows, shown: readonly string[], stored: readonly string[] | null = null): ListRows => rows.follow(new ListItems(shown, stored));
  const keysOf = (rows: ListRows): readonly number[] => rows.shown.map(t => t.key);
  const keysAfter = (before: readonly string[], after: readonly string[]): readonly number[] => {
    const rows = follow(ListRows.empty, before);
    const keys = keysOf(rows);
    return keysOf(follow(rows, after)).map(t => keys.indexOf(t));
  };

  it("keeps each item's row where it is, before and after items that come or go, and gives a new one its own", () => {
    expect(follow(ListRows.empty, ["a", "b"]).shown.map(t => t.text)).toEqual(["a", "b"]);
    expect(new Set(keysOf(follow(follow(ListRows.empty, ["a", "b"]), ["x", "a", "b", "y"]))).size).toBe(4);
    expect(keysAfter(["a", "b", "c"], ["a", "c"])).toEqual([0, 2]);
    expect(keysAfter(["a", "c"], ["a", "b", "c"])).toEqual([0, -1, 1]);
    expect(keysAfter(["a", "b"], ["x", "a", "b", "y"])).toEqual([-1, 0, 1, -1]);
    expect(keysAfter(["a", "a"], ["a"])).toEqual([0]);
    expect(keysAfter(["a"], [])).toEqual([]);
  });

  it("keeps an item's row wherever it stands among items that come and go on both sides, and gives a replaced one another", () => {
    expect(keysAfter(["b", "c"], ["a", "b"])).toEqual([-1, 0]);
    expect(keysAfter(["b"], ["a", "b", "c"])).toEqual([-1, 0, -1]);
    expect(keysAfter(["x", "b", "a", "b", "y"], ["a", "b"])).toEqual([2, 3]);
    expect(keysAfter(["a", "b", "c"], ["c", "a", "b"])).toEqual([2, 0, 1]);
    expect(keysAfter(["b", "a"], ["a", "b", "b"])).toEqual([1, 0, -1]);
    expect(keysAfter(["a", "b"], ["a", "c"])).toEqual([0, -1]);
  });

  it("goes back to the rows of what is stored when waiting changes fail, wherever the first of them stood", () => {
    const [a, b, c] = keysOf(follow(ListRows.empty, ["a", "b", "b"]));
    const removed = follow(follow(ListRows.empty, ["a", "b", "b"]).remove(b ?? -1), ["a", "b"], ["a", "b", "b"]);
    const edited = follow(removed.replace(a ?? -1, "x"), ["x", "b"], ["a", "b", "b"]);

    expect([keysOf(removed), keysOf(edited)]).toEqual([[a, c], [a, c]]);
    expect(keysOf(follow(edited, ["a", "b", "b"]))).toEqual([a, b, c]);
    expect(keysOf(follow(follow(edited, ["x", "b"], ["a", "b"]), ["a", "b"]))).toEqual([a, c]);
  });

  it("matches by the items once the changes are saved, also when the list becomes what it was before them", () => {
    const start = follow(ListRows.empty, ["a", "b"]);
    const [a, b] = keysOf(start);
    const first = follow(start.replace(b ?? -1, "c"), ["a", "c"], ["a", "b"]);
    const second = follow(first.replace(a ?? -1, "b"), ["b", "c"], ["a", "b"]);
    const saved = follow(follow(second, ["b", "c"], ["a", "c"]), ["b", "c"], ["b", "c"]);

    for (const reset of [follow(follow(saved, ["b", "c"]), ["a", "b"]), follow(follow(saved, ["b", "c"], ["a", "b"]), ["a", "b"])]) {
      expect(keysOf(reset)[1]).toBe(a);
      expect([a, b]).not.toContain(keysOf(reset)[0]);
    }
  });

  it("keeps the row of an added item once it is saved, and of the items a change from elsewhere brought", () => {
    const start = follow(ListRows.empty, ["a"]);
    const added = follow(start.add("b"), ["a", "b"], ["a"]);
    const brought = follow(added, ["b", "c"], ["a"]);

    expect(keysOf(follow(follow(added, ["a", "b"], ["a", "b"]), ["x", "a", "b"])).slice(1)).toEqual(keysOf(added));
    expect(keysOf(follow(follow(brought, ["b"], ["b", "c"]), ["b", "c"]))).toEqual(keysOf(brought));
    expect(keysOf(follow(follow(ListRows.empty, ["b"], ["a", "b"]), ["a", "b"]))).toEqual([0, 1]);
  });

  it("adds an item after a long series of removals", () => {
    const texts = Array.from({ length: 1_000 }, (_, index) => `item ${index}`);
    let rows = follow(ListRows.empty, texts);
    for (let count = 1; count <= 200; count++)
      rows = follow(rows.remove(rows.shown[0]?.key ?? -1), texts.slice(count), texts);
    const left = follow(rows, texts.slice(200));
    const added = follow(left.add("new"), [...texts.slice(200), "new"]);

    expect(keysOf(left)).toEqual(Array.from({ length: 800 }, (_, index) => index + 200));
    expect([added.shown.length, new Set(keysOf(added)).size, added.shown.at(-1)?.text]).toEqual([801, 801, "new"]);
  });
});
