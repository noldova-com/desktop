/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { JsonObject } from "@noldova/context.json";

import { BottomDockSpan } from "../../../src/app/enums/bottom-dock-span";
import { DockSide } from "../../../src/app/enums/dock-side";
import type { IWindowPart } from "../../../src/app/interfaces/i-window-part";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { SplitAxis } from "../../../src/app/enums/split-axis";
import { TabSetColor } from "../../../src/app/enums/tab-set-color";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { DocumentHeading } from "../../../src/app/models/document-heading";
import { DocumentLook } from "../../../src/app/models/document-look";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { LayoutMetrics } from "../../../src/app/models/layout/layout-metrics";
import { LayoutReader } from "../../../src/app/services/layout.reader";
import { TabDropTarget } from "../../../src/app/models/layout/tab-drop-target";
import { TabPairDropTarget } from "../../../src/app/models/layout/tab-pair-drop-target";
import { TabSet } from "../../../src/app/models/layout/tab-set";
import { ToolbarLayout } from "../../../src/app/models/layout/toolbar-layout";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { ShellViews } from "../../../src/app/models/shell-views";
import { ViewType } from "../../../src/app/models/layout/view-type";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { WindowPartSource } from "../../../src/app/models/window-part-source";
import { SideDropTarget } from "../../../src/app/models/layout/side-drop-target";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import type { Tab } from "../../../src/app/models/layout/tab";
import { LayoutStoreService } from "../../../src/app/services/layout-store.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { Resources } from "../../../src/resources";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutMetricsFixture } from "../../fixtures/layout-metrics.fixture";

