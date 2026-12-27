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
    expect(keysAfter(["a", "b"], ["x", "a", "b", "y"])).toEqual([2, 3, 4, 5]);
    expect(keysAfter(["a", "a"], ["a"])).toEqual([0]);
    expect(keysAfter(["a"], [])).toEqual([]);
  });

  it("drops the removed row among equal ones, and only when the rest are the items", () => {
    const rows = ListRow.follow([], ["a", "a", "b"]);

    expect(ListRow.follow(rows, ["a", "b"], 0).map(t => t.key)).toEqual([1, 2]);
    expect(ListRow.follow(rows, ["a", "x"], 0).map(t => t.key)).toEqual([0, 4]);
  });

  it("keeps the rows of a list that is as long as before, with their new texts", () => {
    expect(ListRow.follow(ListRow.follow([], ["a", "b"]), ["a", "c"]).map(t => [t.key, t.text])).toEqual([[0, "a"], [1, "c"]]);
  });
});
