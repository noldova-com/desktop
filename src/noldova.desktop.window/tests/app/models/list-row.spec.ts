/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { ListRow } from "../../../src/app/models/list-row";

describe("ListRow", () => {
  const keysAfter = (before: readonly string[], after: readonly string[]): readonly number[] => ListRow.follow(ListRow.follow([], before), after).map(t => t.key);

  it("keeps each item's row where it is, before and after items that come or go, and gives a new one its own", () => {
    expect(ListRow.follow([], ["a", "b"]).map(t => [t.key, t.text])).toEqual([[0, "a"], [1, "b"]]);
    expect(keysAfter(["a", "b", "c"], ["a", "c"])).toEqual([0, 2]);
    expect(keysAfter(["a", "c"], ["a", "b", "c"])).toEqual([0, 3, 1]);
    expect(keysAfter(["a", "b"], ["x", "a", "b", "y"])).toEqual([2, 0, 1, 5]);
    expect(keysAfter(["a", "a"], ["a"])).toEqual([0]);
    expect(keysAfter(["a"], [])).toEqual([]);
  });

  it("keeps an item's row wherever it stands among items that come and go on both sides, and gives a replaced one another", () => {
    expect(keysAfter(["b", "c"], ["a", "b"])).toEqual([2, 0]);
    expect(keysAfter(["b"], ["a", "b", "c"])).toEqual([1, 0, 3]);
    expect(keysAfter(["x", "b", "a", "b", "y"], ["a", "b"])).toEqual([2, 3]);
    expect(keysAfter(["a", "b", "c"], ["c", "a", "b"])).toEqual([2, 0, 1]);
    expect(keysAfter(["b", "a"], ["a", "b", "b"])).toEqual([1, 0, 4]);
    expect(keysAfter(["a", "b"], ["a", "c"])).toEqual([0, 3]);
  });

  it("takes the rows it knows from an own change and from before it, unless a row of now would lose its item", () => {
    const before = ListRow.follow([], ["a", "a", "b"]);
    const after = before.slice(1);

    expect(ListRow.follow(before, ["a", "b"], [before, after])).toBe(after);
    expect(ListRow.follow(after, ["a", "a", "b"], [before, after])).toBe(before);
    expect(ListRow.follow([new ListRow(7, "b")], ["a", "b"], [before, after]).map(t => t.key)).toEqual([8, 7]);
    expect(ListRow.follow([], ["c"], [before, after]).map(t => t.key)).toEqual([3]);
  });
});