describe("LayoutService", () => {
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  const registry = LayoutFixture.createRegistry();
  let service: LayoutService;
  let store: LayoutStoreService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = TestBed.inject(LayoutService);
    service.setMetrics(LayoutMetricsFixture.standard);
    store = TestBed.inject(LayoutStoreService);
    service.setRegistry(registry);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (vi.isFakeTimers())
      vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  function prepared(): Layout {
    return Layout.createDefault(registry).openView(LayoutFixture.terminal, registry).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo);
  }

  async function loadAsync(layout: Layout): Promise<void> {
    await store.writeAsync(layout.toJson());
    await service.loadAsync();
  }

  it("tells its listeners each change before it takes effect, with the layouts before and after, until a listener stops", async () => {
    await loadAsync(prepared());
    const changes: unknown[][] = [];
    const stop = service.onChange((from, to) => changes.push([from === service.layout(), to.groupOf(LayoutFixture.todo)?.id !== from.groupOf(LayoutFixture.todo)?.id]));

    service.place(LayoutFixture.todo, new SplitDropTarget(service.layout().documents.id, PanelEdge.Right));
    const after = changes.length;
    stop();
    service.close(LayoutFixture.plan);

    expect([after, changes]).toEqual([1, [[true, true]]]);
  });

  it("starts empty and computes the geometry from the registry and the viewport", () => {
    expect(service.registry()).toBe(registry);
    expect(service.layout().groups.map(t => t.id)).toEqual([0]);
    service.setViewport(120, 60);

    expect(service.geometry().middle.width).toBeGreaterThan(0);
    expect(service.geometry().frames.map(t => t.group.id)).toEqual([0]);
  });

  it("lays out again with the metrics it is given, and resizes a dock to no less than their dock minimum", async () => {
    await loadAsync(Layout.createDefault(registry));
    service.setViewport(120, 60);
    service.resizeDock(DockSide.Bottom, 4);
    const standard = [service.geometry().dock(DockSide.Left).width, service.geometry().dock(DockSide.Right).width, service.layout().dock(DockSide.Bottom).size];

    service.setMetrics(new LayoutMetrics(0.5, 0.5, 0.5, 8, 3, 12, { [SplitAxis.Horizontal]: 9, [SplitAxis.Vertical]: 5 }, { [DockSide.Left]: 20, [DockSide.Right]: 18, [DockSide.Bottom]: 12 }));
    service.resizeDock(DockSide.Bottom, 4);

    expect(standard).toEqual([26, 25, 10]);
    expect([service.geometry().dock(DockSide.Left).width, service.geometry().dock(DockSide.Right).width, service.layout().dock(DockSide.Bottom).size]).toEqual([20, 18, 8]);
    expect(service.geometry().dock(DockSide.Left).x).toBe(0.5);
  });

  it("puts a dock back to a size it had, and to its default size for none", async () => {
    await loadAsync(prepared());
    service.setViewport(120, 60);
    service.resizeDock(DockSide.Bottom, 20);

    service.restoreDock(DockSide.Bottom, 12);
    const restored = service.layout().dock(DockSide.Bottom).size;
    service.restoreDock(DockSide.Bottom, null);

    expect([restored, service.layout().dock(DockSide.Bottom).size]).toEqual([12, null]);
  });

  it("opens again in the restored layout the documents the person opened before it, the last one active, and changes nothing else", async () => {
    const saved = Layout.createDefault(registry).openDocument(LayoutFixture.plan);
    await store.writeAsync(saved.toJson());
    service.openDocument(LayoutFixture.todo);
    service.openDocument(LayoutFixture.plan);
    service.toggleDock(DockSide.Left);

    await service.loadAsync();
    service.reopenEarlyDocuments([]);

    expect(service.layout().documents.tabs).toEqual([LayoutFixture.plan, LayoutFixture.todo]);
    expect(service.layout().documents.active).toEqual(LayoutFixture.plan);
    expect(service.layout().dock(DockSide.Left)).toEqual(saved.dock(DockSide.Left));
  });

  it("opens again without activating a document opened so before the layout loaded", async () => {
    await store.writeAsync(Layout.createDefault(registry).openDocument(LayoutFixture.plan).toJson());
    service.openDocument(LayoutFixture.todo, false, null, false);

    await service.loadAsync();
    service.reopenEarlyDocuments([]);

    expect([service.layout().documents.tabs, service.layout().documents.active]).toEqual([[LayoutFixture.plan, LayoutFixture.todo], LayoutFixture.plan]);
  });

  it("opens them again right after the document each named, when the restored layout holds it", async () => {
    const readme = new DocumentTab("notes.note", "readme");
    await store.writeAsync(Layout.createDefault(registry).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.settings).toJson());
    service.openDocument(LayoutFixture.todo, false, LayoutFixture.plan);
    service.openDocument(readme, false, new DocumentTab("notes.note", "gone"));

    await service.loadAsync();
    service.reopenEarlyDocuments([]);

    expect(service.layout().documents.tabs).toEqual([LayoutFixture.plan, LayoutFixture.todo, LayoutFixture.settings, readme]);
  });

  it("opens them again in the default layout when none was saved, leaving out one the person closed before the layout loaded", async () => {
    service.openDocument(LayoutFixture.todo);
    service.openDocument(LayoutFixture.plan);
    service.close(LayoutFixture.plan);

    await service.loadAsync();
    const loaded = service.layout().documents.tabs;
    service.reopenEarlyDocuments([]);

    expect(loaded).toEqual([]);
    expect(service.layout().documents.tabs).toEqual([LayoutFixture.todo]);
  });

  it("opens them again only once, and keeps no document opened after the layout loaded", async () => {
    service.openDocument(LayoutFixture.todo);
    await service.loadAsync();
    service.reopenEarlyDocuments([]);
    service.close(LayoutFixture.todo);
    service.openDocument(LayoutFixture.plan);
    service.close(LayoutFixture.plan);

    service.reopenEarlyDocuments([]);
    await service.loadAsync();
    service.reopenEarlyDocuments([]);

    expect(service.layout().documents.tabs).toEqual([]);
  });

  it("stops keeping documents once told to open them again without a load, as after a layout that cannot be read", async () => {
    service.reopenEarlyDocuments([]);
    service.openDocument(LayoutFixture.todo);

    await service.loadAsync();
    service.reopenEarlyDocuments([]);

    expect(service.layout().documents.tabs).toEqual([]);
  });

  function closed(): readonly DockSide[] {
    return [...service.geometry().closedSides];
  }

  it("closes the side docks a narrow window cannot hold, right first, and reopens them only past the margin", async () => {
    await loadAsync(Layout.createDefault(registry));

    const widths = [50, 52, 53, 40].map(t => {
      service.setViewport(t, 40);
      return closed();
    });

    expect(widths).toEqual([[DockSide.Right], [DockSide.Right], [], [DockSide.Right, DockSide.Left]]);
  });

  it("fits the bottom dock by the height under the row that the layout itself gives, whichever row stands there as it is measured, and keeps open the dock the person opened", async () => {
    const { standard } = LayoutMetricsFixture;
    const opened = Layout.createDefault(registry).openDocument(LayoutFixture.plan).openView(LayoutFixture.files, registry);
    await loadAsync(opened.openView(ShellViews.tabsTab, registry, true, DockSide.Bottom).openView(LayoutFixture.search, registry, true, DockSide.Bottom));
    service.setMetrics(new LayoutMetrics(standard.gap, standard.dockGap, standard.margin, standard.dockMinimum, standard.strip, standard.documentMinimum, standard.groupMinimums, standard.dockSizes, 0.5));
    service.setRowSharing(true);
    service.setViewport(40, 40);
    const fitting = 40 - service.geometry().maximumSize(DockSide.Bottom) + service.layout().dock(DockSide.Bottom).minimumSize(standard);
    for (const [height, isFolded] of [[40, false], [fitting, false], [fitting - 0.25, true], [fitting + 0.25, true], [fitting + Resources.dockReopenMargin, false]] as const) {
      for (const isTall of [false, true]) {
        service.setViewport(40, isTall ? height - 0.5 : height, isTall);
        expect([service.geometry().closedSides.has(DockSide.Bottom), service.geometry().height]).toEqual([isFolded, isFolded ? height - 0.5 : height]);
      }
      service.keepOpen(DockSide.Left);
      const before = [closed(), service.geometry().pages.map(t => t.bounds)];
      service.toggleMaximized(DockSide.Left);
      service.setViewport(40, height - 0.5, true);

      expect([service.geometry().height, service.geometry().restoredShift]).toEqual([height - 0.5, isFolded ? 0 : -0.5]);
      expect(service.geometry().concealed.map(t => t.bounds)).toEqual(before[1]);
      service.toggleMaximized(DockSide.Left);
      expect([closed(), service.geometry().pages.map(t => t.bounds)]).toEqual(before);
    }
  });

  for (const [widths, folded] of [[[], [DockSide.Right]], [[51], [DockSide.Right]], [[60], []], [[60, 50], [DockSide.Right]]] as const)
    it(`keeps the documents hidden behind a maximized dock where they show again beside a side dock the narrow window closed, with the widths ${widths.join(", ") || "unchanged"} meanwhile`, async () => {
      await loadAsync(Layout.createDefault(registry).openDocument(LayoutFixture.plan));
      for (const width of [50, 52])
        service.setViewport(width, 40);
      const before = closed();
      service.toggleMaximized(DockSide.Left);
      for (const width of widths) {
        service.setViewport(width, 40);
        service.geometry();
      }
      const concealed = service.geometry().concealed.map(t => t.bounds);

      service.toggleMaximized(DockSide.Left);

      expect([before, closed()]).toEqual([[DockSide.Right], folded]);
      expect(concealed).toEqual(service.geometry().pages.map(t => t.bounds));
    });

  it("keeps open the dock the person opens until the window grows so it would stay open anyway", async () => {
    await loadAsync(Layout.createDefault(registry));
    service.setViewport(40, 40);

    service.keepOpen(DockSide.Left);
    service.keepOpen(DockSide.Bottom);
    const kept = closed();
    service.setViewport(41, 40);
    const stillKept = closed();
    service.setViewport(60, 40);
    service.setViewport(40, 40);

    expect([kept, stillKept]).toEqual([[DockSide.Right], [DockSide.Right]]);
    expect(closed()).toEqual([DockSide.Right, DockSide.Left]);
  });

  it("opens a dock the narrow window closed when a view moves into it", async () => {
    await loadAsync(Layout.createDefault(registry).openView(LayoutFixture.search, registry));
    service.setViewport(40, 40);
    const before = closed();

    service.place(LayoutFixture.search, new SideDropTarget(DockSide.Right));

    expect([before, closed()]).toEqual([[DockSide.Right, DockSide.Left], [DockSide.Left]]);
    expect(service.layout().dock(DockSide.Right).root?.groups.some(t => LayoutFixture.search.equals(t.active))).toBe(true);
  });

  it("gives the documents their room back when one opens or comes to the front while a dock is maximized", async () => {
    await loadAsync(Layout.createDefault(registry));
    service.setViewport(120, 60);
    const widths = [(): void => service.openDocument(LayoutFixture.plan), (): void => service.openDocument(LayoutFixture.plan), (): void => service.activate(LayoutFixture.plan)].map(show => {
      service.toggleMaximized(DockSide.Left);
      const maximized = service.geometry().middle.width;
      show();
      return [maximized, service.geometry().middle.width > 30, service.layout().maximizedSide];
    });

    expect(widths).toEqual([[0, true, null], [0, true, null], [0, true, null]]);
  });

  it("opens the bottom dock a short window closed from its toggle and keeps it open until the window grows so it would stay open anyway", async () => {
    await loadAsync(Layout.createDefault(registry).openView(LayoutFixture.terminal, registry));
    service.setViewport(120, 21.25);
    const short = closed();

    service.toggleDock(DockSide.Bottom);
    const toggled = [closed(), service.geometry().dock(DockSide.Bottom).height, service.layout().dock(DockSide.Bottom).isCollapsed];
    service.setViewport(120, 26);
    const grown = closed();
    service.setViewport(120, 26.25);
    service.setViewport(120, 21.25);

    expect([short, toggled, grown]).toEqual([[DockSide.Bottom], [[], 7, false], []]);
    expect(closed()).toEqual([DockSide.Bottom]);
  });

  it("keeps the middle a side dock's drag leaves under its preferred size as the window narrows, and forgets it once a drag gives the middle that size again without moving the other dock", async () => {
    await loadAsync(Layout.createDefault(registry));
    service.setViewport(100, 40);
    const before = [service.layout().middleSize, service.geometry().middle.width];

    service.resizeDock(DockSide.Left, 56);
    service.resizeDock(DockSide.Bottom, 12);
    const dragged = [service.layout().middleSize, service.geometry().middle.width];
    service.setViewport(80, 40);
    const narrowed = [service.geometry().middle.width, service.geometry().dock(DockSide.Left).width, service.geometry().dock(DockSide.Right).width];
    service.resizeDock(DockSide.Left, 31);

    expect([before, dragged, narrowed]).toEqual([[null, 48], [18, 18], [18, 51, 10]]);
    expect([service.layout().middleSize, service.geometry().middle.width, service.layout().dock(DockSide.Right).size]).toEqual([null, 38, 10]);
  });

  it("saves the other open side dock at the width it shows when a drag would otherwise move it, and leaves a hidden one as it is", async () => {
    await loadAsync(Layout.createDefault(registry));
    service.setViewport(62, 40);
    const shown = (): number[] => [service.geometry().dock(DockSide.Left).width, service.geometry().dock(DockSide.Right).width, service.geometry().middle.width];
    const before = shown();

    service.resizeDock(DockSide.Right, 11);
    const dragged = shown();
    const saved = [service.layout().dock(DockSide.Left).size, service.layout().middleSize];
    service.toggleDock(DockSide.Left);
    service.resizeDock(DockSide.Right, 12);
    service.toggleDock(DockSide.Left);

    expect([before, dragged, saved]).toEqual([[21, 10, 30], [21, 11, 29], [21, 29]]);
    expect([service.layout().dock(DockSide.Left).size, service.layout().dock(DockSide.Right).size]).toEqual([21, 12]);
  });

  describe("with a document that declares a preferred width", () => {
    const wide = new DocumentTab("notes.wide", "board");
    const wideRegistry = new ViewRegistry(registry.views, ["notes.note", "notes.wide", "desktop.settings"], new Map(), new Set(), new Map([["notes.wide", 60]]));
    const shown = (): number[] => [service.geometry().dock(DockSide.Left).width, service.geometry().dock(DockSide.Right).width, service.geometry().middle.width];

    beforeEach(() => {
      service.setRegistry(wideRegistry);
    });

    it("shrinks the side docks, right first, to give the middle that width while the document is in front, and gives them back when another document is", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      const wider = shown();

      service.activate(LayoutFixture.plan);
      const normal = shown();
      service.activate(wide);

      expect([wider, normal]).toEqual([[26, 13, 60], [26, 25, 48]]);
      expect([shown(), closed()]).toEqual([[26, 13, 60], []]);
    });

    it("holds the width the person drags a side dock to while the document is in front, and again when another document comes and goes", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      const wider = shown();

      service.resizeDock(DockSide.Right, 30);
      const dragged = shown();
      service.activate(LayoutFixture.plan);
      const normal = shown();
      service.activate(wide);

      expect([wider, dragged, normal]).toEqual([[26, 13, 60], [26, 30, 43], [26, 30, 43]]);
      expect(shown()).toEqual([26, 30, 43]);
    });

    it("holds the width a view's growth leaves the document only until its release, and Reset layout gives it its width again after a drag", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.growDock(DockSide.Right, 30, "a");
      const grown = shown();
      service.restoreDock(DockSide.Right, null);
      service.releaseGrowth("a");
      const released = shown();
      service.resizeDock(DockSide.Right, 30);
      service.reset();

      expect([grown, released]).toEqual([[26, 30, 43], [26, 13, 60]]);
      expect(shown()).toEqual([26, 13, 60]);
    });

    it("keeps the width a drag left the document when a growth of the other dock is released", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.resizeDock(DockSide.Right, 30);
      const dragged = shown();

      service.growDock(DockSide.Left, 35, "a");
      const grown = shown();
      service.restoreDock(DockSide.Left, null);
      service.releaseGrowth("a");

      expect([dragged, grown]).toEqual([[26, 30, 43], [35, 30, 34]]);
      expect(shown()).toEqual([26, 30, 43]);
    });

    it("keeps the width the person drags a dock to while a growth holds the document's width, after the growth is released", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.resizeDock(DockSide.Right, 30);
      service.growDock(DockSide.Left, 35, "a");
      service.resizeDock(DockSide.Right, 40);
      const dragged = shown();
      service.restoreDock(DockSide.Left, null);
      service.releaseGrowth("a");

      expect(dragged).toEqual([35, 40, 24]);
      expect(shown()).toEqual([26, 40, 33]);
    });

    it("keeps the width the person drags a grown dock to after the growth is released", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.growDock(DockSide.Left, 35, "a");
      service.resizeDock(DockSide.Left, 30);
      const dragged = shown();
      service.releaseGrowth("a");

      expect([dragged, shown()]).toEqual([[30, 13, 56], [30, 13, 56]]);
    });

    it("holds the width the later of two growths leaves while both hold, and gives the document its width again once both are released, the earlier first", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.growDock(DockSide.Left, 35, "a");
      service.growDock(DockSide.Right, 30, "b");
      const both = shown();
      service.restoreDock(DockSide.Left, null);
      service.releaseGrowth("a");
      const first = shown();
      service.restoreDock(DockSide.Right, 13);
      service.releaseGrowth("b");

      expect([both, first]).toEqual([[35, 30, 34], [26, 30, 43]]);
      expect(shown()).toEqual([26, 13, 60]);
    });

    it("gives the document its width again once two growths are released, the later first", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.growDock(DockSide.Left, 35, "a");
      service.growDock(DockSide.Right, 30, "b");
      service.restoreDock(DockSide.Right, 13);
      service.releaseGrowth("b");
      const first = shown();
      service.restoreDock(DockSide.Left, null);
      service.releaseGrowth("a");

      expect(first).toEqual([35, 13, 51]);
      expect(shown()).toEqual([26, 13, 60]);
    });

    it("keeps the other dock at its size when a growth of a dragged dock is released", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.resizeDock(DockSide.Left, 28);
      const dragged = shown();
      service.growDock(DockSide.Left, 35, "a");
      const grown = shown();
      service.restoreDock(DockSide.Left, 28);
      service.releaseGrowth("a");

      expect([dragged, grown]).toEqual([[28, 13, 58], [35, 13, 51]]);
      expect([shown(), service.layout().dock(DockSide.Right).size]).toEqual([[28, 13, 58], 13]);
    });

    it("holds nothing for a growth released while another document is in front, or one released after Reset layout", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(100, 40);
      service.growDock(DockSide.Left, 35, "a");
      service.activate(LayoutFixture.plan);
      service.restoreDock(DockSide.Left, null);
      service.releaseGrowth("a");
      service.activate(wide);
      const away = shown();
      service.growDock(DockSide.Left, 35, "b");
      service.reset();
      const reset = shown();
      service.releaseGrowth("b");

      expect([away, reset]).toEqual([[26, 13, 60], [26, 13, 60]]);
      expect(shown()).toEqual([26, 13, 60]);
    });

    it("closes the side docks, right first, when shrinking is not enough, keeps open the one the person opens while the document is in front, and reopens the others when another document is", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(80, 40);
      const wider = [closed(), service.geometry().middle.width >= 60];

      service.keepOpen(DockSide.Right);
      const kept = [closed(), service.geometry().middle.width >= 60];
      service.activate(LayoutFixture.plan);
      const normal = closed();
      service.activate(wide);

      expect([wider, kept, normal]).toEqual([[[DockSide.Right], true], [[DockSide.Left], true], []]);
      expect(closed()).toEqual([DockSide.Left]);
    });

    it("leaves a dock the person hid hidden as the document comes to the front and goes", async () => {
      await loadAsync(Layout.createDefault(wideRegistry).toggleDock(DockSide.Right).openDocument(LayoutFixture.plan).openDocument(wide));
      service.setViewport(80, 40);
      const wider = [service.geometry().middle.width >= 60, service.layout().dock(DockSide.Right).isExpanded];

      service.activate(LayoutFixture.plan);

      expect(wider).toEqual([true, false]);
      expect([closed(), service.layout().dock(DockSide.Right).isExpanded]).toEqual([[], false]);
    });
  });

  it("keeps a dock open beside one the person hid, opens a closed dock when its command runs, releases a kept dock the person hides and opens it again in one press", async () => {
    await loadAsync(Layout.createDefault(registry).toggleDock(DockSide.Right));
    service.setViewport(40, 40);
    const before = closed();

    service.keepOpen(DockSide.Left);
    service.setViewport(40.0625, 40);
    service.setViewport(40, 40);
    const kept = closed();
    service.toggleDock(DockSide.Left);
    const hidden = [closed(), service.layout().dock(DockSide.Left).isExpanded];
    service.toggleDock(DockSide.Left);
    const reopened = [closed(), service.layout().dock(DockSide.Left).isExpanded];
    service.setViewport(60, 40);
    service.setViewport(40, 40);

    expect([before, kept, hidden, reopened]).toEqual([[DockSide.Left], [], [[], false], [[], true]]);
    expect(closed()).toEqual([DockSide.Left]);
  });

  it("hides the dock a part asks to hide even while the window has it closed or keeps it open, so it stays hidden once the window has room, and its toggle opens it again in one press", async () => {
    await loadAsync(Layout.createDefault(registry).openView(LayoutFixture.terminal, registry));
    service.setViewport(120, 21.25);
    const short = closed();
    const isHidden = (): boolean => service.layout().dock(DockSide.Bottom).isCollapsed;
    const height = (): number => service.geometry().dock(DockSide.Bottom).height;

    service.hideDock(DockSide.Bottom);
    service.setViewport(120, 30);
    const hiddenWhenClosed = [isHidden(), closed(), height()];
    service.setViewport(120, 21.25);
    service.toggleDock(DockSide.Bottom);
    const opened = [closed(), height(), isHidden()];
    service.hideDock(DockSide.Bottom);
    const hidden = service.layout();
    service.hideDock(DockSide.Bottom);
    const isUnchanged = service.layout() === hidden;
    service.setViewport(120, 30);

    expect([short, hiddenWhenClosed, opened, isUnchanged, [isHidden(), height()]]).toEqual([[DockSide.Bottom], [true, [], 2.75], [[], 7, false], true, [true, 2.75]]);
  });

  it("loads the saved layout, the default when nothing is saved and the default for an unreadable one, and tells whether it restored one", async () => {
    expect(await service.loadAsync()).toBe(false);
    expect(service.layout().toJson()).toEqual(Layout.createDefault(registry).toJson());

    await store.writeAsync(prepared().toJson());
    expect(await service.loadAsync()).toBe(true);
    expect(service.layout().toJson()).toEqual(prepared().toJson());

    await store.writeAsync({ version: 99 });
    expect(await service.loadAsync()).toBe(false);
    expect(service.layout().toJson()).toEqual(Layout.createDefault(registry).toJson());
  });

  it("keeps a saved layout as it was when the views name default groups and orders, until Reset the layout lays them out", async () => {
    const grouped = new ViewRegistry([
      new ViewType("files.tree", DockSide.Left, true, false, null, false, 0, 20),
      new ViewType("files.search", DockSide.Left, true, false, null, false, 1, 10),
      new ViewType("git.changes", DockSide.Left, true, false, null, false, 0, 10),
      new ViewType("terminal.shell", DockSide.Bottom, false)
    ], ["notes.note", "desktop.settings"]);
    const saved = Layout.createDefault(registry);
    service.setRegistry(grouped);

    await store.writeAsync(saved.toJson());

    expect(await service.loadAsync()).toBe(true);
    expect(service.layout().toJson()).toEqual(saved.toJson());

    service.reset();
    expect(service.layout().toJson()).toEqual(Layout.createDefault(grouped).toJson());
    expect(service.layout().dock(DockSide.Left).root?.groups.map(t => [t.tabs.map(u => u.name), t.active?.name])).toEqual([
      [["git.changes", "files.tree"], "git.changes"],
      [["files.search"], "files.search"]
    ]);
  });

  it("passes on a failure other than an unreadable layout", async () => {
    const failure = new Error("read failed");
    vi.spyOn(LayoutReader, "read").mockImplementation(() => {
      throw failure;
    });
    await store.writeAsync({ version: 1 });

    await expect(service.loadAsync()).rejects.toBe(failure);
  });

  it("changes the layout through the model and saves it after a pause", async () => {
    await loadAsync(prepared());
    service.setViewport(120, 60);
    const terminal = LayoutFixture.terminal;

    service.place(terminal, new SideDropTarget(DockSide.Right));
    expect(service.layout().sideOf(service.layout().groupOf(terminal)?.id ?? -1)).toBe(DockSide.Right);
    service.activate(LayoutFixture.plan);
    expect(service.layout().documents.active).toEqual(LayoutFixture.plan);
    service.close(LayoutFixture.todo);
    expect(service.layout().isOpen(LayoutFixture.todo)).toBe(false);
    service.openDocument(LayoutFixture.settings);
    expect(service.layout().documents.active).toEqual(LayoutFixture.settings);
    service.toggleDock(DockSide.Left);
    expect(service.layout().dock(DockSide.Left).isCollapsed).toBe(true);
    service.resizeDock(DockSide.Left, 30);
    expect(service.layout().dock(DockSide.Left).size).toBe(30);
    expect(await store.readAsync()).toEqual(prepared().toJson());

    vi.advanceTimersByTime(499);
    expect(await store.readAsync()).toEqual(prepared().toJson());
    vi.advanceTimersByTime(1);
    await vi.waitFor(async () => expect(await store.readAsync()).toEqual(service.layout().toJson()));
  });

  it("keeps the toolbar arrangement it is given and returns to the declared one on a reset", async () => {
    await loadAsync(prepared());

    service.setToolbars(new ToolbarLayout([["notes.main"]], ["notes.spare"]));

    expect(service.layout().toolbars.rows).toEqual([["notes.main"]]);
    expect(service.layout().toolbars.hidden).toEqual(["notes.spare"]);
    service.reset();
    expect(service.layout().toolbars.isEmpty).toBe(true);
  });

  for (const isMoved of [false, true])
    it(`selects and saves the tab active most recently that shows once the active one ${isMoved ? "moves to another group" : "closes"}, passing over one whose module is absent, which keeps its place`, async () => {
      const { plan, todo, settings } = LayoutFixture;
      const absent = new DocumentTab("clock.page", "1");
      await loadAsync(Layout.createDefault(registry).openDocument(plan).openDocument(todo).openDocument(absent).openDocument(settings));

      if (isMoved)
        service.place(settings, new SplitDropTarget(0, PanelEdge.Right));
      else
        service.close(settings);
      const group = service.layout().groupOf(todo);
      vi.runOnlyPendingTimers();
      await service.saveAsync();
      const saved = LayoutReader.read(await store.readAsync());

      expect([group?.active, group?.tabs.map(t => t.key)]).toEqual([todo, [plan, todo, absent].map(t => t.key)]);
      expect(service.activeAfterClose(group?.id ?? 0)).toEqual(todo);
      expect(saved.groupOf(todo)?.active?.key).toBe(todo.key);
    });

  for (const isMoved of [false, true])
    it(`selects and saves the next tab that shows once the one shown in an absent active tab's place ${isMoved ? "moves to another group" : "closes"}, and keeps the absent one`, async () => {
      const { plan, todo } = LayoutFixture;
      const absent = new DocumentTab("clock.page", "1");
      await loadAsync(Layout.createDefault(registry).openDocument(plan).openDocument(todo).openDocument(absent));

      if (isMoved)
        service.place(todo, new SplitDropTarget(0, PanelEdge.Right));
      else
        service.close(todo);
      const group = service.layout().groupOf(plan);
      vi.runOnlyPendingTimers();
      await service.saveAsync();
      const saved = LayoutReader.read(await store.readAsync());

      expect([group?.active, group?.tabs.map(t => t.key)]).toEqual([plan, [plan, absent].map(t => t.key)]);
      expect(service.activeAfterClose(group?.id ?? 0)).toEqual(plan);
      expect(saved.groupOf(plan)?.active?.key).toBe(plan.key);
    });

  it("keeps an absent active tab selected when a tab behind the one shown in its place closes", async () => {
    const { plan, todo } = LayoutFixture;
    const absent = new DocumentTab("clock.page", "1");
    await loadAsync(Layout.createDefault(registry).openDocument(plan).openDocument(todo).openDocument(absent));

    service.close(plan);

    expect(service.layout().groupOf(todo)?.active?.key).toBe(absent.key);
    expect(service.layout().withVisibleTabs(registry).groupOf(todo)?.active).toEqual(todo);
  });

  it("closes several tabs at once, passing over a tab that is not open, and drops the closed documents' looks", async () => {
    await loadAsync(prepared());
    const labels = TestBed.inject(TabLabelService);
    const look = DocumentLook.none.updated({ imageGlyph: "public" });
    const kept = new DocumentTab("notes.kept", "1");
    [LayoutFixture.plan, LayoutFixture.todo, kept].forEach(t => labels.setLook(t, look));

    service.closeTabs([LayoutFixture.plan, LayoutFixture.settings]);
    service.close(LayoutFixture.todo);

    expect(service.layout().documents.tabs).toEqual([]);
    expect(service.layout().isOpen(LayoutFixture.files)).toBe(true);
    expect([LayoutFixture.plan, LayoutFixture.todo, kept].map(t => labels.lookOf(t))).toEqual([DocumentLook.none, DocumentLook.none, look]);
  });

  it("makes the group of an activated or focused tab the current group, keeping it when an absent tab is activated", async () => {
    await loadAsync(prepared());
    expect(service.currentGroup()).toBe(service.layout().documents);

    service.activate(LayoutFixture.files);
    const left = service.layout().groupOf(LayoutFixture.files);
    service.activate(new ViewTab("gone.view"));

    expect(service.currentGroup()).toBe(left);
    service.focusGroup(service.layout().documents.id);
    expect(service.currentGroup()).toBe(service.layout().documents);
  });

  it("numbers each tab it reveals by opening or activating it", async () => {
    expect(service.revealed()).toBeNull();
    await loadAsync(prepared());
    const start = service.revealed()?.sequence ?? 0;

    service.openDocument(LayoutFixture.plan);
    const opened = service.revealed();
    service.activate(LayoutFixture.files);

    expect([opened?.tab.key, opened?.sequence]).toEqual([LayoutFixture.plan.key, start + 1]);
    expect([service.revealed()?.tab.key, service.revealed()?.sequence]).toEqual([LayoutFixture.files.key, start + 2]);
  });

  it("reveals no document it opens without activating", async () => {
    const readme = new DocumentTab("notes.note", "readme");
    await loadAsync(prepared());
    service.openDocument(LayoutFixture.plan);
    const opened = service.revealed();

    service.openDocument(readme, false, null, false);

    expect(service.revealed()).toBe(opened);
    expect([service.layout().documents.tabs, service.layout().documents.active]).toEqual([[LayoutFixture.plan, LayoutFixture.todo, readme], LayoutFixture.plan]);
  });

  it("resizes a split through its handle", async () => {
    await loadAsync(prepared());
    service.setViewport(160, 80);
    service.place(LayoutFixture.terminal, new SplitDropTarget(0, PanelEdge.Right));
    const handle = service.geometry().handles[0];
    if (Object.isUndefined(handle))
      throw new Error("The split has no handle.");

    service.resizeSplit(handle, handle.leadingLength + 4);

    expect(service.geometry().handles[0]?.leadingLength).toBeCloseTo(handle.leadingLength + 4);
  });

  it("opens a document as a preview only while Preview tabs is on, even when a module asks for one, and turning it off keeps the open preview", async () => {
    const readme = new DocumentTab("notes.note", "readme");
    const third = new DocumentTab("notes.note", "third");
    const fourth = new DocumentTab("notes.note", "fourth");
    const setPreviewTabs = (value: boolean): void => {
      bridge.publishEvent("desktop.settingsChanged", { name: "desktop.previewTabs", value, isSet: true });
      TestBed.tick();
    };
    await loadAsync(prepared());

    service.openDocument(LayoutFixture.settings, true);
    expect([service.previewTabs(), service.layout().documents.preview]).toEqual([true, LayoutFixture.settings]);
    setPreviewTabs(false);
    expect([service.previewTabs(), service.layout().documents.preview, service.layout().isOpen(LayoutFixture.settings)]).toEqual([false, null, true]);
    service.openDocument(readme, true);
    expect([service.layout().documents.preview, service.layout().documents.tabs.at(-1)]).toEqual([null, readme]);
    service.openDocument(LayoutFixture.settings);
    expect(service.layout().documents.preview).toBeNull();
    setPreviewTabs(true);
    service.openDocument(third, true);
    service.openDocument(fourth, true);
    expect([service.previewTabs(), service.layout().documents.preview, service.layout().isOpen(third), service.layout().isOpen(readme)]).toEqual([true, fourth, false, true]);
  });

  it("keeps the preview of a layout loaded while Preview tabs is off", async () => {
    const readme = new DocumentTab("notes.note", "readme");
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.previewTabs", value: false, isSet: true });
    TestBed.tick();

    await loadAsync(prepared().openDocument(readme, true));
    TestBed.tick();

    expect([service.layout().isOpen(readme), service.layout().documents.preview]).toEqual([true, null]);
  });

  it("restores which documents group is active, so a document opens there", async () => {
    const readme = new DocumentTab("notes.note", "readme");
    const split = prepared().splitGroup(LayoutFixture.todo, 0, PanelEdge.Right);
    const first = split.documentGroups[0];
    await loadAsync(split.focusDocuments(first?.id ?? -1));

    expect([service.layout().documents.id, service.layout().documentGroups.length]).toEqual([first?.id, 2]);
    service.openDocument(readme);
    expect(service.layout().groupOf(readme)?.id).toBe(first?.id);
  });

  it("spans the bottom dock across the window or keeps it between the side docks", async () => {
    await loadAsync(prepared().openView(LayoutFixture.terminal, LayoutFixture.createRegistry()));
    service.setViewport(160, 80);
    const full = service.geometry().dock(DockSide.Bottom).width;

    service.setBottomSpan(BottomDockSpan.Between);

    expect(service.layout().bottomSpan).toBe(BottomDockSpan.Between);
    expect(service.geometry().dock(DockSide.Bottom).width).toBeLessThan(full);
  });

  it("resets the layout to a first start's, closing a view not shown by default and dropping its look, and keeps open documents", async () => {
    await loadAsync(prepared().dockOnSide(LayoutFixture.files, DockSide.Right));
    const labels = TestBed.inject(TabLabelService);
    const look = DocumentLook.none.updated({ imageGlyph: "public" });
    [LayoutFixture.terminal, LayoutFixture.plan].forEach(t => labels.setLook(t, look));

    service.reset();

    const sides: readonly DockSide[] = [DockSide.Left, DockSide.Right, DockSide.Bottom];
    expect(sides.map(t => service.layout().dock(t))).toEqual(sides.map(t => Layout.createDefault(registry).dock(t)));
    expect([service.layout().isOpen(LayoutFixture.terminal), service.layout().documents.tabs]).toEqual([false, [LayoutFixture.plan, LayoutFixture.todo]]);
    expect([LayoutFixture.terminal, LayoutFixture.plan].map(t => labels.lookOf(t))).toEqual([DocumentLook.none, look]);
  });

  it("saves at once on request, ignores changes that change nothing and stops its timer when destroyed", async () => {
    await loadAsync(prepared());
    service.activate(LayoutFixture.plan);
    await service.saveAsync();
    expect(await store.readAsync()).toEqual(service.layout().toJson());

    const before = service.layout();
    service.activate(LayoutFixture.plan);
    expect(service.layout()).toBe(before);

    service.close(LayoutFixture.todo);
    const saved = await store.readAsync();
    TestBed.resetTestingModule();
    vi.advanceTimersByTime(500);
    expect(await store.readAsync()).toEqual(saved);
  });

  it("sends a pending layout at once when the page hides, also while an earlier write is still in flight, and nothing when none is pending", async () => {
    await loadAsync(prepared());
    const written: unknown[] = [];
    vi.spyOn(store, "writeAsync").mockImplementation(layout => {
      written.push(layout);
      return written.length === 1 ? new Promise<boolean>(() => undefined) : Promise.resolve(true);
    });

    window.dispatchEvent(new Event("pagehide"));
    const unchanged = written.length;
    service.activate(LayoutFixture.plan);
    void service.saveAsync();
    await vi.waitFor(() => expect(written.length).toBe(1));
    service.toggleDock(DockSide.Left);
    window.dispatchEvent(new Event("pagehide"));
    const hidden = written.length;
    vi.advanceTimersByTime(500);

    expect(unchanged).toBe(0);
    expect(hidden).toBe(2);
    expect(written.length).toBe(2);
    expect(written[1]).toEqual(service.layout().toJson());
  });

  it("closes a frozen tab only once it thaws, when it was asked to close and not opened again", async () => {
    await loadAsync(prepared());
    const { plan, terminal } = LayoutFixture;
    const closed: Tab[] = [];
    service.onClosed(tabs => closed.push(...tabs));
    service.freeze([plan, terminal]);
    service.close(plan);
    service.close(terminal);
    const asked = [service.isCloseAsked(plan), service.layout().isOpen(plan), [...closed]];
    service.openDocument(terminal);
    service.thaw([plan], true);
    service.thaw([terminal], true);

    expect(asked).toEqual([true, true, []]);
    expect([service.isCloseAsked(plan), service.layout().isOpen(plan), service.layout().isOpen(terminal), closed]).toEqual([false, false, true, [plan]]);
  });

  it.each([[false, false], [false, true], [true, false], [true, true]])("keeps a frozen preview when another one opens in its place: right beside it %s, behind it %s", async (isBeside, isBehind) => {
    await loadAsync(prepared());
    const { plan, todo } = LayoutFixture;
    const [first, second] = [new DocumentTab("notes.note", "first"), new DocumentTab("notes.note", "second")];
    const closed: Tab[] = [];
    service.onClosed(tabs => closed.push(...tabs));
    service.openDocument(first, true);
    service.freeze([first]);
    service.openDocument(second, true, isBeside ? first : null, !isBehind);
    const during = [first, second].map(t => service.layout().isOpen(t));
    service.restoreDocument(new DocumentTab("notes.note", "third"), true);
    const later = service.layout().isOpen(first);
    service.thaw([first], true);
    service.openDocument(first);

    expect([during, later, closed]).toEqual([[true, true], true, []]);
    expect([plan, todo, first].map(t => service.layout().isOpen(t))).toEqual([true, true, true]);
  });

  it("lets nobody save while a move is decided, asks with the layout it has if the move is taken, shows nothing of it before, and tells both as its page hides", async () => {
    await loadAsync(prepared());
    const { plan, todo, terminal } = LayoutFixture;
    const arriving = new DocumentTab("notes.note", "arriving");
    const write = vi.spyOn(store, "writeAsync");
    const changes = vi.fn();
    service.onChange(changes);
    const shown = (): readonly unknown[] => [service.layout(), service.tabSets(), service.revealed(), service.currentGroup().id, changes.mock.calls.length];
    const arrive = (): void => {
      service.place(arriving, new SplitDropTarget(service.layout().documents.id, PanelEdge.Right));
      service.makeSet([arriving], new TabSet("trip", "Trip", TabSetColor.Red, false, [arriving.key]));
      service.activate(arriving);
    };
    const first = shown();
    const asked: JsonObject[] = [];
    let decide: (isTaken: boolean) => void = () => undefined;
    const release = service.holdOpens([arriving]);
    const deciding = service.holdSavesAsync(() => service.decideAsync({ move: "move-1", goneIfTaken: [plan], arrive: () => {
      service.openDocument(arriving);
      arrive();
    } }, layout => {
      asked.push(layout);
      return new Promise(resolve => {
        decide = resolve;
      });
    }));
    const saving = service.saveAsync();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    const closing = await service.saveToCloseAsync();
    const asking = shown();
    service.freeze([todo]);
    service.close(terminal);
    service.close(todo);
    const closed = shown();
    window.dispatchEvent(new Event("pagehide"));
    const hiding = shown();
    const during = write.mock.calls.map(t => [...t]);
    const left = service.layout();
    service.openDocument(arriving);
    service.restoreDocument(arriving, false);
    const held = service.layout() === left;
    decide(true);
    const answers = [await deciding, await saving];
    release();
    const landed = service.layout().groups.flatMap(t => t.tabs).filter(t => t.equals(arriving)).length;

    const tabsOf = (saved: unknown): readonly string[] => LayoutReader.read(saved, new Map()).groups.flatMap(t => t.tabs).map(t => t.key);
    const keys = left.groups.flatMap(t => t.tabs).map(t => t.key);
    expect([asking, hiding]).toEqual([first, closed]);
    expect(asked.map(t => [tabsOf(t).includes(arriving.key), tabsOf(t).includes(plan.key), tabsOf(t).includes(todo.key), t["tabSets"]])).toEqual([[true, false, true, [expect.objectContaining({ id: "trip" })]]]);
    expect(during.map(([taken, refused, move]) => [tabsOf(taken).toSorted(), refused, move])).toEqual([
      [[...keys.filter(t => t !== plan.key && t !== todo.key), arriving.key].toSorted(), left.close(todo).toJson(), "move-1"]
    ]);
    expect([closing, ...answers, await service.saveToCloseAsync()]).toEqual([false, true, true, true]);
    expect([held, landed]).toEqual([true, 1]);
    expect(await store.readAsync()).toEqual({ ...service.layout().toJson(), tabSets: [expect.objectContaining({ id: "trip", tabs: [arriving.key] })] });
  });

  it("opens a tab that was asked for while it might arrive once it is refused", async () => {
    await loadAsync(prepared());
    const arriving = new DocumentTab("notes.note", "arriving");
    const other = new DocumentTab("notes.note", "other");
    const releases = [service.holdOpens([arriving]), service.holdOpens([other])];
    await service.holdSavesAsync(() => service.decideAsync({ move: "move-1", goneIfTaken: [] }, () => {
      service.openDocument(arriving);
      service.openDocument(other);
      return Promise.resolve(false);
    }));
    const states = [[arriving, other].map(t => [service.layout().isOpen(t), service.holdsOpen(t)])];
    for (const release of releases) {
      release();
      states.push([arriving, other].map(t => [service.layout().isOpen(t), service.holdsOpen(t)]));
    }

    expect(states).toEqual([[[false, true], [false, true]], [[true, false], [false, true]], [[true, false], [true, false]]]);
  });

  it("saves what changed before a move that failed", async () => {
    await loadAsync(prepared());
    service.close(LayoutFixture.plan);
    const refused = await service.holdSavesAsync(() => service.decideAsync({ move: "move-1", goneIfTaken: [] }, () => Promise.resolve(false)));
    const write = vi.spyOn(store, "writeAsync");
    await vi.advanceTimersByTimeAsync(500);

    expect([refused, write.mock.calls]).toEqual([false, [[service.layout().toJson()]]]);
  });

  it("decides nothing before a layout was loaded", async () => {
    const ask = vi.fn(() => Promise.resolve(true));

    expect(await service.decideAsync({ move: "move-1", goneIfTaken: [] }, ask)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it("says whether its layout is kept", async () => {
    const unloaded = await service.saveAsync();
    await loadAsync(prepared());
    const unchanged = await service.saveAsync();
    service.activate(LayoutFixture.plan);
    const write = vi.spyOn(store, "writeAsync").mockResolvedValueOnce(false);
    const answers = [unloaded, unchanged, await service.saveAsync(), await service.saveAsync()];

    expect([answers, write.mock.calls.length]).toEqual([[false, true, false, true], 2]);
  });

  it("reports a layout sent as the page hides that fails", async () => {
    await loadAsync(prepared());
    const failure = new Error("The runtime refused the layout.");
    const handled = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    vi.spyOn(store, "writeAsync").mockRejectedValueOnce(failure);

    service.activate(LayoutFixture.plan);
    window.dispatchEvent(new Event("pagehide"));

    await vi.waitFor(() => expect(handled).toHaveBeenCalledWith(failure));
  });

  it("saves nothing before a layout was loaded, so a window that never loaded cannot replace the kept layout", async () => {
    const write = vi.spyOn(store, "writeAsync");

    service.toggleDock(DockSide.Left);
    vi.advanceTimersByTime(500);
    await service.saveAsync();

    expect(write).not.toHaveBeenCalled();
  });

  it("stays unloaded when the kept layout cannot be read, and passes the failure on", async () => {
    const failure = new Error("The kept layout could not be read.");
    vi.spyOn(store, "readAsync").mockRejectedValue(failure);
    const write = vi.spyOn(store, "writeAsync");

    await expect(service.loadAsync()).rejects.toBe(failure);
    service.toggleDock(DockSide.Left);
    vi.advanceTimersByTime(500);
    await service.saveAsync();

    expect(write).not.toHaveBeenCalled();
  });

  it("saves each open document's title with the layout, and saves again after a pause when only a title changes", async () => {
    await loadAsync(prepared());
    const labels = TestBed.inject(TabLabelService);
    const write = vi.spyOn(store, "writeAsync");
    labels.setHeading(LayoutFixture.plan, new DocumentHeading("Plan", ["Notes"]));
    labels.setTitle(LayoutFixture.terminal, "Shell");
    labels.setTitle(LayoutFixture.settings, "Settings");
    TestBed.tick();
    vi.advanceTimersByTime(500);
    await vi.waitFor(async () => expect(await store.readAsync()).toEqual({ ...prepared().toJson(), titles: { [LayoutFixture.plan.key]: "Plan" } }));

    labels.setTitle(LayoutFixture.todo, "Todo");
    TestBed.tick();
    vi.advanceTimersByTime(500);
    await vi.waitFor(async () => expect(await store.readAsync()).toEqual({ ...prepared().toJson(), titles: { [LayoutFixture.plan.key]: "Plan", [LayoutFixture.todo.key]: "Todo" } }));
    await service.saveAsync();

    expect(write).toHaveBeenCalledTimes(2);
  });

  it("restores the saved titles of the documents it holds, keeps a title given before it loaded, and saves nothing for them", async () => {
    const labels = TestBed.inject(TabLabelService);
    const gone = new DocumentTab("notes.note", "gone");
    await store.writeAsync({
      ...prepared().toJson(),
      titles: { [LayoutFixture.plan.key]: "Plan", [LayoutFixture.todo.key]: "Saved todo", [LayoutFixture.terminal.key]: "Shell", [gone.key]: "Gone" }
    });
    labels.setTitle(LayoutFixture.todo, "Todo");
    const write = vi.spyOn(store, "writeAsync");

    expect(await service.loadAsync()).toBe(true);
    TestBed.tick();
    vi.advanceTimersByTime(500);
    await service.saveAsync();

    expect([LayoutFixture.plan, LayoutFixture.todo, LayoutFixture.terminal, gone].map(t => labels.titleOf(t))).toEqual(["Plan", "Todo", null, null]);
    expect(write).not.toHaveBeenCalled();
  });

  it("restores the pictures a moved document brought along, keeps one given before the layout loaded, and saves none", async () => {
    const labels = TestBed.inject(TabLabelService);
    const image = "data:image/png;base64,AAAA";
    const looks = { [LayoutFixture.plan.key]: { image, imageGlyph: null }, [LayoutFixture.todo.key]: { image, imageGlyph: null }, [LayoutFixture.settings.key]: { image: null, imageGlyph: "folder" }, "document/notes.note/gone": { image, imageGlyph: null } };
    await store.writeAsync({ ...prepared().openDocument(LayoutFixture.settings).toJson(), looks });
    labels.setLook(LayoutFixture.todo, DocumentLook.none.updated({ imageGlyph: "home" }));

    await service.loadAsync();
    service.close(LayoutFixture.files);
    await service.saveAsync();

    expect([LayoutFixture.plan, LayoutFixture.todo, LayoutFixture.settings].map(t => labels.lookOf(t)).map(t => [t.image, t.imageGlyph])).toEqual([[image, null], [null, "home"], [null, "folder"]]);
    expect(labels.lookOf(new DocumentTab("notes.note", "gone"))).toBe(DocumentLook.none);
    expect(await store.readAsync()).not.toHaveProperty("looks");
  });

  it("reopens a tab saved under a former name of a document in the build as that document, with its title", async () => {
    const sheet = new DocumentTab("notes.sheet", "plan");
    const load = (): Promise<IWindowPart> => Promise.reject(new Error("The part was not loaded."));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: BuildTokens.sources, useValue: [new WindowPartSource("notes", [], [], ["notes.note"], [], [], [], [], load, [], [], [], [["notes.sheet", "notes.note"]])] }]
    });
    const moved = TestBed.inject(LayoutService);
    moved.setMetrics(LayoutMetricsFixture.standard);
    moved.setRegistry(registry);
    const labels = TestBed.inject(TabLabelService);
    const layout = Layout.createDefault(registry).openView(LayoutFixture.terminal, registry).openDocument(sheet).openDocument(LayoutFixture.todo);
    await TestBed.inject(LayoutStoreService).writeAsync({ ...layout.toJson(), titles: { [sheet.key]: "Plan" }, tabSets: [new TabSet("trip", "Trip", TabSetColor.Blue, false, [sheet.key, LayoutFixture.todo.key]).toJson()] });

    expect(await moved.loadAsync()).toBe(true);
    TestBed.tick();

    expect(moved.layout().toJson()).toEqual(prepared().toJson());
    expect([labels.titleOf(LayoutFixture.plan), labels.titleOf(sheet)]).toEqual(["Plan", null]);
    expect(moved.tabSets().of(LayoutFixture.plan)?.keys).toEqual([LayoutFixture.plan.key, LayoutFixture.todo.key]);
  });

  it("treats a layout whose titles are not text as unreadable", async () => {
    await store.writeAsync({ ...prepared().toJson(), titles: { [LayoutFixture.plan.key]: 3 } });

    expect(await service.loadAsync()).toBe(false);
    expect(service.layout().toJson()).toEqual(Layout.createDefault(registry).toJson());
  });

  it("logs why it dropped an unreadable layout to the window's log, without the layout's names or titles", async () => {
    await store.writeAsync({ ...prepared().toJson(), version: 99 });
    await service.loadAsync();
    await store.writeAsync({ ...prepared().toJson(), titles: { [LayoutFixture.plan.key]: 3 } });
    await service.loadAsync();
    await store.writeAsync(prepared().toJson());
    await service.loadAsync();

    expect(bridge.errorsLogged).toEqual([
      [null, `The saved layout could not be read, so the window starts from the default layout, which replaces it at the next change: Layout format version 99 is not supported; this build reads versions 1 and 2.`],
      [null, "The saved layout could not be read, so the window starts from the default layout, which replaces it at the next change: Expected a string."]
    ]);
    expect(bridge.errorsLogged.some(([, text]) => text.includes(LayoutFixture.plan.key))).toBe(false);
  });

  it("writes only a layout that changed since it was loaded or last saved", async () => {
    await loadAsync(prepared());
    const write = vi.spyOn(store, "writeAsync");

    await service.saveAsync();
    service.activate(LayoutFixture.plan);
    await service.saveAsync();
    await service.saveAsync();

    expect(write).toHaveBeenCalledTimes(1);
  });

  it("reports a save after a pause that fails, and the next change saves again", async () => {
    await loadAsync(prepared());
    const failure = new Error("The runtime refused the layout.");
    const handled = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    const write = vi.spyOn(store, "writeAsync").mockRejectedValueOnce(failure);

    service.activate(LayoutFixture.plan);
    vi.advanceTimersByTime(500);
    await vi.waitFor(() => expect(handled).toHaveBeenCalledWith(failure));
    service.close(LayoutFixture.todo);
    vi.advanceTimersByTime(500);

    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write.mock.calls[1]?.[0]).toEqual(service.layout().toJson());
  });

  it("writes one layout at a time, so the newest layout is always the last one written", async () => {
    await loadAsync(prepared());
    service.setViewport(120, 60);
    let finishFirst: () => void = () => undefined;
    const written: unknown[] = [];
    vi.spyOn(store, "writeAsync").mockImplementation(layout => {
      written.push(layout);
      return written.length === 1 ? new Promise<boolean>(resolve => {
        finishFirst = (): void => resolve(true);
      }) : Promise.resolve(true);
    });

    service.activate(LayoutFixture.plan);
    const first = service.saveAsync();
    await vi.waitFor(() => expect(written.length).toBe(1));
    service.toggleDock(DockSide.Left);
    const second = service.saveAsync();
    await Promise.resolve();
    expect(written.length).toBe(1);
    finishFirst();
    await Promise.all([first, second]);

    expect(written.length).toBe(2);
    expect(written[1]).toEqual(service.layout().toJson());
  });

  it("keeps saving after a failed write", async () => {
    await loadAsync(prepared());
    const failure = new Error("The runtime refused the layout.");
    const write = vi.spyOn(store, "writeAsync").mockRejectedValueOnce(failure);

    service.activate(LayoutFixture.plan);
    await expect(service.saveAsync()).rejects.toBe(failure);
    await service.saveAsync();

    expect(write).toHaveBeenCalledTimes(2);
  });

  it("waits while the runtime is not ready and writes the newest layout once when it is ready again", async () => {
    await loadAsync(prepared());
    const write = vi.spyOn(store, "writeAsync");
    bridge.publishStartup({ kind: "Connecting", details: [] });
    TestBed.tick();

    service.activate(LayoutFixture.plan);
    await vi.advanceTimersByTimeAsync(500);
    service.toggleDock(DockSide.Left);
    await service.saveAsync();
    expect(write).not.toHaveBeenCalled();

    bridge.publishStartup({ kind: "Ready", details: [] });
    TestBed.tick();
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    bridge.publishStartup({ kind: "Ready", details: [] });
    TestBed.tick();
    await service.saveAsync();

    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0]).toEqual(service.layout().toJson());
  });

  it("keeps a layout the runtime was not there to take and writes it when the runtime is ready again", async () => {
    await loadAsync(prepared());
    const write = vi.spyOn(store, "writeAsync").mockResolvedValueOnce(false);

    service.activate(LayoutFixture.plan);
    await service.saveAsync();
    bridge.publishStartup({ kind: "Connecting", details: [] });
    TestBed.tick();
    bridge.publishStartup({ kind: "Ready", details: [] });
    TestBed.tick();
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    await service.saveAsync();

    expect(write).toHaveBeenCalledTimes(2);
    expect(await store.readAsync()).toEqual(service.layout().toJson());
  });

  it("writes the layout while Noldova Desktop Sample saves for an update", async () => {
    await loadAsync(prepared());
    const write = vi.spyOn(store, "writeAsync");
    bridge.publishStartup({ kind: "Updating", details: ["0.3.0"] });
    TestBed.tick();

    service.activate(LayoutFixture.plan);
    service.toggleDock(DockSide.Left);
    await service.saveAsync();

    expect(write).toHaveBeenCalledTimes(1);
  });

  it("is ready once the kept layout is read, and with none kept", async () => {
    const before = service.isReady();
    await service.loadAsync();

    expect([before, service.isReady(), service.isLoaded()]).toEqual([false, true, false]);
  });

  it("counts as loaded without a kept layout once its own is saved", async () => {
    await service.loadAsync();
    service.openDocument(LayoutFixture.plan);
    vi.spyOn(store, "writeAsync").mockResolvedValueOnce(false);
    await service.saveAsync();
    const refused = service.isLoaded();
    await service.saveAsync();

    expect([refused, service.isLoaded()]).toEqual([false, true]);
  });

  it("tells a listener which tabs were closed until it stops listening, and nothing of a tab that only moves", async () => {
    await loadAsync(prepared());
    const closed: unknown[] = [];
    const stop = service.onClosed(tabs => closed.push(tabs.map(t => t.key)));
    service.place(LayoutFixture.files, new SideDropTarget(DockSide.Right));
    service.close(LayoutFixture.plan);
    stop();
    service.close(LayoutFixture.todo);

    expect(closed).toEqual([[LayoutFixture.plan.key]]);
  });

  describe("groups of tabs", () => {
    const [a, b, c, d] = [note("a"), note("b"), note("c"), note("d")];

    function note(name: string): DocumentTab {
      return new DocumentTab("notes.note", name);
    }

    function opened(): Layout {
      return [a, b, c, d].reduce((current, t) => current.openDocument(t), Layout.createDefault(registry));
    }

    function group(id: string, ...tabs: readonly DocumentTab[]): void {
      service.changeSets(t => t.with(new TabSet(id, id, TabSetColor.Blue, false, tabs.map(u => u.key))));
    }

    function members(): readonly (readonly [string, readonly string[]])[] {
      return service.tabSets().sets.map(t => [t.name, t.keys]);
    }

    function documents(): readonly unknown[] {
      return service.layout().documents.tabs;
    }

    it("makes a group of two tabs when one is dropped onto the other, taking it out of its own", async () => {
      await loadAsync(opened());
      group("trip", c, d);

      service.place(d, new TabPairDropTarget(service.layout().documents.id, 1, a));

      expect(documents()).toEqual([a, d, b, c]);
      expect(members()).toEqual([["trip", [c.key]], ["", [a.key, d.key]]]);
      expect(service.tabSets().sets.map(t => t.color)).toEqual([TabSetColor.Blue, TabSetColor.Green]);
    });

    it("puts a dropped tab into the group its place belongs to, out of every group beside one, and by its place where the target names none", async () => {
      await loadAsync(opened());
      group("trip", a, b);
      const id = service.layout().documents.id;

      service.place(d, new TabDropTarget(id, 2, "trip"));
      const joined = members();
      service.place(d, new TabDropTarget(id, 2, null));
      const left = members();
      service.place(d, new TabDropTarget(id, 1));

      expect([joined, left, members()]).toEqual([[["trip", [a.key, b.key, d.key]]], [["trip", [a.key, b.key]]], [["trip", [a.key, d.key, b.key]]]]);
      expect(documents()).toEqual([a, d, b, c]);
    });

    it("lets a tab moved by a command join the group it comes to stand inside", async () => {
      await loadAsync(opened());
      group("trip", a, b);

      service.moveTab(c, service.layout().documents.id, 1, true);

      expect([documents(), members()]).toEqual([[a, c, b, d], [["trip", [a.key, c.key, b.key]]]]);
    });

    it("opens a new tab after a tab of a group in that group, and leaves an open one where it is", async () => {
      await loadAsync(opened());
      group("trip", a, b);

      service.openDocument(note("new"), false, b);
      service.openDocument(d, false, b);

      expect(members()).toEqual([["trip", [a.key, b.key, note("new").key]]]);
    });

    it("moves a tab behind the last of a group as it joins, from the other side of a split page too", async () => {
      await loadAsync(opened().splitGroup(d, opened().documents.id, PanelEdge.Right));
      group("trip", a, b);

      service.joinSet(d, "trip");
      service.joinSet(c, "trip");
      service.joinSet(b, "gone");

      expect([service.layout().firstDocuments.tabs, members()]).toEqual([[a, b, d, c], [["trip", [a.key, b.key, d.key, c.key]]]]);
    });

    it("moves a tab behind its group as it leaves, and drops the group with its last tab", async () => {
      await loadAsync(opened());
      group("trip", a, b);

      service.leaveSet(a);
      const left = [documents(), members()];
      service.leaveSet(b);
      const before = service.layout();
      service.leaveSet(c);

      expect(left).toEqual([[b, a, c, d], [["trip", [b.key]]]]);
      expect([members(), service.layout() === before]).toEqual([[], true]);
    });

    it("moves a whole group within its row and into the other side of a split page, keeping its order and its selected tab", async () => {
      await loadAsync(opened().activate(b));
      group("trip", a, b);
      const id = service.layout().documents.id;

      service.placeSet("trip", id, 4);
      const moved = documents();
      service.place(d, new SplitDropTarget(id, PanelEdge.Right));
      const right = service.layout().groupOf(d)?.id ?? Number.NaN;
      service.placeSet("trip", right, 0);
      const before = service.layout();
      service.placeSet("gone", right, 0);
      service.placeSet("trip", 99, 0);

      expect(moved).toEqual([c, d, a, b]);
      expect([service.layout().group(right)?.tabs, service.layout().group(right)?.active, members()]).toEqual([[a, b, d], b, [["trip", [a.key, b.key]]]]);
      expect(service.layout()).toBe(before);
    });

    it.each([
      ["behind a tab with a hidden one before it", ["y", "a", "b", "c", "d"], ["c", "d"], 1, ["y", "a", "c", "d", "b"]],
      ["at the end, behind a hidden one there", ["a", "b", "c", "d", "y"], ["a", "b"], 4, ["c", "d", "y", "a", "b"]],
      ["at the start, with a hidden tab in the group", ["y", "c", "x", "a", "b", "d"], ["x", "a", "b"], 0, ["y", "x", "a", "b", "c", "d"]]
    ])("puts a dragged group where the person sees it land while a module's tabs are hidden: %s", async (_: string, tabs: readonly string[], grouped: readonly string[], index: number, expected: readonly string[]) => {
      const named = (name: string): DocumentTab => name === "x" || name === "y" ? new DocumentTab("desktop.settings", name) : note(name);
      const placed = tabs.reduce((current, t) => current.openDocument(named(t)), Layout.createDefault(registry));
      await loadAsync(grouped.slice(0, 1).reduce((current, t) => current.activate(named(t)), placed));
      group("trip", ...grouped.map(named));
      service.setRegistry(new ViewRegistry(registry.views, ["notes.note"]));

      service.placeSet("trip", service.layout().documents.id, index);

      expect(documents()).toEqual(expected.map(named));
      expect([service.layout().documents.active?.name, service.available().documents.active]).toEqual(["notes.note", service.layout().documents.active]);
      expect(members()).toEqual([["trip", grouped.map(t => named(t).key)]]);
    });

    it.each(["tab", "group"])("puts a %s dropped before a group whose first tab is hidden in front of the whole group", async moved => {
      const hidden = new DocumentTab("desktop.settings");
      await loadAsync([hidden, a, b, c].reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)));
      group("trip", hidden, a);
      group("home", c);
      service.setRegistry(new ViewRegistry(registry.views, ["notes.note"]));
      const id = service.layout().documents.id;

      if (moved === "tab")
        service.place(c, new TabDropTarget(id, 0, null));
      else
        service.placeSet("home", id, 0);

      expect(documents()).toEqual([c, hidden, a, b]);
      expect(members()).toEqual([["trip", [hidden.key, a.key]], ...moved === "tab" ? [] : [["home", [c.key]]]]);
    });

    it("puts a dragged group into another side of a split page behind the tab the person sees, past a hidden one", async () => {
      const hidden = new DocumentTab("desktop.settings");
      await loadAsync(opened().splitGroup(c, opened().documents.id, PanelEdge.Right).openDocument(hidden).openDocument(d));
      const right = service.layout().groupOf(c)?.id ?? Number.NaN;
      service.place(c, new TabDropTarget(right, 9));
      service.place(d, new TabDropTarget(right, 9));
      group("trip", a, b);
      const before = service.layout().group(right)?.tabs;
      service.setRegistry(new ViewRegistry(registry.views, ["notes.note"]));

      service.placeSet("trip", right, 1);

      expect([before, service.layout().group(right)?.tabs]).toEqual([[hidden, c, d], [hidden, c, a, b, d]]);
    });

    it("gathers the tabs of a new group from both sides of a split page into the side that holds most of them, and leaves the other tabs in their groups", async () => {
      await loadAsync(opened().splitGroup(c, opened().documents.id, PanelEdge.Right));
      const right = service.layout().groupOf(c)?.id ?? Number.NaN;
      service.place(d, new TabDropTarget(right, 1));
      group("home", c, d);
      service.activate(c);

      service.makeSet([a, b, c], new TabSet("trip", "trip", TabSetColor.Red, false, [a.key, b.key, c.key]));

      expect(service.layout().documentGroups.map(t => t.tabs)).toEqual([[a, b, c], [d]]);
      expect([members(), service.layout().documents.active]).toEqual([[["home", [d.key]], ["trip", [a.key, b.key, c.key]]], c]);
    });

    it("gathers a new group into the first side where both hold as many, and changes nothing for tabs that are not open", async () => {
      await loadAsync(opened().splitGroup(d, opened().documents.id, PanelEdge.Right));
      service.activate(b);

      service.makeSet([d, a], new TabSet("trip", "trip", TabSetColor.Red, false, [d.key, a.key]));
      const made = [service.layout().documentGroups.map(t => t.tabs), members(), service.layout().documents.active];
      const before = service.layout();
      service.makeSet([], new TabSet("gone", "gone", TabSetColor.Red, false, []));

      expect(made).toEqual([[[a, d, b, c]], [["trip", [a.key, d.key]]], b]);
      expect([service.layout() === before, members().length]).toEqual([true, 1]);
    });

    it("saves the groups with the layout, restores them, and opens a layout saved without groups as before", async () => {
      await loadAsync(opened());
      group("trip", c, d);
      service.changeSets(t => t);
      vi.runAllTimers();
      await vi.waitFor(async () => expect(await store.readAsync()).toEqual({ ...opened().toJson(), tabSets: [{ id: "trip", name: "trip", color: "Blue", folded: false, tabs: [c.key, d.key] }] }));

      await service.loadAsync();
      const restored = members();
      await loadAsync(opened());

      expect([restored, members(), documents()]).toEqual([[["trip", [c.key, d.key]]], [], [a, b, c, d]]);
    });

    it("passes on a failure other than unreadable groups", async () => {
      const failure = new Error("read failed");
      vi.spyOn(LayoutReader, "readTabSets").mockImplementation(() => {
        throw failure;
      });
      await store.writeAsync(opened().toJson());

      await expect(service.loadAsync()).rejects.toBe(failure);
    });

    it("keeps the tabs and logs why when the saved groups can't be read", async () => {
      await store.writeAsync({ ...opened().toJson(), tabSets: [{ id: 3 }] });
      await service.loadAsync();

      expect([documents(), members(), service.isLoaded()]).toEqual([[a, b, c, d], [], true]);
      expect(bridge.errorsLogged).toEqual([[null, expect.stringMatching(/^The saved groups of tabs could not be read, so their tabs open without them: /u)]]);
    });
  });
});
