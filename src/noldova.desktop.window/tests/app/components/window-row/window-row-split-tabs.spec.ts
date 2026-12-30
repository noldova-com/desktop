/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, type WritableSignal, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

import { ModuleState, NotificationState } from "@noldova/desktop.protocol";
import { AppearanceService, Typography } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { WindowRowComponent } from "../../../../src/app/components/window-row/window-row.component";
import { WorkspaceComponent } from "../../../../src/app/components/workspace/workspace.component";
import { DockSide } from "../../../../src/app/enums/dock-side";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { UpdateStateKind } from "../../../../src/app/enums/update-state-kind";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { SplitDropTarget } from "../../../../src/app/models/layout/split-drop-target";
import type { SplitHandle } from "../../../../src/app/models/layout/split-handle";
import type { Tab } from "../../../../src/app/models/layout/tab";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { ModuleFailure } from "../../../../src/app/models/module-failure";
import { UpdateState } from "../../../../src/app/models/update-state";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { NotificationService } from "../../../../src/app/services/notification.service";
import { SearchService } from "../../../../src/app/services/search.service";
import { TabFocusService } from "../../../../src/app/services/tab-focus.service";
import { UpdateService } from "../../../../src/app/services/update.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { WindowTranslucencyService } from "../../../../src/app/services/window-translucency.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { GroundHoleFixture } from "../../../fixtures/ground-hole.fixture";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { NotificationsFixture } from "../../../fixtures/notifications.fixture";
import { PointerFixture } from "../../../fixtures/pointer.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

@Component({
  imports: [WindowRowComponent, WorkspaceComponent],
  template: `
    <nol-window-row [style.width.px]="width()" />
    <nol-workspace [style.width.px]="width()" [style.height.px]="600" />
  `
})
class SplitWindowComponent {
  public readonly width: WritableSignal<number> = signal(1500);
}

