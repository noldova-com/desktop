/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import { DockSide } from "../../../src/app/enums/dock-side";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { TabSetColor } from "../../../src/app/enums/tab-set-color";
import { GroupDropTarget } from "../../../src/app/models/layout/group-drop-target";
import { Layout } from "../../../src/app/models/layout/layout";
import { SideDropTarget } from "../../../src/app/models/layout/side-drop-target";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import type { Tab } from "../../../src/app/models/layout/tab";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { TabDropTarget } from "../../../src/app/models/layout/tab-drop-target";
import { TabPairDropTarget } from "../../../src/app/models/layout/tab-pair-drop-target";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { TabSet } from "../../../src/app/models/layout/tab-set";
import { ViewType } from "../../../src/app/models/layout/view-type";
import { ShellViews } from "../../../src/app/models/shell-views";
import { WindowPoint } from "../../../src/app/models/window-point";
import { LayoutStoreService } from "../../../src/app/services/layout-store.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { TabDragService } from "../../../src/app/services/tab-drag.service";
import { TabFocusService } from "../../../src/app/services/tab-focus.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";

class PointerCase {
  public readonly name: string;
  public readonly x: number;
  public readonly y: number;

  public constructor(name: string, x: number, y: number = 0) {
    this.name = name;
    this.x = x;
    this.y = y;
  }
}

class CancelCase {
  public readonly name: string;
  public readonly isDropBefore: boolean;
  public readonly hovered: number | null;

  public constructor(name: string, isDropBefore: boolean, hovered: number | null) {
    this.name = name;
    this.isDropBefore = isDropBefore;
    this.hovered = hovered;
  }
}

