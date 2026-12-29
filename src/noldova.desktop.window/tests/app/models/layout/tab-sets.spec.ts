/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { TabSetColor } from "../../../../src/app/enums/tab-set-color";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { TabSet } from "../../../../src/app/models/layout/tab-set";
import { TabSets } from "../../../../src/app/models/layout/tab-sets";
import { LayoutFixture } from "../../../fixtures/layout.fixture";

describe("TabSets", () => {
  const [a, b, c, d] = [note("a"), note("b"), note("c"), note("d")];
  const layout = [a, b, c, d].reduce((current, t) => current.openDocument(t), Layout.createDefault(LayoutFixture.createRegistry()));

  function note(name: string): DocumentTab {
    return new DocumentTab("notes.note", name);
  }

  function set(id: string, tabs: readonly DocumentTab[], color: TabSetColor = TabSetColor.Blue): TabSet {
    return new TabSet(id, id, color, false, tabs.map(t => t.key));
  }

  function members(sets: TabSets): readonly (readonly [string, readonly string[]])[] {
    return sets.sets.map(t => [t.id, t.keys]);
  }

  it("finds a group by its id and by one of its tabs", () => {
    const sets = new TabSets([set("trip", [a])]);

    expect([sets.find("trip")?.id, sets.find("home"), sets.of(a)?.id, sets.of(b), sets.of(null)]).toEqual(["trip", null, "trip", null, null]);
  });

  it("gives a new group the first color the fewest groups have", () => {
    const colors = Object.values(TabSetColor);
    const all = new TabSets(colors.map(t => set(t, [], t)));

    expect([TabSets.empty.nextColor(), new TabSets([set("trip", [], TabSetColor.Green)]).nextColor(), all.nextColor(), all.with(set("more", [], TabSetColor.Green)).nextColor()])
      .toEqual([TabSetColor.Green, TabSetColor.Blue, TabSetColor.Green, TabSetColor.Blue]);
  });

  it("replaces a group with the same id, adds another one and takes one away", () => {
    const sets = new TabSets([set("trip", [a]), set("home", [b])]);

    expect(members(sets.with(set("trip", [c])))).toEqual([["trip", [c.key]], ["home", [b.key]]]);
    expect(members(sets.with(set("work", [c])))).toEqual([["trip", [a.key]], ["home", [b.key]], ["work", [c.key]]]);
    expect(members(sets.without("trip"))).toEqual([["home", [b.key]]]);
  });

  it("changes the group with an id and leaves the others", () => {
    const sets = new TabSets([set("trip", [a]), set("home", [b])]);

    expect(sets.changed("home", t => t.renamed("Work")).sets.map(t => t.name)).toEqual(["trip", "Work"]);
    expect(sets.changed("gone", t => t.renamed("Work")).sets.map(t => t.name)).toEqual(["trip", "home"]);
  });

  it("shows a group with the tabs a layout holds, and none that holds no tab there", () => {
    const sets = new TabSets([set("trip", [a, b]), set("home", [c])]);

    expect(members(sets.shownIn(layout.close(a).close(c)))).toEqual([["trip", [b.key]]]);
    expect(sets.shownIn(layout)).toBe(sets);
  });

  it("takes a tab out of its group as it joins another one or none", () => {
    const sets = new TabSets([set("trip", [a, b]), set("home", [c])]);

    expect(members(sets.assign([a], "home"))).toEqual([["trip", [b.key]], ["home", [c.key, a.key]]]);
    expect(members(sets.assign([a], null))).toEqual([["trip", [b.key]], ["home", [c.key]]]);
  });

  it("lets a moved tab join the group it stands inside, stay in its own beside a tab of it, and leave it elsewhere", () => {
    const inside = new TabSets([set("trip", [a, c])]);
    const beside = new TabSets([set("trip", [a, b])]);
    const alone = new TabSets([set("trip", [a])]);
    const apart = new TabSets([set("trip", [a, d])]);

    expect(members(inside.assignByPlace(b, layout))).toEqual([["trip", [a.key, c.key, b.key]]]);
    expect([beside.assignByPlace(b, layout), beside.assignByPlace(a, layout), alone.assignByPlace(a, layout), alone.assignByPlace(c, layout)]).toEqual([beside, beside, alone, alone]);
    expect(members(apart.assignByPlace(d, layout))).toEqual([["trip", [a.key]]]);
    expect(apart.assignByPlace(note("closed"), layout)).toBe(apart);
  });

  it("keeps the tabs of a group together, at the place of its first one", () => {
    const [settled, sets] = new TabSets([set("trip", [d, b])]).settle(layout, layout);

    expect(settled.documents.tabs).toEqual([a, b, d, c]);
    expect(members(sets)).toEqual([["trip", [b.key, d.key]]]);
  });

  it("changes nothing without groups or while a group stands together", () => {
    const together = new TabSets([set("trip", [b, c])]);

    expect(TabSets.empty.settle(layout, layout)).toEqual([layout, TabSets.empty]);
    const [settled, sets] = together.settle(layout, layout);
    expect([settled === layout, sets === together]).toEqual([true, true]);
  });

  it("drops a closed tab from its group and a group with its last tab", () => {
    const sets = new TabSets([set("trip", [a, b]), set("home", [c])]);

    expect(members(sets.settle(layout, layout.close(a).close(c))[1])).toEqual([["trip", [b.key]]]);
  });

  it("takes a tab that opens between two tabs of a group into it, and leaves out one that stood there before", () => {
    const x = note("x");
    const opened = layout.openDocument(x, false, a);
    const sets = new TabSets([set("trip", [a, b])]);

    expect(opened.documents.tabs).toEqual([a, x, b, c, d]);
    expect(members(sets.settle(layout, opened)[1])).toEqual([["trip", [a.key, x.key, b.key]]]);
    const [settled, kept] = sets.settle(opened, opened);
    expect([settled.documents.tabs, members(kept)]).toEqual([[a, b, x, c, d], [["trip", [a.key, b.key]]]]);
  });

  it("keeps a group in the side of a split page that holds most of its tabs", () => {
    const split = layout.splitGroup(c, layout.documents.id, PanelEdge.Right);

    expect(members(new TabSets([set("trip", [a, b, c])]).settle(layout, split)[1])).toEqual([["trip", [a.key, b.key]]]);
  });
});
