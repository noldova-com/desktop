/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DockSide } from "../../../../src/app/enums/dock-side";
import { TabSetColor } from "../../../../src/app/enums/tab-set-color";
import { Layout } from "../../../../src/app/models/layout/layout";
import { SideDropTarget } from "../../../../src/app/models/layout/side-drop-target";
import { TabDropTarget } from "../../../../src/app/models/layout/tab-drop-target";
import { TabSet } from "../../../../src/app/models/layout/tab-set";
import { TabSets } from "../../../../src/app/models/layout/tab-sets";
import { LayoutFixture } from "../../../fixtures/layout.fixture";

describe("TabDropTarget", () => {
  const registry = LayoutFixture.createRegistry();
  const layout = Layout.createDefault(registry).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo);

  it("rounds its index to a whole position of zero or more", () => {
    expect([new TabDropTarget(0, 1.6).index, new TabDropTarget(0, -3).index]).toEqual([2, 0]);
  });

  it("moves the tab into the group at its index and previews nothing, since the row shows where it goes", () => {
    expect(new TabDropTarget(0, 0).place(layout, LayoutFixture.todo).documents.tabs).toEqual([LayoutFixture.todo, LayoutFixture.plan]);
    expect(new TabDropTarget(2, 0).place(layout, LayoutFixture.files).dock(DockSide.Left).root).toBeNull();
    expect(new TabDropTarget(1, 0).place(layout, LayoutFixture.plan)).toBe(layout);
    expect(new TabDropTarget(0, 0).preview()).toBeNull();
  });

  it("counts only the available tabs of the group, going before the one that stands at its index, or to the end", () => {
    const full = layout.openDocument(LayoutFixture.settings);
    const available = full.close(LayoutFixture.todo);

    expect(new TabDropTarget(0, 1).place(full, LayoutFixture.plan, available).documents.tabs).toEqual([LayoutFixture.todo, LayoutFixture.plan, LayoutFixture.settings]);
    expect(new TabDropTarget(0, 2).place(full, LayoutFixture.plan, available).documents.tabs).toEqual([LayoutFixture.todo, LayoutFixture.settings, LayoutFixture.plan]);
    expect(new TabDropTarget(9, 0).place(full, LayoutFixture.plan, available)).toBe(full);
  });

  it("follows the tab it stands before, or the next one that is left, and says when its group is gone", () => {
    const { plan, todo, settings } = LayoutFixture;
    const from = layout.openDocument(settings);
    const sets = TabSets.empty.with(new TabSet("trip", "Trip", TabSetColor.Red, false, [todo.key]));
    const follow = (index: number, to: Layout, setId?: string | null): readonly unknown[] => {
      const target = new TabDropTarget(0, index, setId).follow(from, to, sets);
      return [target?.index, target?.setId];
    };

    expect([follow(1, from), follow(1, from.close(plan)), follow(1, from.close(todo)), follow(1, from.close(todo).close(settings)), follow(3, from.close(plan))]).toEqual([
      [1, undefined], [0, undefined], [1, undefined], [1, undefined], [2, undefined]
    ]);
    expect([follow(1, from, null), follow(1, from, "trip"), follow(1, from, "gone")]).toEqual([[1, null], [1, "trip"], [1, null]]);
    expect([new TabDropTarget(9, 0).follow(from, from, sets), new TabDropTarget(0, 0).follow(Layout.createDefault(registry), from, sets)?.index]).toEqual([null, 3]);
  });

  it("equals a target for the same group and index only", () => {
    expect(new TabDropTarget(1, 2).equals(new TabDropTarget(1, 2))).toBe(true);
    expect(new TabDropTarget(1, 2).equals(new TabDropTarget(1, 3))).toBe(false);
    expect(new TabDropTarget(1, 2).equals(new TabDropTarget(2, 2))).toBe(false);
    expect(new TabDropTarget(1, 2, "trip").equals(new TabDropTarget(1, 2, "trip"))).toBe(true);
    expect(new TabDropTarget(1, 2, "trip").equals(new TabDropTarget(1, 2, null))).toBe(false);
    expect(new TabDropTarget(1, 2).equals(new SideDropTarget(DockSide.Left))).toBe(false);
  });
});