describe("TabDragService", () => {
  beforeEach(() => {
    PreloadBridgeFixture.install();
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  const registry = LayoutFixture.createRegistry();
  let layout: LayoutService;
  let drag: TabDragService;
  let root: HTMLElement;
  let under: Element | null;

  beforeEach(async () => {
    layout = TestBed.inject(LayoutService);
    drag = TestBed.inject(TabDragService);
    layout.setRegistry(registry);
    const prepared = Layout.createDefault(registry).openView(LayoutFixture.search, registry).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo);
    await TestBed.inject(LayoutStoreService).writeAsync(prepared.toJson());
    await layout.loadAsync();
    root = document.createElement("div");
    root.innerHTML = [
      "<div data-drop-group=\"1\"><div data-drop-tabs><span class=\"files\" data-tab-index=\"0\"></span><span class=\"search\" data-tab-index=\"1\"></span>",
      "<span class=\"close nol-tab-close\"></span><span class=\"sound nol-tab-button\"></span><span class=\"actions\"></span></div><div class=\"body\"></div></div>",
      "<div data-drop-group=\"0\"><div data-drop-tabs><span class=\"plan\" data-tab-index=\"0\"></span><span class=\"todo\" data-tab-index=\"1\"></span>",
      "<span class=\"rest\"></span></div></div>",
      "<div data-drop-group=\"2\"><div data-drop-tabs><span class=\"changes\" data-tab-index=\"0\"></span></div></div>",
      "<div data-drop-plate data-drop-group=\"2\"><span class=\"arrow\" data-direction=\"Top\"></span><span class=\"center\" data-direction=\"Center\"></span>",
      "<span class=\"gap\"></span></div>",
      "<div data-drop-plate data-drop-group=\"0\"><span class=\"documents-arrow\" data-direction=\"Left\"></span><span class=\"documents-center\" data-direction=\"Center\"></span></div>",
      "<div data-drop-plate data-drop-group=\"9\"><span class=\"stale\" data-direction=\"Left\"></span></div>",
      "<span class=\"side\" data-drop-side=\"Bottom\"></span><span class=\"unknown\" data-drop-side=\"Top\"></span>",
      "<span class=\"outside\"></span>",
      "<div data-drop-group=\"1\" data-drop-tabs><span class=\"vertical\" data-drop-before=\"1:0\" data-drop-after=\"1:1\" data-drop-axis=\"vertical\"></span>",
      "<span class=\"horizontal\" data-drop-before=\"2:0\" data-drop-after=\"2:1\" data-drop-axis=\"horizontal\"></span>",
      "<span class=\"gone\" data-drop-before=\"9:0\" data-drop-after=\"9:1\" data-drop-axis=\"vertical\"></span></div>",
      "<div data-drop-group=\"0\" data-drop-tabs data-drop-axis=\"vertical\"><span class=\"listed-plan\" data-tab-index=\"0\"></span>",
      "<span class=\"listed-todo\" data-tab-index=\"1\"></span><span class=\"below\"></span></div>"
    ].join(String.empty);
    document.body.append(root);
    for (const marker of root.querySelectorAll<HTMLElement>("[data-tab-index], [data-drop-before]")) {
      marker.style.display = "inline-block";
      marker.style.width = "100px";
      marker.style.height = "20px";
    }
    under = null;
    vi.spyOn(document, "elementFromPoint").mockImplementation(() => under);
  });

  afterEach(() => {
    root.remove();
    vi.restoreAllMocks();
  });

  function element(name: string): HTMLElement {
    return DomFixture.one(root, `.${name}`);
  }

  function start(tab: Tab, from: Element = element("files"), button: number = 0, setId: string | null = null): void {
    const event = new PointerEvent("pointerdown", { pointerId: 1, button, clientX: 10, clientY: 10, bubbles: true });
    from.addEventListener("pointerdown", () => drag.begin(tab, event, setId), { once: true });
    from.dispatchEvent(event);
  }

  function moveWithin(name: string, x: number, y: number): void {
    under = element(name);
    const bounds = under.getBoundingClientRect();
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: bounds.left + x, clientY: bounds.top + y }));
  }

  function moveOver(name: string | null, x: number = 50): void {
    under = Object.isNull(name) ? null : element(name);
    const left = Object.isNull(under) ? 0 : under.getBoundingClientRect().left;
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: left + x, clientY: 40 }));
  }

  it("starts dragging past the threshold with the primary button and not from a tab's own buttons or another mouse button", () => {
    start(LayoutFixture.files, element("close"));
    moveOver("side");
    expect(drag.dragging()).toBeNull();

    start(LayoutFixture.files, element("sound"));
    moveOver("side");
    expect(drag.dragging()).toBeNull();

    start(LayoutFixture.files, element("files"), 2);
    moveOver("side");
    expect(drag.dragging()).toBeNull();

    start(LayoutFixture.files);
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 11, clientY: 11 }));
    expect(drag.dragging()).toBeNull();
    moveOver("side");
    expect(drag.dragging()).toEqual(LayoutFixture.files);
    expect(document.body.classList.contains("nol-tab-dragging")).toBe(true);
    expect(drag.pointerY()).toBe(40);

    start(LayoutFixture.search, document.body);
    expect(drag.dragging()).toBeNull();
    expect(document.body.classList.contains("nol-tab-dragging")).toBe(false);
  });

  it("targets a side guide, a plate's arrows and center and the tab strip for a view", () => {
    start(LayoutFixture.files);
    moveOver("side");
    expect(drag.target()).toEqual(new SideDropTarget(DockSide.Bottom));
    moveOver("unknown");
    expect(drag.target()).toBeNull();
    moveOver("arrow");
    expect(drag.target()).toEqual(new SplitDropTarget(2, PanelEdge.Top));
    expect(drag.hoveredGroup()).toBe(2);
    moveOver("center");
    expect(drag.target()).toEqual(new GroupDropTarget(2));
    moveOver("gap");
    expect(drag.target()).toBeNull();
    moveOver("stale");
    expect(drag.target()).toBeNull();
    expect(drag.hoveredGroup()).toBeNull();
    moveOver("search", 10);
    expect(drag.target()).toEqual(new TabDropTarget(1, 1, null));
    expect(drag.isDropBefore(1, 1)).toBe(true);
    expect(drag.hoveredGroup()).toBeNull();
    moveOver("search", 90);
    expect(drag.target()).toEqual(new TabDropTarget(1, 2, null));
    moveOver("rest");
    expect(drag.target()).toEqual(new TabDropTarget(0, 2, null));
    moveOver("rest");
    expect(drag.target()).toEqual(new TabDropTarget(0, 2, null));
    moveOver("actions");
    expect([drag.target(), drag.hoveredGroup()]).toEqual([new TabDropTarget(1, 2, null), null]);
    moveOver("body");
    expect(drag.target()).toBeNull();
    expect(drag.hoveredGroup()).toBe(1);
    moveOver("outside");
    expect(drag.target()).toBeNull();
    moveOver("search", 10);
    moveOver(null);
    expect([drag.target(), drag.hoveredGroup(), drag.dragging()]).toEqual([null, null, LayoutFixture.files]);
  });

  it("takes the after half of a tab or a horizontal strip icon from the left in a right-to-left row", () => {
    root.dir = "rtl";
    start(LayoutFixture.files);
    const targets: unknown[] = [];
    for (const point of [new PointerCase("files", 10), new PointerCase("files", 90), new PointerCase("search", 10), new PointerCase("search", 90)]) {
      moveOver(point.name, point.x);
      targets.push(drag.target());
    }
    for (const x of [30, 70]) {
      moveWithin("horizontal", x, 5);
      targets.push(drag.target());
    }

    expect(targets).toEqual([new TabDropTarget(1, 1, null), new TabDropTarget(1, 0, null), new TabDropTarget(1, 2, null), new TabDropTarget(1, 1, null), new TabDropTarget(2, 1), new TabDropTarget(2, 0)]);
  });

  it("targets the place above or below a tab of a list, by the half of its height the pointer is in, and the end of the list below the tabs", () => {
    start(LayoutFixture.plan, element("plan"));
    const targets: unknown[] = [];
    for (const point of [new PointerCase("listed-todo", 90, 5), new PointerCase("listed-todo", 10, 15), new PointerCase("listed-plan", 90, 5), new PointerCase("below", 1, 1)]) {
      moveWithin(point.name, point.x, point.y);
      targets.push(drag.target());
    }

    expect(targets).toEqual([new TabDropTarget(0, 1, null), new TabDropTarget(0, 2, null), new TabDropTarget(0, 0, null), new TabDropTarget(0, 2, null)]);
  });

  it("targets the place before or after a strip icon along the strip's axis, for a group that takes the tab", () => {
    start(LayoutFixture.changes);
    const targets: (unknown)[] = [];
    for (const point of [new PointerCase("vertical", 90, 5), new PointerCase("vertical", 10, 15), new PointerCase("horizontal", 30, 15), new PointerCase("horizontal", 70, 5),
      new PointerCase("gone", 50, 5)]) {
      moveWithin(point.name, point.x, point.y);
      targets.push(drag.target());
    }
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    start(LayoutFixture.plan, element("plan"));
    moveWithin("vertical", 50, 5);

    expect(targets).toEqual([new TabDropTarget(1, 0), new TabDropTarget(1, 1), new TabDropTarget(2, 0), new TabDropTarget(2, 1), null]);
    expect(drag.target()).toBeNull();
  });

  it("places the tab where it is dropped and changes nothing without a target", () => {
    start(LayoutFixture.files);
    moveOver("side");
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(layout.layout().sideOf(layout.layout().groupOf(LayoutFixture.files)?.id ?? -1)).toBe(DockSide.Bottom);
    expect(drag.dragging()).toBeNull();
    expect(drag.target()).toBeNull();

    const before = layout.layout();
    start(LayoutFixture.search);
    moveOver("outside");
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(layout.layout()).toBe(before);

    start(LayoutFixture.search);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(layout.layout()).toBe(before);
  });

  it("moves a tab into another group's row at the place before the tab under the pointer", () => {
    start(LayoutFixture.files);
    moveOver("changes", 10);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(layout.layout().group(2)?.tabs).toEqual([LayoutFixture.files, LayoutFixture.changes]);
  });

  it("moves a tab into a group whose own tabs no module registers", () => {
    layout.setRegistry(new ViewRegistry(registry.views.filter(t => t.name !== LayoutFixture.changes.name), ["notes.note"]));
    start(LayoutFixture.files);
    moveOver("changes", 10);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(layout.layout().group(2)?.tabs).toEqual([LayoutFixture.changes, LayoutFixture.files]);
  });

  it("places nothing and moves no focus on a drop for a document or a view closed during its drag", () => {
    const focus = vi.spyOn(TestBed.inject(TabFocusService), "focus");
    start(LayoutFixture.plan, element("plan"));
    moveOver("todo", 90);
    layout.close(LayoutFixture.plan);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    start(LayoutFixture.files);
    moveOver("changes", 10);
    layout.close(LayoutFixture.files);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect([layout.layout().isOpen(LayoutFixture.plan), layout.layout().isOpen(LayoutFixture.files), layout.layout().group(0)?.tabs, layout.layout().group(2)?.tabs, drag.dragging()])
      .toEqual([false, false, [LayoutFixture.todo], [LayoutFixture.changes], null]);
    expect(focus).not.toHaveBeenCalled();
  });

  it("cancels on Escape, a cancelled pointer, a lost capture, a lost window focus or a move with no button pressed, and ignores other keys", () => {
    const before = layout.layout();
    const cancels: (() => void)[] = [
      () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })),
      () => document.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 })),
      () => window.dispatchEvent(new FocusEvent("blur")),
      () => document.documentElement.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 1 })),
      () => document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 0 }))
    ];
    for (const cancel of cancels) {
      for (const shown of [new CancelCase("search", true, null), new CancelCase("body", false, 1)]) {
        start(LayoutFixture.files);
        moveOver(shown.name, 10);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
        expect([drag.dragging(), drag.isDropBefore(1, 1), drag.hoveredGroup()]).toEqual([LayoutFixture.files, shown.isDropBefore, shown.hovered]);
        cancel();
        expect([drag.dragging(), drag.target(), drag.isDropBefore(1, 1), drag.hoveredGroup()]).toEqual([null, null, false, null]);
        document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
        expect(layout.layout()).toBe(before);
      }
    }

    start(LayoutFixture.files);
    const early = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(early);
    expect(early.defaultPrevented).toBe(false);
  });

  it("targets the docks for the Tabs view, and nowhere among the documents", () => {
    const views = new ViewRegistry([...registry.views, new ViewType(ShellViews.tabsTab.name, DockSide.Left, false)], ["notes.note"]);
    layout.setRegistry(views);
    layout.openView(ShellViews.tabsTab);
    start(ShellViews.tabsTab);
    const targets: unknown[] = [];
    for (const name of ["documents-center", "documents-arrow", "todo", "rest", "listed-plan", "below", "center", "side"]) {
      moveOver(name, 10);
      targets.push(drag.target());
    }
    moveOver("documents-center");
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(targets).toEqual([null, null, null, null, null, null, new GroupDropTarget(2), new SideDropTarget(DockSide.Bottom)]);
    expect(layout.layout().sideOf(layout.layout().groupOf(ShellViews.tabsTab)?.id ?? -1)).toBe(DockSide.Left);
  });

  it("targets a document group's plate and tab strip for a document, and never a side guide or a views group", () => {
    start(LayoutFixture.plan, element("plan"));
    moveOver("side");
    expect(drag.dragging()).toEqual(LayoutFixture.plan);
    expect(drag.target()).toBeNull();
    moveOver("center");
    expect(drag.target()).toBeNull();
    moveOver("arrow");
    expect(drag.target()).toBeNull();
    moveOver("files");
    expect(drag.target()).toBeNull();
    moveOver("documents-arrow");
    expect(drag.target()).toEqual(new SplitDropTarget(0, PanelEdge.Left));
    moveOver("documents-center");
    expect(drag.target()).toEqual(new GroupDropTarget(0));
    moveOver("todo", 90);
    expect(drag.target()).toEqual(new TabDropTarget(0, 2, null));
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(layout.layout().documents.tabs).toEqual([LayoutFixture.todo, LayoutFixture.plan]);
  });

  it("stops following the pointer once its injector is destroyed, so a later release places nothing", () => {
    const before = layout.layout();
    start(LayoutFixture.files);
    moveOver("side");
    const isDragging = !Object.isNull(drag.dragging());

    TestBed.resetTestingModule();
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect([isDragging, drag.dragging(), drag.target(), layout.layout()]).toEqual([true, null, null, before]);
  });

  describe("with groups of tabs", () => {
    const { plan, todo, settings } = LayoutFixture;

    function drop(): void {
      document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    }

    function group(tabs: readonly Tab[], isFolded: boolean = false): void {
      layout.changeSets(t => t.with(new TabSet("trip", "Trip", TabSetColor.Blue, isFolded, tabs.map(u => u.key))));
    }

    function addHead(id: string = "trip"): void {
      const head = document.createElement("span");
      head.className = `head-${id}`;
      head.dataset["tabSet"] = id;
      head.style.cssText = "display: inline-block; width: 100px; height: 20px;";
      element("plan").before(head);
    }

    function targets(name: string, ...places: readonly number[]): readonly unknown[] {
      return places.map(t => {
        moveOver(name, t);
        return drag.target();
      });
    }

    it("pairs a tab with the one it is over the middle of, and lands beside it at the edges", () => {
      element("plan").dataset["pairs"] = "true";
      start(todo, element("todo"));
      const found = targets("plan", 10, 50, 90);
      moveOver("plan", 50);
      const shown = [drag.partner(), drag.isDropBefore(0, 0), drag.isDropBefore(0, 1), drag.targetSet()];
      drop();

      expect(found).toEqual([new TabDropTarget(0, 0, null), new TabPairDropTarget(0, 1, plan), new TabDropTarget(0, 1, null)]);
      expect(shown).toEqual([plan, false, false, null]);
      expect([layout.tabSets().sets.map(t => t.keys), layout.layout().documents.tabs, drag.partner()]).toEqual([[[plan.key, todo.key]], [plan, todo], null]);
    });

    it("pairs a tab neither with itself, with one that can't be paired nor with one of a group", () => {
      element("plan").dataset["pairs"] = "true";
      start(plan, element("plan"));
      const own = targets("plan", 50);
      const unpaired = targets("todo", 60);
      start(todo, element("todo"));
      group([plan]);
      const grouped = targets("plan", 50, 60);

      expect([own, unpaired, grouped]).toEqual([[new TabDropTarget(0, 0, null)], [new TabDropTarget(0, 2, null)], [new TabDropTarget(0, 0, "trip"), new TabDropTarget(0, 1, "trip")]]);
      expect(drag.targetSet()).toBe("trip");
    });

    it("puts a tab over the start of a group's name before the group, and over the rest into it, at the front while it is open and at the end while it is folded", () => {
      layout.openDocument(settings);
      group([plan, todo]);
      addHead();
      addHead("gone");
      start(settings, element("todo"));
      const unfolded = targets("head-trip", 10, 60);
      group([plan, todo], true);
      const folded = targets("head-trip", 60);

      expect([unfolded, folded, targets("head-gone", 60)]).toEqual([[new TabDropTarget(0, 0, null), new TabDropTarget(0, 0, "trip")], [new TabDropTarget(0, 2, "trip")], [null]]);
    });

    it("measures a list's group name by its height", () => {
      group([plan]);
      addHead();
      element("listed-plan").before(element("head-trip"));
      start(todo, element("todo"));
      moveWithin("head-trip", 90, 2);
      const above = drag.target();
      moveWithin("head-trip", 10, 15);

      expect([above, drag.target()]).toEqual([new TabDropTarget(0, 0, null), new TabDropTarget(0, 0, "trip")]);
    });

    it("moves a whole group between the others and to the end, never into another group or itself, and nowhere outside the tabs", () => {
      layout.openDocument(settings);
      layout.changeSets(t => t.with(new TabSet("home", "Home", TabSetColor.Red, false, [plan.key, todo.key])));
      layout.changeSets(t => t.with(new TabSet("trip", "Trip", TabSetColor.Blue, false, [settings.key])));
      addHead();
      addHead("home");
      start(settings, element("todo"), 0, "trip");
      const found = [...targets("todo", 10, 90), ...targets("head-home", 10, 90), ...targets("head-trip", 50), ...targets("rest", 5), ...targets("side", 5), ...targets("body", 5)];
      const dragged = drag.draggedSet();
      moveOver("plan", 10);
      drop();

      expect(found).toEqual([new TabDropTarget(0, 0, null), new TabDropTarget(0, 2, null), new TabDropTarget(0, 0, null), new TabDropTarget(0, 2, null), null, new TabDropTarget(0, 3, null), null, null]);
      expect([dragged, drag.draggedSet(), layout.layout().documents.tabs]).toEqual(["trip", null, [settings, plan, todo]]);
    });

    it("moves a whole group beside a tab without a group, and leaves it where it is when it is dropped nowhere", () => {
      group([todo]);
      start(todo, element("todo"), 0, "trip");
      moveOver("outside");
      drop();
      const before = layout.layout().documents.tabs;
      start(todo, element("todo"), 0, "trip");
      const found = targets("plan", 90, 10);
      drop();

      expect([before, found, layout.layout().documents.tabs]).toEqual([[plan, todo], [new TabDropTarget(0, 1, null), new TabDropTarget(0, 0, null)], [todo, plan]]);
    });
  });

  it("hands a tab dragged out of the window to its carrier, and takes it back when the pointer returns or the drag is cancelled", () => {
    const heard: string[] = [];
    let isCarried = true;
    drag.follow({
      canCarry: () => isCarried,
      over: (t, setId) => heard.push(Object.isNull(t) ? "back" : `over ${String(t.x)} ${String(t.y)} ${String(setId)}`),
      drop: (tabs, setId, point, grab) => heard.push(`drop ${tabs.map(t => t.key).join(" ")} ${String(setId)} ${String(point.x)} ${String(point.y)} ${String(grab.x)} ${String(grab.y)}`)
    });
    const leave = (x: number, y: number): void => {
      under = null;
      document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: x, clientY: y, screenX: x + 500, screenY: y + 300 }));
    };
    const before = layout.layout();
    start(LayoutFixture.plan, element("plan"));
    moveOver("todo", 90);
    leave(-20, 15);
    const outside = [drag.target(), drag.hoveredGroup(), drag.dragging()];
    moveOver("todo", 90);
    const returned = drag.target();
    leave(-30, 15);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    start(LayoutFixture.plan, element("plan"));
    leave(20, document.documentElement.clientHeight);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    isCarried = false;
    start(LayoutFixture.files);
    leave(document.documentElement.clientWidth, 15);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(outside).toEqual([null, null, LayoutFixture.plan]);
    expect(returned).toEqual(new TabDropTarget(0, 2, null));
    expect(heard).toEqual(["over 480 315 null", "back", "over 470 315 null", "back", `over 520 ${String(document.documentElement.clientHeight + 300)} null`,
      `drop ${LayoutFixture.plan.key} null 520 ${String(document.documentElement.clientHeight + 300)} 10 10`]);
    expect([layout.layout(), drag.dragging()]).toEqual([before, null]);
  });

  it("follows only the pointer that pressed the tab, and gives it back once the drag ends", () => {
    const root = document.documentElement;
    vi.spyOn(root, "hasPointerCapture").mockReturnValue(true);
    const released = vi.spyOn(root, "releasePointerCapture").mockImplementation(() => undefined);
    start(LayoutFixture.plan, element("plan"));
    moveOver("todo", 90);
    const target = drag.target();
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    const during = [drag.target(), released.mock.calls.length];
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(during).toEqual([target, 0]);
    expect([drag.dragging(), released.mock.calls]).toEqual([null, [[1]]]);
  });

  it("hands a whole dragged group to the carrier", () => {
    const dropped: unknown[] = [];
    layout.changeSets(t => t.with(new TabSet("trip", "Trip", TabSetColor.Blue, false, [LayoutFixture.plan.key, LayoutFixture.todo.key])));
    drag.follow({ canCarry: () => true, over: (_point, setId) => dropped.push(setId), drop: (tabs, setId) => dropped.push(tabs, setId) });
    start(LayoutFixture.plan, element("plan"), 0, "trip");
    under = null;
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: -20, clientY: 15 }));
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(dropped).toEqual(["trip", [LayoutFixture.plan, LayoutFixture.todo], "trip"]);
  });

  it("hands only the tabs a dragged group shows to the carrier while a module is off", () => {
    const dropped: unknown[] = [];
    layout.openDocument(LayoutFixture.settings);
    layout.changeSets(t => t.with(new TabSet("trip", "Trip", TabSetColor.Blue, false, [LayoutFixture.plan.key, LayoutFixture.settings.key])));
    layout.setRegistry(new ViewRegistry(layout.registry().views, ["notes.note"]));
    drag.follow({ canCarry: () => true, over: () => undefined, drop: tabs => dropped.push(tabs) });
    start(LayoutFixture.plan, element("plan"), 0, "trip");
    under = null;
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: -20, clientY: 15 }));
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    expect(dropped).toEqual([[LayoutFixture.plan]]);
  });

  it("shows where a tab of another window would land in a tab strip, and nothing beside one or during a drag of its own", () => {
    const at = (name: string | null, x: number): unknown => {
      under = Object.isNull(name) ? null : element(name);
      return drag.showArriving(LayoutFixture.plan, new WindowPoint((under?.getBoundingClientRect().left ?? 0) + x, 5));
    };
    const targets = [at("todo", 5), at("todo", 95), at("rest", 1), at("documents-center", 5), at("files", 5), at(null, 5)];
    at("todo", 5);
    const shown = drag.target();
    drag.showArriving(LayoutFixture.plan, null);
    const cleared = drag.target();
    start(LayoutFixture.files);
    moveOver("side");

    expect(targets).toEqual([new TabDropTarget(0, 1, null), new TabDropTarget(0, 2, null), new TabDropTarget(0, 2, null), null, null, null]);
    expect([shown, cleared]).toEqual([new TabDropTarget(0, 1, null), null]);
    expect([at("todo", 5), drag.target()]).toEqual([null, new SideDropTarget(DockSide.Bottom)]);
  });

  it("shows a group of another window beside a tab without a group and beside a whole group, never inside one", () => {
    const at = (name: string, share: number, isSet: boolean): unknown => {
      under = element(name);
      const bounds = under.getBoundingClientRect();
      return drag.showArriving(new DocumentTab("notes.note", "arriving"), new WindowPoint(bounds.left + bounds.width * share, 5), isSet);
    };
    const alone = [at("todo", 0.45, true), at("todo", 0.55, true)];
    layout.changeSets(t => t.with(new TabSet("trip", "Trip", TabSetColor.Blue, false, [LayoutFixture.plan.key, LayoutFixture.todo.key])));
    const grouped = [at("plan", 0.9, true), at("todo", 0.1, true), at("todo", 0.9, true), at("todo", 0.1, false)];

    expect(alone).toEqual([new TabDropTarget(0, 1, null), new TabDropTarget(0, 2, null)]);
    expect(grouped).toEqual([new TabDropTarget(0, 2, null), new TabDropTarget(0, 0, null), new TabDropTarget(0, 2, null), new TabDropTarget(0, 1, "trip")]);
  });
});
