/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import { TabSetColor } from "../../../../src/app/enums/tab-set-color";
import { TabSet } from "../../../../src/app/models/layout/tab-set";
import { LayoutFixture } from "../../../fixtures/layout.fixture";

describe("TabSet", () => {
  const { plan, todo } = LayoutFixture;
  const set = new TabSet("trip", "Trip", TabSetColor.Blue, false, [plan.key]);

  it("reads back what it writes, and takes a color it doesn't know as grey", () => {
    const json = set.folded(true).toJson();

    expect(TabSet.fromJson(JsonReader.fromValue(json))).toEqual(new TabSet("trip", "Trip", TabSetColor.Blue, true, [plan.key]));
    expect(TabSet.fromJson(JsonReader.fromValue({ ...json, color: "Teal" })).color).toBe(TabSetColor.Grey);
  });

  it("is titled by its name, or by how many tabs it holds without one", () => {
    expect([set.title, set.renamed(" ").title, set.renamed("").withKeys([plan.key, todo.key]).title]).toEqual(["Trip", "1 tab", "2 tabs"]);
  });

  it("says to a screen reader its name and how many tabs it holds, or that number once without a name", () => {
    const [unnamed, blank] = [set.renamed(""), set.renamed(" ").withKeys([plan.key, todo.key])];

    expect([set, unnamed, blank].map(t => [t.isNamed, t.spokenTitle, t.spokenMembership])).toEqual([
      [true, "Group Trip, 1 tab", "In the group Trip"], [false, "Group of 1 tab", "In a group of 1 tab"], [false, "Group of 2 tabs", "In a group of 2 tabs"]
    ]);
  });

  it("changes one thing at a time and stays itself while its tabs are the same", () => {
    expect([set.renamed("Home").name, set.colored(TabSetColor.Red).color, set.folded(true).isFolded]).toEqual(["Home", TabSetColor.Red, true]);
    expect(set.withKeys([plan.key])).toBe(set);
    expect([set.withKeys([todo.key]).keys, set.withKeys([]).keys]).toEqual([[todo.key], []]);
    expect([set.has(plan), set.has(todo), set.has(null)]).toEqual([true, false, false]);
  });
});