describe("The tab rows of a split window with browser-style document tabs", () => {
  const rows = new Map([["notes.note", "notes.tabRow"]]);
  const registry = new ViewRegistry([], ["notes.note"], rows);
  const { plan, todo } = LayoutFixture;
  const first = new DocumentTab("notes.note", "first");
  const lower = new DocumentTab("notes.note", "lower");
  let fixture: ComponentFixture<SplitWindowComponent>;
  let host: HTMLElement;
  let layout: LayoutService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: WindowPartHostService, useValue: new WindowPartHostFixture() },
        { provide: SearchService, useValue: { placeholder: signal("Search commands and settings") } },
        { provide: BuildTokens.statusBar, useValue: false },
        {
          provide: BuildTokens.menus, useValue: [MenuDeclarations.fromJson("notes", {
            places: [{ name: "notes.tabRow", title: "Notes tabs", shows: "menu" }],
            groups: [{ name: "notes.tabRowActions", place: "notes.tabRow", exclusive: false, items: [{ command: "notes.new", arguments: {} }] }]
          })]
        }
      ]
    });
  });

  afterEach(() => {
    AppearanceFixture.reset();
    PreloadBridgeFixture.remove();
  });

  function split(views: ViewRegistry = registry): Layout {
    const opened = [first, plan, todo, lower].reduce((current, t) => current.openDocument(t), Layout.createDefault(views));
    const beside = opened.splitGroup(todo, opened.documents.id, PanelEdge.Right);
    const right = DomFixture.present(beside.groupOf(todo)).id;
    return beside.splitGroup(lower, right, PanelEdge.Bottom);
  }

  function withMore(tab: DocumentTab): Layout {
    return [4, 5, 6].reduce((current, t) => current.openDocument(new DocumentTab("notes.note", `more ${t}`), false, tab), split());
  }

  async function renderAsync(
    platform: string,
    initial: Layout = split(),
    tabStyle: string = "browser",
    isElevated: boolean = false,
    views: ViewRegistry = registry,
    panelActions: boolean = false
  ): Promise<void> {
    TestBed.configureTestingModule({
      providers: [{
        provide: BuildTokens.titleBar,
        useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle, panelActions, leftDock: false, navigation: false }
      }]
    });
    PreloadBridgeFixture.install(platform).isElevated = isElevated;
    AppearanceFixture.apply();
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.new", "New note", "add", null, () => Promise.resolve(null))]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
    layout = await LayoutServiceFixture.prepareAsync(views, initial, 0, 0, null);
    fixture = TestBed.createComponent(SplitWindowComponent);
    host = DomFixture.host(fixture);
    await settleAsync();
    await settleAsync();
  }

  async function settleAsync(): Promise<void> {
    fixture.detectChanges();
    await new Promise(t => requestAnimationFrame(() => requestAnimationFrame(t)));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function widenAsync(width: number): Promise<void> {
    fixture.componentInstance.width.set(width);
    await settleAsync();
    await settleAsync();
  }

  function group(tab: Tab): HTMLElement {
    return DomFixture.one(host, `nol-tab-group[data-group="${DomFixture.present(layout.layout().groupOf(tab)).id}"]`);
  }

  function card(tab: Tab): HTMLElement {
    return DomFixture.one(group(tab), "nol-panel-card");
  }

  function bar(tab: Tab): HTMLElement {
    return DomFixture.closest(DomFixture.tabOf(host, tab), ".nol-tab-group-tabs");
  }

  function boxOf(element: Element): DOMRect {
    return element.getBoundingClientRect();
  }

  function box(selector: string): DOMRect {
    return boxOf(DomFixture.one(host, selector));
  }

  function isInRow(tab: Tab): boolean {
    return !Object.isNull(DomFixture.tabOf(host, tab).closest("nol-window-row"));
  }

  function keysIn(element: Element): readonly (string | null)[] {
    return [...element.querySelectorAll("nol-tab")].map(t => t.getAttribute("data-tab-key"));
  }

  function imageCentre(tab: Tab): number {
    return boxOf(DomFixture.one(DomFixture.tabOf(host, tab), ".nol-tab-icon, .nol-tab-image")).left + lengthOf("var(--nol-tab-image)") / 2;
  }

  function pillStart(tab: Tab): number {
    return boxOf(DomFixture.tabOf(host, tab)).left + lengthOf("var(--nol-tab-inset)") - lengthOf("var(--nol-border-width)");
  }

  function lengthOf(value: string): number {
    const probe = document.createElement("div");
    probe.style.width = value;
    host.append(probe);
    const width = boxOf(probe).width;
    probe.remove();
    return width;
  }

  function handleBetweenPages(): SplitHandle {
    return DomFixture.present(layout.geometry().handles.find(t => t.leadingLength > 0 && t.bounds.height > t.bounds.width));
  }

  for (const platform of ["win32", "darwin", "linux"])
    it(`puts the tab row of every group at the top above its own page and leaves a lower group its own, on ${platform}`, async () => {
      await renderAsync(platform);
      const [left, right] = [bar(first), bar(todo)];
      const start = box(".nol-window-row-start").right;

      expect([left, right].map(keysIn)).toEqual([[first.key, plan.key], [todo.key]]);
      expect([first, plan, todo, lower].map(isInRow)).toEqual([true, true, true, false]);
      expect(group(lower).contains(bar(lower))).toBe(true);
      expect([...host.querySelectorAll("nol-window-row nol-tab")].map(t => t.getAttribute("data-tab-key"))).toEqual([first.key, plan.key, todo.key]);
      AppearanceFixture.expectPixels(pillStart(todo), boxOf(card(todo)).left);
      expect(boxOf(DomFixture.tabOf(host, first)).left).toBeGreaterThanOrEqual(start);
      expect(boxOf(left).right).toBeLessThanOrEqual(boxOf(card(first)).right + 0.5);
      expect(boxOf(right).right).toBeLessThanOrEqual(box(".nol-window-row-middle").left + 0.5);
    });

  for (const platform of ["win32", "darwin"])
    it(`puts the tabs of a window that opens under the pointer above their own pages, on ${platform}`, async () => {
      await PointerFixture.moveToAsync(400, 16);
      try {
        await renderAsync(platform);
        await expect.poll(() => host.querySelectorAll(".nol-window-row-holding-tabs").length).toBe(1);
        await settleAsync();
        const held = [first, plan, todo].map(t => boxOf(DomFixture.tabOf(host, t))).map(t => [t.left, t.width]);
        AppearanceFixture.expectPixels(pillStart(todo), boxOf(card(todo)).left);

        await PointerFixture.leavePageAsync();
        await expect.poll(() => host.querySelectorAll(".nol-window-row-holding-tabs").length).toBe(0);
        await settleAsync();

        expect([first, plan, todo].map(t => boxOf(DomFixture.tabOf(host, t))).map(t => [t.left, t.width])).toEqual(held);
      }
      finally {
        await PointerFixture.leavePageAsync();
      }
    });

  it("draws a lower group's tabs as the top ones, the new-tab button right beside the last tab and the tab's image above the page's first button", async () => {
    await renderAsync("win32");
    const width = lengthOf("var(--nol-tab-max-width)");

    for (const tab of [plan, todo, lower]) {
      const last = boxOf(DomFixture.tabOf(host, tab));
      AppearanceFixture.expectPixels(last.width, width);
      AppearanceFixture.expectPixels(boxOf(DomFixture.one(bar(tab), ".nol-tab-group-row-end")).left, last.right);
    }
    const inside = imageCentre(lower) - boxOf(card(lower)).left - lengthOf("var(--nol-border-width)");
    AppearanceFixture.expectPixels(inside, lengthOf("calc(var(--nol-field-padding) + var(--nol-toolbar-button) / 2)"));
  });

  it("draws the rows' buttons as high as the tabs, with their corners and the fill of a tab under the pointer", async () => {
    await renderAsync("win32");
    const check = (tab: Tab, selector: string): void => {
      const button = DomFixture.one(bar(tab), selector);
      const pill = DomFixture.one(DomFixture.tabOf(host, tab), ".nol-tab-pill");
      const face = DomFixture.one(button, ".nol-icon-button-face");
      AppearanceFixture.expectPixels(boxOf(face).width, AppearanceFixture.toPixels(1.5));
      AppearanceFixture.expectPixels(boxOf(face).top, boxOf(pill).top);
      AppearanceFixture.expectPixels(boxOf(face).bottom, boxOf(pill).bottom);
      expect(getComputedStyle(face, "::before").borderTopLeftRadius).toBe(getComputedStyle(pill).borderTopLeftRadius);
      expect(getComputedStyle(button).getPropertyValue("--nol-toolbar-hover")).toBe(getComputedStyle(pill).getPropertyValue("--nol-hover"));
    };
    check(first, ".nol-tab-row-command");
    check(lower, ".nol-tab-row-command");
    check(lower, ".nol-tab-group-menu");
    layout.resizeSplit(handleBetweenPages(), 1000);
    for (const name of ["4", "5", "6", "7"])
      layout.openDocument(new DocumentTab("notes.note", `more ${name}`), false, lower);
    await settleAsync();
    await settleAsync();

    check(lower, ".nol-tab-row-command");
    check(lower, ".nol-tab-group-overflow");
  });

  it("moves the tabs with their page while the gap between two pages is dragged, in the same render", async () => {
    await renderAsync("darwin");
    const offset = (): number => boxOf(DomFixture.tabOf(host, todo)).left - boxOf(card(todo)).left;
    const [start, before] = [boxOf(card(todo)).left, offset()];
    const offsets: number[] = [];
    for (const step of [-6, 9, -14]) {
      const handle = handleBetweenPages();
      layout.resizeSplit(handle, handle.leadingLength + step);
      fixture.detectChanges();
      offsets.push(offset());
      expect(boxOf(bar(first)).right).toBeLessThanOrEqual(boxOf(card(first)).right + 0.5);
    }

    for (const moved of offsets)
      expect(moved).toBeCloseTo(before, 1);
    expect(boxOf(card(todo)).left).toBeLessThan(start);
  });

  for (const platform of ["win32", "darwin", "linux"])
    for (const isElevated of [false, true])
      it(`keeps the tab list and 2rem of drag region at a narrow last group, ${isElevated ? "elevated" : "not elevated"}, on ${platform}`, async () => {
        await renderAsync(platform, withMore(todo), "browser", isElevated);
        const handle = handleBetweenPages();
        layout.resizeSplit(handle, 1000);
        await settleAsync();
        await settleAsync();
        const list = boxOf(DomFixture.one(bar(todo), ".nol-tab-group-overflow"));
        const [middle, row] = [box(".nol-window-row-middle"), box("nol-window-row")];
        const needsRoom = isElevated && platform === "linux";

        AppearanceFixture.expectPixels(boxOf(card(todo)).width, lengthOf("var(--nol-document-min-size)"));
        expect(list.width).toBeGreaterThan(0);
        expect(list.left).toBeGreaterThanOrEqual((needsRoom ? boxOf(bar(first)).right : boxOf(card(todo)).left) - 0.5);
        expect(list.right).toBeLessThanOrEqual(middle.left + 0.5);
        AppearanceFixture.expectPixels(middle.width, AppearanceFixture.toPixels(2));
        expect(getComputedStyle(DomFixture.one(host, ".nol-window-row-middle")).getPropertyValue("app-region")).toBe("drag");
        expect(box(".nol-window-row-actions").right).toBeLessThanOrEqual(row.right + 0.5);
      });

  for (const [platform, inset] of [["win32", 138], ["darwin", 0], ["linux", 0]] as const)
    it(`keeps an update, the bell and a failed module whole before the window's controls at a narrow last group, on ${platform}`, async () => {
      const notifications = new NotificationsFixture();
      const modules = new WindowPartHostFixture();
      const update = signal(UpdateState.off);
      TestBed.configureTestingModule({
        providers: [
          { provide: NotificationService, useValue: notifications },
          { provide: UpdateService, useValue: { state: update } },
          { provide: WindowPartHostService, useValue: modules }
        ]
      });
      await renderAsync(platform, withMore(todo));
      const row = DomFixture.one(host, "nol-window-row");
      if (inset > 0)
        row.style.paddingRight = `${inset}px`;
      layout.resizeSplit(handleBetweenPages(), 1000);
      await settleAsync();
      const limit = (): number => host.querySelector("nol-window-controls")?.getBoundingClientRect().left ?? boxOf(row).right - inset;
      const check = (): void => {
        const list = boxOf(DomFixture.one(bar(todo), ".nol-tab-group-overflow"));
        const buttons = [...row.querySelectorAll(".nol-window-row-notices button")].map(boxOf);
        const middle = box(".nol-window-row-middle");
        expect(buttons.length).toBe(3);
        for (const [index, button] of buttons.entries()) {
          expect(button.width).toBeGreaterThanOrEqual(AppearanceFixture.toPixels(1.25));
          expect(button.left).toBeGreaterThanOrEqual((buttons[index - 1]?.right ?? middle.right) - 0.5);
          expect(button.right).toBeLessThanOrEqual(limit() + 0.5);
        }
        for (const text of row.querySelectorAll(".nol-window-row-notices [data-truncates]"))
          expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
        expect(middle.width).toBeGreaterThanOrEqual(AppearanceFixture.toPixels(2) - 0.5);
        expect(list.width).toBeGreaterThanOrEqual(AppearanceFixture.toPixels(1.5) - 0.5);
        expect(list.right).toBeLessThanOrEqual(middle.left + 0.5);
        expect(boxOf(bar(first)).right).toBeLessThanOrEqual(boxOf(bar(todo)).left + AppearanceFixture.toPixels(0.25));
      };

      try {
        await userEvent.hover(DomFixture.one(bar(todo), ".nol-tab-group-overflow"));
        await settleAsync();
        update.set(new UpdateState(UpdateStateKind.Ready, "1.3.0", null, null, null, false));
        notifications.stateValue.set(new NotificationState([NotificationsFixture.createNotification(1, "clock.alarm", "Alarm")], false, [], 0));
        modules.failures.set([new ModuleFailure("clock", "Clock", ModuleState.Failed, "Its runtime part failed to activate.", ["clock.face"])]);
        await settleAsync();
        await settleAsync();
        check();
        await userEvent.unhover(document.body);
        await settleAsync();
        await settleAsync();
        check();
      }
      finally {
        await userEvent.unhover(document.body);
      }
    });

  it("shows only the list of a group's tabs with room for less than 5rem, hands it the focus and takes it back, and keeps the page named", async () => {
    await renderAsync("win32");
    const actions = DomFixture.one(host, ".nol-window-row-actions");
    const tab = DomFixture.tabOf(host, todo);
    const isSeen = (element: Element): boolean => element.checkVisibility({ visibilityProperty: true }) && boxOf(element).width > 0;
    const read = (): readonly unknown[] => {
      const list = bar(todo).querySelector(".nol-tab-group-overflow");
      const panel = DomFixture.one(group(todo), "[role=tabpanel]");
      return [
        isSeen(tab), isSeen(DomFixture.one(bar(todo), ".nol-tab-row-command")), !Object.isNull(list) && isSeen(list),
        document.activeElement === tab ? "tab" : document.activeElement === list ? "list" : "none",
        document.getElementById(panel.getAttribute("aria-labelledby") ?? "none") === tab
      ];
    };
    const resizeAsync = async (width: string): Promise<void> => {
      actions.style.flex = width;
      await settleAsync();
      await settleAsync();
    };
    const room = boxOf(bar(todo)).width;
    tab.focus();
    const seen = [read()];
    await resizeAsync(`0 0 ${room - AppearanceFixture.toPixels(4)}px`);
    seen.push(read());
    TestBed.inject(TabFocusService).focus(todo);
    await settleAsync();
    seen.push(read());
    await resizeAsync("0 0 0px");
    seen.push(read());

    const compact = [false, false, true, "list", true];
    expect(seen).toEqual([[true, true, false, "tab", true], compact, compact, [true, true, false, "tab", true]]);
  });

  it("keeps the focus in a narrow group's row while its list takes the place of the Panel actions, is drawn again, and gives way to them", async () => {
    await renderAsync("win32", split(), "browser", false, registry, true);
    const actions = DomFixture.one(host, ".nol-window-row-actions");
    const room = boxOf(bar(todo)).width;
    const resizeAsync = async (rem: number | null): Promise<void> => {
      actions.style.flex = Object.isNull(rem) ? "0 0 0px" : `0 0 ${room - AppearanceFixture.toPixels(rem)}px`;
      await settleAsync();
      await settleAsync();
    };
    const list = (): Element | null => bar(todo).querySelector(".nol-tab-group-overflow");
    DomFixture.one(bar(todo), ".nol-tab-group-menu").focus();
    await resizeAsync(4);
    const drawn = [DomFixture.present(list())];
    expect(document.activeElement).toBe(drawn[0]);

    TestBed.inject(AppearanceService).setTypography(new Typography(15));
    await settleAsync();
    await settleAsync();
    drawn.push(DomFixture.present(list()));
    expect(document.activeElement).toBe(drawn[1]);
    TestBed.inject(CommandService).setCommands([]);
    await settleAsync();
    await settleAsync();
    drawn.push(DomFixture.present(list()));
    expect(document.activeElement).toBe(drawn[2]);
    expect(new Set(drawn).size).toBe(3);

    await resizeAsync(null);
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(DomFixture.tabOf(host, todo));
  });

  it("leaves the focus where the person took it while a group's row changes to its list", async () => {
    await renderAsync("win32");
    const actions = DomFixture.one(host, ".nol-window-row-actions");
    const elsewhere = document.createElement("input");
    host.append(elsewhere);
    DomFixture.tabOf(host, todo).focus();
    const observer = new ResizeObserver(() => elsewhere.focus());
    observer.observe(actions);
    actions.style.flex = `0 0 ${boxOf(bar(todo)).width - AppearanceFixture.toPixels(4)}px`;
    await settleAsync();
    await settleAsync();
    observer.disconnect();

    expect(bar(todo).querySelector(".nol-tab-group-overflow")).not.toBeNull();
    expect(document.activeElement).toBe(elsewhere);
  });

  for (const isRemoved of [false, true])
    it(`leaves the focus on the new-tab button when the person takes it there ${isRemoved ? "once" : "before"} the list of its row is gone`, async () => {
      await renderAsync("win32", withMore(todo));
      const row = bar(todo);
      const actions = DomFixture.one(host, ".nol-window-row-actions");
      const list = (): HTMLElement | null => row.querySelector<HTMLElement>(".nol-tab-group-overflow");
      actions.style.flex = `0 0 ${boxOf(row).width - AppearanceFixture.toPixels(9)}px`;
      await settleAsync();
      await settleAsync();
      const button = DomFixture.one(row, ".nol-tab-row-command");
      expect(button.checkVisibility()).toBe(true);
      DomFixture.present(list()).focus();
      expect(document.activeElement).toBe(list());

      const moves: boolean[] = [];
      const move = (): void => {
        if (moves.length > 0 || Object.isNull(list()) !== isRemoved)
          return;
        moves.push(isRemoved);
        button.focus();
      };
      const observer = isRemoved ? new MutationObserver(move) : new ResizeObserver(() => boxOf(row).width > AppearanceFixture.toPixels(10) && move());
      if (observer instanceof MutationObserver)
        observer.observe(row, { childList: true, subtree: true });
      else
        observer.observe(actions);
      actions.style.flex = "0 0 0px";
      await settleAsync();
      await settleAsync();
      observer.disconnect();

      expect(moves).toEqual([isRemoved]);
      expect(list()).toBeNull();
      expect(document.activeElement).toBe(button);
    });

  it("folds the menus into their button when they would take a narrow first group's tabs, and unfolds them once the group is wide again", async () => {
    await renderAsync("win32");
    const isFolded = (): boolean => !Object.isNull(host.querySelector(".nol-window-row-menu-bar-folded"));
    const seen = [isFolded()];
    const width = handleBetweenPages().leadingLength;
    for (const length of [0, width]) {
      layout.resizeSplit(handleBetweenPages(), length);
      await settleAsync();
      await settleAsync();
      seen.push(isFolded());
      expect(boxOf(bar(first)).width).toBeGreaterThan(lengthOf("var(--nol-icon-button-target)"));
    }

    expect(seen).toEqual([false, true, false]);
  });

  it("gives a group its row back when it leaves the top, and takes a row that comes to the top", async () => {
    await renderAsync("win32");
    layout.close(todo);
    await settleAsync();
    const risen = isInRow(lower);
    layout.close(first);
    layout.close(plan);
    await settleAsync();

    expect(risen).toBe(true);
    expect([...host.querySelectorAll("nol-window-row nol-tab")].map(t => t.getAttribute("data-tab-key"))).toEqual([lower.key]);
    expect(host.querySelectorAll(".nol-window-row-segment").length).toBe(1);
  });

  it("leaves the rows of the other groups with their pages for an app with panel tabs", async () => {
    await renderAsync("win32", split(), "panel");
    const gap = lengthOf("var(--nol-panel-card-margin)");

    expect([first, todo, lower].map(isInRow)).toEqual([true, false, false]);
    expect(host.querySelectorAll("[data-edges]").length).toBe(0);
    AppearanceFixture.expectPixels(boxOf(card(first)).left - box("nol-workspace").left, gap);
    AppearanceFixture.expectPixels(box("nol-workspace").right - boxOf(card(todo)).right, gap);
  });

  it("takes the pages to the window's edges, with no border and no corner there, and keeps the gap only between them", async () => {
    await renderAsync("win32", [first, plan].reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)));
    const read = (tab: Tab): readonly string[] => {
      const style = getComputedStyle(card(tab));
      return [
        style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth,
        style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius
      ];
    };
    const area = box("nol-workspace");
    const single = boxOf(card(first));
    const alone = read(first);
    layout.place(plan, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    await settleAsync();
    const [left, right] = [boxOf(card(first)), boxOf(card(plan))];
    const radius = getComputedStyle(card(plan)).borderTopLeftRadius;

    expect([single.left, single.right, single.bottom]).toEqual([area.left, area.right, area.bottom]);
    expect(alone).toEqual(["0px", "0px", "0px", "0px", "0px", "0px", "0px"]);
    expect([left.left, right.right, left.bottom, right.bottom]).toEqual([area.left, area.right, area.bottom, area.bottom]);
    AppearanceFixture.expectPixels(right.left - left.right, lengthOf("var(--nol-panel-card-gap)"));
    expect(Number.parseFloat(radius)).toBeGreaterThan(0);
    expect(read(first)).toEqual(["0px", "1px", "0px", "0px", radius, "0px", "0px"]);
    expect(read(plan)).toEqual(["1px", "0px", "0px", radius, "0px", "0px", "0px"]);
  });

  it("takes a dock and its icons to the window's edge too, with no line toward the pages", async () => {
    const views = new ViewRegistry(LayoutFixture.createRegistry().views, ["notes.note"], rows);
    await renderAsync("win32", Layout.createDefault(views).openDocument(first), "browser", false, views);
    const area = box("nol-workspace");
    const [files, changes] = [boxOf(card(LayoutFixture.files)), boxOf(card(LayoutFixture.changes))];
    layout.toggleDock(DockSide.Left);
    await settleAsync();
    const strip = DomFixture.one(host, ".nol-dock-strip");

    expect([files.left, changes.right, changes.bottom]).toEqual([area.left, area.right, area.bottom]);
    expect([boxOf(strip).left, boxOf(strip).bottom]).toEqual([area.left, area.bottom]);
    expect(strip.getAttribute("data-edges")).toBe("Left Bottom");
    const style = getComputedStyle(strip);
    expect([style.borderTopWidth, style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth]).toEqual(["0px", "0px", "0px", "0px"]);
  });

  it("clears a translucent window's ground up to the window's edges behind a page that touches them", async () => {
    await renderAsync("win32");
    const release = TestBed.inject(WindowTranslucencyService).request("notes");
    await settleAsync();
    const area = box("nol-workspace");
    const holeOf = (tab: Tab): DOMRect => {
      const hole = getComputedStyle(new GroundHoleFixture(host, layout, tab).hole);
      const [x, y, width, height] = [hole.x, hole.y, hole.width, hole.height].map(t => Number.parseFloat(t));
      return new DOMRect(area.left + (x ?? Number.NaN), area.top + (y ?? Number.NaN), width, height);
    };
    const [left, right] = [holeOf(first), holeOf(todo)];
    release();

    expect(left.left).toBeLessThan(area.left);
    expect(left.bottom).toBeGreaterThan(area.bottom);
    AppearanceFixture.expectPixels(left.right, boxOf(card(first)).right);
    AppearanceFixture.expectPixels(right.left, boxOf(card(todo)).left);
    AppearanceFixture.expectPixels(right.bottom, boxOf(card(todo)).bottom);
    expect(right.right).toBeGreaterThan(area.right);
  });

  it("follows the window's width with several rows", async () => {
    await renderAsync("linux");
    for (const width of [900, 1300]) {
      await widenAsync(width);
      AppearanceFixture.expectPixels(pillStart(todo), boxOf(card(todo)).left);
      expect(boxOf(bar(todo)).right).toBeLessThanOrEqual(box(".nol-window-row-middle").left + 0.5);
    }
  });
});
