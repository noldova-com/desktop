/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";

import { DockSide } from "../../../../src/app/enums/dock-side";
import { SplitAxis } from "../../../../src/app/enums/split-axis";
import { Dock } from "../../../../src/app/models/layout/dock";
import { TabGroup } from "../../../../src/app/models/layout/tab-group";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutMetricsFixture } from "../../../fixtures/layout-metrics.fixture";

describe("Dock", () => {
  const files = new TabGroup(1, [LayoutFixture.files], LayoutFixture.files);
  const changes = new TabGroup(2, [LayoutFixture.changes], LayoutFixture.changes);
  const pair = LayoutFixture.createSplit(3, SplitAxis.Horizontal, [files, changes], [1, 1]);
  const dock = new Dock(DockSide.Left, files, 30, false);

  it("accepts no size or a finite size that is not negative", () => {
    expect(() => new Dock(DockSide.Left, files, -0.5, false)).toThrow(ArgumentOutOfRangeException);
    expect(() => new Dock(DockSide.Left, files, Number.POSITIVE_INFINITY, false)).toThrow(ArgumentOutOfRangeException);
    expect(new Dock(DockSide.Left, files, 0, false).size).toBe(0);
    expect(Dock.createEmpty(DockSide.Bottom)).toEqual(new Dock(DockSide.Bottom, null, null, true));
  });

  it("is over the documents while it has Auto-hide and is open, keeps Auto-hide through every change, and is saved closed", () => {
    const over = dock.withAutoHide(true);
    const changed = [over.withRoot(pair), over.withSize(20), over.withCollapsed(true), over.withMaximized(true), over.fold(), over.fold().unfold()];

    expect(over.withAutoHide(true)).toBe(over);
    expect([dock.isOver, over.isOver, over.withCollapsed(true).isOver, over.withMaximized(true).isOver, over.withAutoHide(false).isOver]).toEqual([false, true, false, false, false]);
    expect(changed.map(t => t.isAutoHide)).toEqual([true, true, true, true, true, true]);
    expect([over.fold().isCollapsed, over.fold().isFolded]).toEqual([true, false]);
    expect([over.toJson(), "autoHide" in dock.toJson()]).toEqual([{ ...dock.toJson(), collapsed: true, autoHide: true }, false]);
  });

  it("resizes along the axis its edge faces", () => {
    expect([DockSide.Left, DockSide.Right, DockSide.Bottom].map(t => Dock.createEmpty(t).axis))
      .toEqual([SplitAxis.Horizontal, SplitAxis.Horizontal, SplitAxis.Vertical]);
  });

  it("is expanded while it has groups and is not collapsed", () => {
    expect([dock.isExpanded, dock.withCollapsed(true).isExpanded, Dock.createEmpty(DockSide.Left).isExpanded]).toEqual([true, false, false]);
  });

  it("needs the dock minimum or what its groups need, whichever is larger", () => {
    expect(dock.minimumSize(LayoutMetricsFixture.standard)).toBe(10);
    expect(dock.withRoot(pair).minimumSize(LayoutMetricsFixture.standard)).toBe(20.25);
    expect(Dock.createEmpty(DockSide.Left).minimumSize(LayoutMetricsFixture.standard)).toBe(10);
  });

  it("wants its size, its default size or its strip, each with the gap beside it", () => {
    expect(dock.preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(30.25);
    expect(dock.withSize(null).preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(26.25);
    expect(new Dock(DockSide.Right, files, null, false).preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(25.25);
    expect(new Dock(DockSide.Bottom, files, null, false).preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(16.5);
    expect(dock.withRoot(pair).withSize(12).preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(20.5);
    expect(dock.withCollapsed(true).preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(3);
    expect(Dock.createEmpty(DockSide.Left).preferredTrack(LayoutMetricsFixture.standard, 100)).toBe(0);
  });

  it("gives a bottom dock at its default size way in proportion below the default window's workspace, down to its minimum, and keeps a size the person chose and a side dock's", () => {
    const bottom = new Dock(DockSide.Bottom, files, null, false);
    const metrics = LayoutMetricsFixture.standard;

    expect([bottom.preferredSize(metrics, 100), bottom.preferredSize(metrics, 60), bottom.preferredSize(metrics, 46.5), bottom.preferredSize(metrics, 34.875)]).toEqual([16.25, 16.25, 16.25, 12.1875]);
    expect([bottom.preferredTrack(metrics, 34.875), bottom.preferredTrack(metrics, 23.25)]).toEqual([12.4375, 10.25]);
    expect(bottom.withSize(14).preferredSize(metrics, 23.25)).toBe(14);
    expect(new Dock(DockSide.Right, files, null, false).preferredSize(metrics, 23.25)).toBe(25);
  });

  it("knows which groups it holds", () => {
    expect([dock.holds(1), dock.holds(2), Dock.createEmpty(DockSide.Left).holds(1)]).toEqual([true, false, false]);
  });

  it("changes its root, size and collapsed state, keeping itself when nothing changes", () => {
    expect(dock.withRoot(files)).toBe(dock);
    expect(dock.withRoot(changes).root).toBe(changes);
    expect(dock.withSize(30)).toBe(dock);
    expect(dock.withSize(4).size).toBe(4);
    expect(dock.withSize(null).size).toBeNull();
    expect(() => dock.withSize(Number.NaN)).toThrow(ArgumentOutOfRangeException);
    expect(dock.withCollapsed(false)).toBe(dock);
    expect(dock.withCollapsed(true).isCollapsed).toBe(true);
  });

  it("keeps only groups with registered views", () => {
    expect(dock.withVisibleTabs(LayoutFixture.createRegistry())).toBe(dock);
    expect(dock.withVisibleTabs(ViewRegistry.createEmpty())).toEqual(new Dock(DockSide.Left, null, 30, false));
    expect(Dock.createEmpty(DockSide.Left).withVisibleTabs(ViewRegistry.createEmpty())).toEqual(Dock.createEmpty(DockSide.Left));
  });

  it("writes its root, size and collapsed state", () => {
    expect(dock.toJson()).toEqual({ root: { tabs: [{ view: "files.tree" }], active: 0 }, size: 30, collapsed: false });
    expect(Dock.createEmpty(DockSide.Left).toJson()).toEqual({ root: null, size: null, collapsed: true });
  });

  it("remembers the views closed in it, the latest first and each once, through every other change, and writes them only when it has some", () => {
    const closed = dock.withClosedView("files.tree").withClosedView("files.search").withClosedView("files.tree");
    const changed = [closed.withRoot(null), closed.withSize(40), closed.withCollapsed(true), closed.withMaximized(true), closed.fold(), closed.fold().unfold(),
      closed.withAutoHide(true), closed.withAutoHide(true).fold(), closed.fold().withAutoHide(true).unfold(), closed.withAutoHide(true).withClosedView("files.tree")];

    expect([dock.closedViews, closed.closedViews]).toEqual([[], ["files.tree", "files.search"]]);
    expect(changed.map(t => t.closedViews)).toEqual(changed.map(() => ["files.tree", "files.search"]));
    expect([closed.toJson()["closedViews"], "closedViews" in dock.toJson()]).toEqual([["files.tree", "files.search"], false]);
  });

  it("writes whether it is maximized or folded only when it is, and folds and unfolds back to its state", () => {
    const maximized = dock.withMaximized(true);
    const folded = dock.fold();

    expect([maximized.toJson()["maximized"], folded.toJson()["folded"], "maximized" in dock.toJson(), "folded" in dock.toJson()]).toEqual([true, true, false, false]);
    expect([folded.isCollapsed, folded.isFolded, folded.unfold().isCollapsed, folded.unfold().isFolded]).toEqual([true, true, false, false]);
    expect([dock.withCollapsed(true).fold().isFolded, maximized.fold().isMaximized, maximized.unfold().isMaximized]).toEqual([false, false, false]);
    expect([maximized.withSize(40).isMaximized, folded.withSize(40).isFolded, maximized.withRoot(null).isMaximized]).toEqual([true, true, true]);
  });
});
