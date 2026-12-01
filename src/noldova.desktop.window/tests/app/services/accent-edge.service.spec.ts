/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { AccentEdgeReach } from "../../../src/app/enums/accent-edge-reach";
import { AccentEdgeSide } from "../../../src/app/enums/accent-edge-side";
import { DockSide } from "../../../src/app/enums/dock-side";
import { Layout } from "../../../src/app/models/layout/layout";
import { SideDropTarget } from "../../../src/app/models/layout/side-drop-target";
import type { Tab } from "../../../src/app/models/layout/tab";
import { AccentEdgeService } from "../../../src/app/services/accent-edge.service";
import { LayoutStoreService } from "../../../src/app/services/layout-store.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutMetricsFixture } from "../../fixtures/layout-metrics.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("AccentEdgeService", () => {
  const registry = LayoutFixture.createRegistry();
  const terminal = LayoutFixture.terminal;
  const secondTerminal = LayoutFixture.secondTerminal;
  const plan = LayoutFixture.plan;
  let layout: LayoutService;
  let accents: AccentEdgeService;

  beforeEach(async () => {
    PreloadBridgeFixture.install();
    layout = TestBed.inject(LayoutService);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setRegistry(registry);
    accents = TestBed.inject(AccentEdgeService);
    await TestBed.inject(LayoutStoreService).writeAsync(Layout.createDefault(registry).openView(terminal, registry).openDocument(plan).toJson());
    await layout.loadAsync();
    layout.setViewport(120, 60);
    TestBed.tick();
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  function sidesAt(tab: Tab): readonly AccentEdgeSide[] | null {
    const group = layout.layout().groupOf(tab);
    return Object.isNull(group) ? null : accents.sidesOf(group);
  }

  it("shows the sides on the group of the tab that asked while that tab is its shown tab, and on no other group", () => {
    accents.show(terminal, [AccentEdgeSide.Top, AccentEdgeSide.End]);

    expect([sidesAt(terminal), sidesAt(plan)]).toEqual([[AccentEdgeSide.Top, AccentEdgeSide.End], []]);
    layout.openView(secondTerminal);
    TestBed.tick();
    expect(layout.layout().groupOf(secondTerminal)?.id).toBe(layout.layout().groupOf(terminal)?.id);
    expect(sidesAt(terminal)).toEqual([]);
    layout.activate(terminal);
    TestBed.tick();
    expect(sidesAt(terminal)).toEqual([AccentEdgeSide.Top, AccentEdgeSide.End]);
  });

  it("keeps the reach each ask names, the card's by default, and gives the card's for a group with no ask", () => {
    accents.show(terminal, [AccentEdgeSide.End]);
    const plainGroup = layout.layout().groupOf(terminal);
    const planGroup = layout.layout().groupOf(plan);
    const card = [plainGroup, planGroup].map(t => Object.isNull(t) ? null : accents.reachOf(t));
    accents.show(terminal, [AccentEdgeSide.End], AccentEdgeReach.Content);
    const content = layout.layout().groupOf(terminal);

    expect([...card, Object.isNull(content) ? null : accents.reachOf(content)]).toEqual([AccentEdgeReach.Card, AccentEdgeReach.Card, AccentEdgeReach.Content]);
  });

  it("ends the ask when its function runs, once, and leaves a later ask for the same tab to the later function", () => {
    const first = accents.show(terminal, [AccentEdgeSide.Top]);
    const second = accents.show(terminal, [AccentEdgeSide.Bottom]);

    expect(sidesAt(terminal)).toEqual([AccentEdgeSide.Bottom]);
    first();
    expect(sidesAt(terminal)).toEqual([AccentEdgeSide.Bottom]);
    second();
    expect(sidesAt(terminal)).toEqual([]);
    second();
    expect(sidesAt(terminal)).toEqual([]);
  });

  it("ends the ask when the tab moves to another group, and shows nothing when it comes back", () => {
    layout.openView(secondTerminal);
    layout.activate(terminal);
    TestBed.tick();
    accents.show(terminal, [AccentEdgeSide.Start]);
    const before = layout.layout().groupOf(terminal)?.id;
    expect(layout.layout().groupOf(secondTerminal)?.id).toBe(before);

    layout.place(terminal, new SideDropTarget(DockSide.Right, null));
    TestBed.tick();
    expect(layout.layout().groupOf(terminal)?.id).not.toBe(before);
    expect(sidesAt(terminal)).toEqual([]);
    layout.place(terminal, new SideDropTarget(DockSide.Bottom, null));
    TestBed.tick();
    expect(sidesAt(terminal)).toEqual([]);
  });

  it("keeps the ask when the tab's group moves whole to another side, since the tab stays in its group", () => {
    accents.show(terminal, [AccentEdgeSide.Start]);
    const before = layout.layout().groupOf(terminal)?.id;

    layout.place(terminal, new SideDropTarget(DockSide.Right, null));
    TestBed.tick();
    expect(layout.layout().groupOf(terminal)?.id).toBe(before);
    expect(sidesAt(terminal)).toEqual([AccentEdgeSide.Start]);
  });

  it("ends the ask when the tab closes, so the tab opened again shows nothing", () => {
    accents.show(terminal, [AccentEdgeSide.Top, AccentEdgeSide.End, AccentEdgeSide.Bottom, AccentEdgeSide.Start]);

    layout.close(terminal);
    TestBed.tick();
    layout.openView(terminal);
    TestBed.tick();
    expect(sidesAt(terminal)).toEqual([]);
  });

  it("shows nothing for a tab that isn't open when it asks, and its function does nothing", () => {
    const release = accents.show(secondTerminal, [AccentEdgeSide.Top]);

    layout.openView(secondTerminal);
    TestBed.tick();
    expect(sidesAt(secondTerminal)).toEqual([]);
    release();
    expect(sidesAt(secondTerminal)).toEqual([]);
  });
});
