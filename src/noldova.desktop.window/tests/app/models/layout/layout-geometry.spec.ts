/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BottomDockSpan } from "../../../../src/app/enums/bottom-dock-span";
import { DockSide } from "../../../../src/app/enums/dock-side";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { SplitAxis } from "../../../../src/app/enums/split-axis";
import { Bounds } from "../../../../src/app/models/layout/bounds";
import { DockTurn } from "../../../../src/app/models/layout/dock-turn";
import { Layout } from "../../../../src/app/models/layout/layout";
import { LayoutGeometry } from "../../../../src/app/models/layout/layout-geometry";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewType } from "../../../../src/app/models/layout/view-type";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutMetricsFixture } from "../../../fixtures/layout-metrics.fixture";

describe("LayoutGeometry", () => {
  const registry = LayoutFixture.createRegistry();
  const initial = Layout.createDefault(registry);
  const sides = [DockSide.Left, DockSide.Right, DockSide.Bottom];

  it("places the docks at their preferred sizes and gives the middle the rest", () => {
    const geometry = new LayoutGeometry(120, 60, initial, registry, LayoutMetricsFixture.standard);

    expect(sides.map(t => geometry.dock(t))).toEqual([new Bounds(0.25, 0, 26, 59.75), new Bounds(94.75, 0, 25, 59.75), new Bounds(0.25, 60, 119.5, 0)]);
    expect(geometry.middle).toEqual(new Bounds(26.5, 0, 68, 59.75));
    expect(geometry.frames.map(t => [t.group.id, t.bounds, t.side])).toEqual([
      [1, new Bounds(0.25, 0, 26, 59.75), DockSide.Left],
      [2, new Bounds(94.75, 0, 25, 59.75), DockSide.Right],
      [0, new Bounds(26.5, 0, 68, 59.75), null]
    ]);
    expect(sides.map(t => [geometry.isShown(t), geometry.isCollapsed(t)])).toEqual([[true, false], [true, false], [false, true]]);
    expect(geometry.handles).toEqual([]);
  });

  it("keeps a strip on the outer edge of each side shown as icons, beside its dock or alone while it is collapsed", () => {
    const icons = new Set([DockSide.Left, DockSide.Right, DockSide.Bottom]);
    const open = new LayoutGeometry(120, 60, initial, registry, LayoutMetricsFixture.standard, icons);
    const collapsed = new LayoutGeometry(120, 60, initial.toggleDock(DockSide.Left), registry, LayoutMetricsFixture.standard, icons);
    const empty = new LayoutGeometry(120, 60, initial.close(LayoutFixture.changes), registry, LayoutMetricsFixture.standard, icons);

    expect(sides.map(t => open.rail(t))).toEqual([new Bounds(0.25, 0, 2.75, 59.75), new Bounds(117, 0, 2.75, 59.75), null]);
    expect([open.dock(DockSide.Left), open.dock(DockSide.Right), open.middle]).toEqual([new Bounds(3.25, 0, 26, 59.75), new Bounds(91.75, 0, 25, 59.75), new Bounds(29.5, 0, 62, 59.75)]);
    expect([collapsed.isCollapsed(DockSide.Left), collapsed.rail(DockSide.Left), collapsed.middle]).toEqual([true, new Bounds(0.25, 0, 2.75, 59.75), new Bounds(3.25, 0, 88.25, 59.75)]);
    expect(collapsed.frames.map(t => t.group.id)).toEqual([2, 0]);
    expect([empty.rail(DockSide.Right), empty.middle]).toEqual([null, new Bounds(29.5, 0, 90.25, 59.75)]);
    expect(new LayoutGeometry(120, 60, initial, registry, LayoutMetricsFixture.standard).rail(DockSide.Left)).toBeNull();
  });

  it("lays an open dock with Auto-hide over the documents, beside its strip, and leaves every other part where it is while the dock is closed", () => {
    const all = initial.openView(LayoutFixture.terminal, registry);
    for (const side of sides) {
      const shut = new LayoutGeometry(120, 60, all.toggleDock(side), registry, LayoutMetricsFixture.standard);
      const open = new LayoutGeometry(120, 60, all.toggleAutoHide(side), registry, LayoutMetricsFixture.standard);
      const strip = shut.dock(side);
      const over = open.dock(side);

      expect([open.middle, open.rail(side), ...sides.filter(t => t !== side).map(t => open.dock(t))]).toEqual([shut.middle, strip, ...sides.filter(t => t !== side).map(t => shut.dock(t))]);
      expect([shut.isOver(side), open.isOver(side), open.isCollapsed(side), open.coversStrip(side)]).toEqual([false, true, false, false]);
      expect([side, over.x, over.y, over.right, over.bottom]).toEqual([side, ...{
        [DockSide.Left]: [strip.right + 0.25, 0, strip.right + 26.25, 43.25],
        [DockSide.Right]: [strip.x - 25.25, 0, strip.x - 0.25, 43.25],
        [DockSide.Bottom]: [strip.x, strip.y - 16.5, strip.right, strip.y - 0.25]
      }[side]]);
      expect(open.frames.find(t => t.side === side)?.bounds).toEqual(over);
      expect(open.maximumSize(side)).toBeGreaterThan(shut.maximumSize(side));
    }
  });

  it("draws a dock that is being switched where it stands docked, over its strip, with the documents under as much of it as is asked", () => {
    const all = initial.openView(LayoutFixture.terminal, registry);
    const read = (isHiding: boolean, cover: number, side: DockSide, icons: ReadonlySet<DockSide> = new Set()): LayoutGeometry =>
      new LayoutGeometry(120, 60, isHiding ? all.toggleAutoHide(side) : all, registry, LayoutMetricsFixture.standard, icons, undefined, new Map([[side, new DockTurn(isHiding, cover)]]));
    for (const side of sides) {
      const docked = new LayoutGeometry(120, 60, all, registry, LayoutMetricsFixture.standard);
      const shut = new LayoutGeometry(120, 60, all.toggleDock(side), registry, LayoutMetricsFixture.standard);
      const [on, off, half, none] = [read(true, 1, side), read(false, 1, side), read(false, 0.5, side), read(false, -1, side)];
      const axis = side === DockSide.Bottom ? SplitAxis.Vertical : SplitAxis.Horizontal;

      expect([on, off, half, none].map(t => t.dock(side))).toEqual([docked, docked, docked, docked].map(t => t.dock(side)));
      expect([on.middle, off.middle, none.middle]).toEqual([shut.middle, shut.middle, docked.middle]);
      expect(half.middle.length(axis)).toBeCloseTo((shut.middle.length(axis) + docked.middle.length(axis)) / 2);
      expect([on.rail(side), off.rail(side)]).toEqual([shut.dock(side), shut.dock(side)]);
      expect(sides.filter(t => t !== side).map(t => on.dock(t))).toEqual(sides.filter(t => t !== side).map(t => shut.dock(t)));
      expect([on, off].map(t => [t.isOver(side), t.isTurned(side), t.isHiding(side), t.coversStrip(side), t.uncovers(side)])).toEqual([[true, true, true, false, false], [true, true, false, false, false]]);
      expect(on.extentOf(side, on.dock(side))).toBeCloseTo(on.dock(side).length(axis));
      expect(on.beyond(side, on.dock(side)).overlaps(on.dock(side))).toBe(false);
    }
    const icons = new Set([DockSide.Left]);
    const maximized = all.toggleMaximized(DockSide.Left);

    expect(read(true, 1, DockSide.Left, icons).middle).toEqual(new LayoutGeometry(120, 60, all.toggleDock(DockSide.Left), registry, LayoutMetricsFixture.standard, icons).middle);
    for (const layout of [maximized, all.toggleDock(DockSide.Left)])
      expect(new LayoutGeometry(120, 60, layout, registry, LayoutMetricsFixture.standard, new Set(), undefined, new Map([[DockSide.Left, new DockTurn(true)]])).isTurned(DockSide.Left)).toBe(false);
  });

  it("collapses a side shown as icons to its strip alone when the window is too narrow, and keeps its strip across a change of the bottom span", () => {
    const narrow = new LayoutGeometry(30, 60, initial, registry, LayoutMetricsFixture.standard, new Set([DockSide.Left]));
    const spanned = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry), registry, LayoutMetricsFixture.standard, new Set([DockSide.Left])).withBottomSpan(BottomDockSpan.Between);

    expect([narrow.isCollapsed(DockSide.Left), narrow.middle.x]).toEqual([true, 3.25]);
    expect([spanned.rail(DockSide.Left), spanned.dock(DockSide.Bottom).x]).toEqual([new Bounds(0.25, 0, 2.75, 59.75), 29.5]);
    expect(new LayoutGeometry(120, 60, initial.toggleDock(DockSide.Left), registry, LayoutMetricsFixture.standard, new Set([DockSide.Left])).sidePreview(DockSide.Left)).toEqual(new Bounds(3.25, 0, 26, 59.75));
  });

  it("spans the bottom dock across the window, under the side docks and the middle", () => {
    const geometry = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry), registry, LayoutMetricsFixture.standard);

    expect(geometry.middle).toEqual(new Bounds(26.5, 0, 68, 43.25));
    expect(sides.map(t => geometry.dock(t))).toEqual([new Bounds(0.25, 0, 26, 43.25), new Bounds(94.75, 0, 25, 43.25), new Bounds(0.25, 43.5, 119.5, 16.25)]);
    expect(geometry.frameOf(3)?.bounds).toEqual(new Bounds(0.25, 43.5, 119.5, 16.25));
  });

  it("places the bottom dock under the middle, between the side docks, when kept there", () => {
    const geometry = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry).withBottomSpan(BottomDockSpan.Between), registry, LayoutMetricsFixture.standard);

    expect(geometry.middle).toEqual(new Bounds(26.5, 0, 68, 43.25));
    expect(sides.map(t => geometry.dock(t))).toEqual([new Bounds(0.25, 0, 26, 59.75), new Bounds(94.75, 0, 25, 59.75), new Bounds(26.5, 43.5, 68, 16.25)]);
    expect(geometry.frameOf(3)?.bounds).toEqual(new Bounds(26.5, 43.5, 68, 16.25));
  });

  it("never lets a full-width bottom dock squeeze a side dock below its minimum height, nor one the width collapsed", () => {
    const stacked = initial.splitGroup(LayoutFixture.search, 1, PanelEdge.Bottom);
    const tall = stacked.splitGroup(LayoutFixture.changes, stacked.groupOf(LayoutFixture.search)?.id ?? -1, PanelEdge.Bottom)
      .openView(LayoutFixture.terminal, registry).resizeDock(DockSide.Bottom, 100);
    const minimum = tall.dock(DockSide.Left).root?.minimumLength(SplitAxis.Vertical, LayoutMetricsFixture.standard);
    const full = new LayoutGeometry(120, 60, tall, registry, LayoutMetricsFixture.standard);
    const between = new LayoutGeometry(120, 60, tall.withBottomSpan(BottomDockSpan.Between), registry, LayoutMetricsFixture.standard);
    const narrow = new LayoutGeometry(22, 60, tall, registry, LayoutMetricsFixture.standard);

    expect(minimum).toBe(19.25);
    expect([full.dock(DockSide.Left).height, full.dock(DockSide.Bottom).height, full.maximumSize(DockSide.Bottom)]).toEqual([19.25, 40.25, 40.25]);
    expect([between.dock(DockSide.Left).height, between.dock(DockSide.Bottom).height, between.maximumSize(DockSide.Bottom)]).toEqual([59.75, 45.75, 45.75]);
    expect([narrow.isCollapsed(DockSide.Left), narrow.dock(DockSide.Bottom).height]).toEqual([true, 45.75]);
  });

  it("reports how far each dock may grow while the middle keeps its minimum", () => {
    const geometry = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry), registry, LayoutMetricsFixture.standard);

    expect(sides.map(t => geometry.maximumSize(t))).toEqual([80.25, 79.25, 45.75]);
  });

  it("collapses docks that cannot keep their minimum and shows no groups in them", () => {
    const geometry = new LayoutGeometry(30, 20, initial.openView(LayoutFixture.terminal, registry), registry, LayoutMetricsFixture.standard);

    expect(sides.map(t => geometry.isCollapsed(t))).toEqual([false, true, true]);
    expect(sides.map(t => geometry.dock(t))).toEqual([new Bounds(0.25, 0, 12.5, 16.75), new Bounds(27, 0, 2.75, 16.75), new Bounds(0.25, 17, 29.5, 2.75)]);
    expect(geometry.middle).toEqual(new Bounds(13, 0, 13.75, 16.75));
    expect(geometry.frames.map(t => t.group.id)).toEqual([1, 0]);
  });

  it("keeps a collapsed dock's strip without placing its groups", () => {
    const geometry = new LayoutGeometry(120, 60, initial.toggleDock(DockSide.Right), registry, LayoutMetricsFixture.standard);

    expect([geometry.isCollapsed(DockSide.Right), geometry.dock(DockSide.Right)]).toEqual([true, new Bounds(117, 0, 2.75, 59.75)]);
    expect(geometry.frames.map(t => t.group.id)).toEqual([1, 0]);
  });

  it("shows a view opened without revealing its new dock as that dock's strip alone, where a collapsed dock's strip stands, with the docks and the documents placed as they were beside it", () => {
    const quiet = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry, false), registry, LayoutMetricsFixture.standard);
    const folded = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry).toggleDock(DockSide.Bottom), registry, LayoutMetricsFixture.standard);

    expect([quiet.isShown(DockSide.Bottom), quiet.isCollapsed(DockSide.Bottom), quiet.dock(DockSide.Bottom).height]).toEqual([true, true, 2.75]);
    expect([quiet.dock(DockSide.Bottom), quiet.middle, quiet.frames]).toEqual([folded.dock(DockSide.Bottom), folded.middle, folded.frames]);
    expect(quiet.frames.map(t => t.group.id)).toEqual([1, 2, 0]);
  });

  it("gives a maximized dock the middle's room and its folded docks' room, and places no documents", () => {
    const geometry = new LayoutGeometry(120, 60, initial.toggleMaximized(DockSide.Left), registry, LayoutMetricsFixture.standard);

    expect(sides.map(t => [geometry.isShown(t), geometry.isCollapsed(t)])).toEqual([[true, false], [true, true], [false, true]]);
    expect([geometry.dock(DockSide.Left), geometry.dock(DockSide.Right), geometry.middle]).toEqual([new Bounds(0.25, 0, 116.5, 59.75), new Bounds(117, 0, 2.75, 59.75), new Bounds(26.5, 0, 0, 0)]);
    expect(geometry.frames.map(t => [t.group.id, t.bounds])).toEqual([[1, new Bounds(0.25, 0, 116.5, 59.75)]]);
  });

  it("keeps the documents' groups, concealed, where they show once a maximized dock gives the room back, and conceals none otherwise", () => {
    const open = initial.openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo).openView(LayoutFixture.terminal, registry);
    const split = open.splitGroup(LayoutFixture.todo, open.documents.id, PanelEdge.Right);
    for (const side of sides) {
      const restored = new LayoutGeometry(120, 60, split, registry, LayoutMetricsFixture.standard);
      const maximized = new LayoutGeometry(120, 60, split.toggleMaximized(side), registry, LayoutMetricsFixture.standard);

      expect(restored.pages).toHaveLength(2);
      expect(maximized.concealed.map(t => [t.group.id, t.bounds, t.side])).toEqual(restored.pages.map(t => [t.group.id, t.bounds, t.side]));
      expect(maximized.mounted).toEqual([...maximized.frames, ...maximized.concealed]);
      expect([restored.restored, restored.concealed, restored.mounted, restored.restoredShift, maximized.restoredShift]).toEqual([null, [], restored.frames, 0, 0]);
    }
    expect(new LayoutGeometry(8, 60, split.toggleMaximized(DockSide.Left), registry, LayoutMetricsFixture.standard).concealed).toEqual([]);
  });

  it("shows the documents again while the window is too narrow for a maximized dock's minimum", () => {
    const geometry = new LayoutGeometry(8, 60, initial.toggleMaximized(DockSide.Left), registry, LayoutMetricsFixture.standard);

    expect([geometry.isCollapsed(DockSide.Left), geometry.frames.map(t => t.group.id)]).toEqual([true, [0]]);
  });

  it("places a maximized bottom dock between the side strips, over the middle's height", () => {
    const geometry = new LayoutGeometry(120, 60, initial.openView(LayoutFixture.terminal, registry).toggleMaximized(DockSide.Bottom), registry, LayoutMetricsFixture.standard);

    expect(sides.map(t => geometry.isCollapsed(t))).toEqual([true, true, false]);
    expect(geometry.dock(DockSide.Bottom)).toEqual(new Bounds(3.25, 0, 113.5, 59.75));
    expect(geometry.frames.map(t => t.side)).toEqual([DockSide.Bottom]);
  });

  it("leaves out the docks and views whose modules are absent", () => {
    const partial = new ViewRegistry([new ViewType("files.tree", DockSide.Left, true)], []);
    const geometry = new LayoutGeometry(120, 60, initial, partial, LayoutMetricsFixture.standard);

    expect([geometry.isShown(DockSide.Right), geometry.dock(DockSide.Right).width]).toEqual([false, 0]);
    expect(geometry.middle).toEqual(new Bounds(26.5, 0, 93.25, 59.75));
    expect(new LayoutGeometry(120, 60, initial, ViewRegistry.createEmpty(), LayoutMetricsFixture.standard).middle).toEqual(new Bounds(0.25, 0, 119.5, 59.75));
  });

  it("arranges the groups of a split dock and its handles", () => {
    const split = initial.splitGroup(LayoutFixture.changes, 1, PanelEdge.Bottom);
    const geometry = new LayoutGeometry(120, 60, split, registry, LayoutMetricsFixture.standard);

    expect([geometry.frameOf(1)?.bounds, geometry.frameOf(2)?.bounds]).toEqual([new Bounds(0.25, 0, 26, 29.75), new Bounds(0.25, 30, 26, 29.75)]);
    expect(geometry.handles.map(t => t.bounds)).toEqual([new Bounds(0.25, 29.75, 26, 0.25)]);
    expect(geometry.frameOf(9)).toBeNull();
  });

  it("previews where a dropped view lands along each side, the bottom across the window at the height it opens at, and the sides above the bottom dock", () => {
    const geometry = new LayoutGeometry(120, 60, initial.toggleDock(DockSide.Right).resizeDock(DockSide.Bottom, 20), registry, LayoutMetricsFixture.standard);
    const withBottom = new LayoutGeometry(120, 60, initial.toggleDock(DockSide.Left).openView(LayoutFixture.terminal, registry), registry, LayoutMetricsFixture.standard);
    const between = new LayoutGeometry(120, 60, initial.toggleDock(DockSide.Right).resizeDock(DockSide.Bottom, 20).withBottomSpan(BottomDockSpan.Between), registry, LayoutMetricsFixture.standard);

    expect(geometry.sidePreview(DockSide.Left)).toEqual(new Bounds(0.25, 0, 12.875, 59.75));
    expect(geometry.sidePreview(DockSide.Right)).toEqual(new Bounds(94.75, 0, 25, 59.75));
    expect(geometry.sidePreview(DockSide.Bottom)).toEqual(new Bounds(0.25, 39.75, 119.5, 20));
    expect(withBottom.sidePreview(DockSide.Left)).toEqual(new Bounds(0.25, 0, 26, 43.25));
    expect(between.sidePreview(DockSide.Bottom)).toEqual(new Bounds(26.5, 39.75, 90.25, 20));
    expect(between.sidePreview(DockSide.Right)).toEqual(new Bounds(94.75, 0, 25, 59.75));
    expect(new LayoutGeometry(20, 10, Layout.createDefault(ViewRegistry.createEmpty()), registry, LayoutMetricsFixture.standard).sidePreview(DockSide.Bottom))
      .toEqual(new Bounds(0.25, 0, 19.5, 9.75));
    expect(new LayoutGeometry(120, 34.875, Layout.createDefault(ViewRegistry.createEmpty()), registry, LayoutMetricsFixture.standard).sidePreview(DockSide.Bottom))
      .toEqual(new Bounds(0.25, 22.4375, 119.5, 12.1875));
  });
});
