/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, type Signal, computed, inject, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type {} from "@vitest/browser-playwright";
import { userEvent } from "vitest/browser";

import { ModuleState, NotificationState } from "@noldova/desktop.protocol";
import { AppearanceService, DefaultTheme, ModePreference, ThemeMode, Typography } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { TabGroupComponent } from "../../../../src/app/components/tab-group/tab-group.component";
import { WindowRowComponent } from "../../../../src/app/components/window-row/window-row.component";
import { DocumentMarkerPlacement } from "../../../../src/app/enums/document-marker-placement";
import { UpdateStateKind } from "../../../../src/app/enums/update-state-kind";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { DocumentLook } from "../../../../src/app/models/document-look";
import type { GroupFrame } from "../../../../src/app/models/layout/group-frame";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { ModuleFailure } from "../../../../src/app/models/module-failure";
import { UpdateState } from "../../../../src/app/models/update-state";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { NotificationService } from "../../../../src/app/services/notification.service";
import { SearchService } from "../../../../src/app/services/search.service";
import { TabLabelService } from "../../../../src/app/services/tab-label.service";
import { TabRenameService } from "../../../../src/app/services/tab-rename.service";
import { UpdateService } from "../../../../src/app/services/update.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { NotificationsFixture } from "../../../fixtures/notifications.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

@Component({
  imports: [WindowRowComponent, TabGroupComponent],
  template: `
    <nol-window-row />
    <div class="workspace">
      @for (frame of frames(); track frame.group.id) {
        <nol-tab-group [frame]="frame" />
      }
    </div>
  `,
  styles: ["nol-window-row { width: 1600px; } .workspace { position: relative; width: 1600px; height: 800px; }"]
})
class WindowHostComponent {
  private readonly layout: LayoutService = inject(LayoutService);

  public readonly frames: Signal<readonly GroupFrame[]> = computed(() => this.layout.geometry().frames);
}

describe("The browser-style document tabs in the window row", () => {
  const registry = new ViewRegistry(LayoutFixture.createRegistry().views, ["notes.note", "desktop.settings"], new Map([["notes.note", "notes.tabRow"]]), new Set(["notes.note"]));
  let fixture: ComponentFixture<WindowHostComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SearchService, useValue: { placeholder: signal("Search commands and settings") } },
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
    document.querySelector(".cdk-overlay-container")?.replaceChildren();
  });

  function useTitleBar(tabStyle: string, panelActions: boolean): void {
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle, panelActions } }] });
  }

  function leaveOutStatusBar(notifications: NotificationsFixture, modules: WindowPartHostFixture = new WindowPartHostFixture()): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: BuildTokens.statusBar, useValue: false },
        { provide: NotificationService, useValue: notifications },
        { provide: WindowPartHostService, useValue: modules }
      ]
    });
  }

  function notes(count: number): Layout {
    return Array.from({ length: count }, (_, index) => new DocumentTab("notes.note", `note ${index}`)).reduce((current, t) => current.openDocument(t), Layout.createDefault(registry));
  }

  async function renderAsync(platform: string, initial: Layout, typography: Typography = new Typography()): Promise<void> {
    PreloadBridgeFixture.install(platform);
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light);
    const appearance = TestBed.inject(AppearanceService);
    appearance.setTheme(DefaultTheme.theme);
    appearance.setModePreference(ModePreference.Light);
    appearance.setTypography(typography);
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.new", "New note", "add", null, () => Promise.resolve(null))]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
    await LayoutServiceFixture.prepareAsync(registry, initial);
    fixture = TestBed.createComponent(WindowHostComponent);
    host = DomFixture.host(fixture);
    await settleAsync();
    await settleAsync();
  }

  async function settleAsync(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function widenAsync(width: number): Promise<void> {
    row().style.width = `${width}px`;
    await settleAsync();
    await settleAsync();
  }

  function row(): HTMLElement {
    return DomFixture.one(host, "nol-window-row");
  }

  function tabs(): HTMLElement {
    return DomFixture.one(row(), ".nol-window-row-tabs");
  }

  function boxes(): DOMRect[] {
    return [...tabs().querySelectorAll("nol-tab")].map(t => t.getBoundingClientRect());
  }

  function box(selector: string): DOMRect {
    return DomFixture.one(row(), selector).getBoundingClientRect();
  }

  async function openOverflowAsync(): Promise<HTMLElement> {
    DomFixture.oneOf(tabs(), ".nol-tab-group-overflow", HTMLButtonElement).click();
    await settleAsync();
    return DomFixture.one(document.body, ".cdk-overlay-container .nol-tab-group-overflow-menu");
  }

  function shownCloses(): HTMLElement[] {
    return [...tabs().querySelectorAll<HTMLElement>("nol-tab")].filter(t => {
      const close = DomFixture.one(t, ".nol-tab-close");
      const [inner, outer] = [close.getBoundingClientRect(), t.getBoundingClientRect()];
      return getComputedStyle(close).visibility === "visible" && inner.width > 0 && inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
    });
  }

  function startGap(): number {
    const start = box(".nol-window-row-tabs .nol-tab-group-scroller").left;
    return Math.min(...boxes().filter(t => t.right > start).map(t => Math.max(t.left, start))) - tabs().getBoundingClientRect().left;
  }

  function expectEqualTabs(width: number): void {
    for (const tab of boxes())
      expect(Math.abs(tab.width - width)).toBeLessThan(0.5);
  }

  function expectFilledTabs(): void {
    for (const tab of tabs().querySelectorAll<HTMLElement>("nol-tab")) {
      const [outer, pill, close] = [tab.getBoundingClientRect(), DomFixture.one(tab, ".nol-tab-pill").getBoundingClientRect(), DomFixture.one(tab, ".nol-tab-close").getBoundingClientRect()];
      const style = getComputedStyle(tab);
      expect(pill.left - outer.left).toBeCloseTo(Number.parseFloat(style.paddingInlineStart), 0);
      expect(outer.right - pill.right).toBeCloseTo(Number.parseFloat(style.paddingInlineEnd), 0);
      expect(pill.right - close.right).toBeLessThan(close.width / 2);
    }
  }

  for (const platform of ["win32", "darwin", "linux"])
    it(`gives a few tabs the kit's full 16rem each with the new-tab button right after the last and no overflow, on ${platform}`, async () => {
      useTitleBar("browser", true);
      await renderAsync(platform, notes(3));
      const rowEnd = box(".nol-window-row-tabs .nol-tab-group-row-end");

      expectEqualTabs(AppearanceFixture.toPixels(16));
      expectFilledTabs();
      expect(Math.abs(rowEnd.left - (boxes().at(-1)?.right ?? Number.NaN))).toBeLessThan(0.5);
      expect(DomFixture.one(row(), ".nol-tab-group-row-end button").getAttribute("aria-label")).toBe("New note");
      expect([tabs().querySelector(".nol-tab-group-overflow"), tabs().querySelector(".nol-tab-group-actions nol-tab-row-actions")]).toEqual([null, null]);
    });

  for (const platform of ["win32", "darwin", "linux"])
    it(`starts the tabs right after the menus or the system's buttons once the app leaves out the row's own buttons, on ${platform}`, async () => {
      TestBed.configureTestingModule({
        providers: [
          { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle: "browser", leftDock: false, navigation: false } },
          { provide: BuildTokens.hiddenMenuGroups, useValue: ["desktop.layoutDocks", "desktop.layoutViews", "desktop.layoutReset"] }
        ]
      });
      await renderAsync(platform, notes(3));
      const menu = [...row().querySelectorAll(".nol-window-row-menu, .nol-window-row-menu-bar:not(.nol-window-row-menu-bar-folded)")].at(-1);
      const padded = row().getBoundingClientRect().left + Number.parseFloat(getComputedStyle(row()).paddingLeft);
      const before = Object.isUndefined(menu) ? padded : menu.getBoundingClientRect().right + Number.parseFloat(getComputedStyle(menu).marginInlineEnd);

      expect([box(".nol-window-row-start").width, row().querySelectorAll(".nol-window-row-start button").length]).toEqual([0, 0]);
      AppearanceFixture.expectPixels(tabs().getBoundingClientRect().left, before);
      expectEqualTabs(AppearanceFixture.toPixels(16));
    });

  it("keeps a full row's tabs where they are under the pointer while the bell comes and goes without a status bar, and shares the row again once the pointer leaves", async () => {
    const notifications = new NotificationsFixture();
    const show = (count: number): void => notifications.stateValue.set(new NotificationState(
      Array.from({ length: count }, (_, index) => NotificationsFixture.createNotification(index + 1, "clock.alarm", "Alarm")), false, [], 0));
    const read = (): readonly (readonly number[])[] => boxes().map(t => [t.left, t.width]);
    const drag = (): number => box(".nol-window-row-middle").width;
    const hoverAsync = async (): Promise<void> => {
      await userEvent.hover(DomFixture.tabOf(tabs(), new DocumentTab("notes.note", "note 0")));
      await settleAsync();
    };
    const leaveAsync = async (): Promise<void> => {
      await userEvent.unhover(document.body);
      await settleAsync();
      await settleAsync();
    };
    leaveOutStatusBar(notifications);
    useTitleBar("browser", false);
    await renderAsync("win32", notes(12));
    const widest = AppearanceFixture.toPixels(6);

    try {
      await leaveAsync();
      const quiet = read();
      await hoverAsync();
      show(3);
      await settleAsync();
      const held = read();
      const [bell, heldDrag] = [box(".nol-window-row-notices").width, drag()];
      await leaveAsync();
      const counted = read();
      const countedDrag = drag();
      await hoverAsync();
      show(0);
      await settleAsync();
      const heldCounted = read();
      await leaveAsync();

      expect(quiet[0]?.[1]).toBeLessThan(AppearanceFixture.toPixels(16) - 0.5);
      expect(held).toEqual(quiet);
      expect(bell).toBeGreaterThan(0);
      AppearanceFixture.expectPixels(heldDrag, widest - bell);
      expect(counted[0]?.[1]).toBeLessThan((quiet[0]?.[1] ?? Number.NaN) - 0.5);
      AppearanceFixture.expectPixels(countedDrag, widest);
      expect(heldCounted).toEqual(counted);
      expect(read()).toEqual(quiet);
    }
    finally {
      await userEvent.unhover(document.body);
    }
  });

  it("gives the tabs' held width up once the row is resized, and lets them give way to notices that would take the last 2rem of the drag region", async () => {
    leaveOutStatusBar(new NotificationsFixture());
    useTitleBar("browser", false);
    await renderAsync("win32", notes(12));
    const width = tabs().getBoundingClientRect().width;

    try {
      await userEvent.hover(DomFixture.tabOf(tabs(), new DocumentTab("notes.note", "note 0")));
      await settleAsync();
      DomFixture.one(row(), ".nol-window-row-notices").style.width = "200px";
      await settleAsync();
      const [crowdedDrag, crowdedWidth] = [box(".nol-window-row-middle").width, tabs().getBoundingClientRect().width];
      const isInside = box(".nol-window-row-actions").right <= row().getBoundingClientRect().right;
      const wasHolding = row().classList.contains("nol-window-row-holding-tabs");
      await widenAsync(1500);

      AppearanceFixture.expectPixels(crowdedDrag, AppearanceFixture.toPixels(2));
      expect(isInside).toBe(true);
      AppearanceFixture.expectPixels(crowdedWidth, width + AppearanceFixture.toPixels(6 - 2) - 200);
      expect([wasHolding, row().classList.contains("nol-window-row-holding-tabs")]).toEqual([true, false]);
      AppearanceFixture.expectPixels(box(".nol-window-row-middle").width, AppearanceFixture.toPixels(6));
    }
    finally {
      await userEvent.unhover(document.body);
    }
  });

  for (const platform of ["win32", "darwin", "linux"])
    for (const width of [1600, 921, 640])
      it(`keeps a drag region free after the tabs while an update, unread notifications and a failed module show at once, ${width}px wide on ${platform}`, async () => {
        const notifications = new NotificationsFixture();
        const modules = new WindowPartHostFixture();
        const update = signal(UpdateState.off);
        leaveOutStatusBar(notifications, modules);
        TestBed.configureTestingModule({ providers: [{ provide: UpdateService, useValue: { state: update } }] });
        useTitleBar("browser", false);
        await renderAsync(platform, notes(12));
        await widenAsync(width);
        const read = (): readonly unknown[] => [
          DomFixture.all(row(), ".nol-window-row-notices button").length,
          getComputedStyle(DomFixture.one(row(), ".nol-window-row-middle")).getPropertyValue("app-region"),
          box(".nol-window-row-middle").left >= box(".nol-window-row-tabs").right - 0.5,
          box(".nol-window-row-actions").left >= box(".nol-window-row-middle").right - 0.5,
          box(".nol-window-row-actions").right <= row().getBoundingClientRect().right + 0.5
        ];

        try {
          await userEvent.hover(DomFixture.one(tabs(), "nol-tab[aria-selected=true]"));
          await settleAsync();
          update.set(new UpdateState(UpdateStateKind.Ready, "1.3.0", null, null, null, false));
          notifications.stateValue.set(new NotificationState([NotificationsFixture.createNotification(1, "clock.alarm", "Alarm")], false, [], 0));
          modules.failures.set([new ModuleFailure("clock", "Clock", ModuleState.Failed, "Its runtime part failed to activate.", ["clock.face"])]);
          await settleAsync();
          const held = read();
          const heldDrag = box(".nol-window-row-middle").width;
          const texts = DomFixture.all(row(), ".nol-window-row-notices [data-truncates]");
          const icons = DomFixture.all(row(), ".nol-window-row-notices button > :first-child");
          await userEvent.unhover(document.body);
          await settleAsync();
          await settleAsync();

          expect(held).toEqual([3, "drag", true, true, true]);
          expect(heldDrag).toBeGreaterThanOrEqual(AppearanceFixture.toPixels(2) - 0.5);
          expect(read()).toEqual([3, "drag", true, true, true]);
          expect(texts.map(t => t.scrollWidth > t.clientWidth)).toEqual([width === 640, width === 640]);
          expect(icons.map(t => t.getBoundingClientRect().right <= DomFixture.present(t.parentElement).getBoundingClientRect().right + 0.5)).toEqual([true, true, true]);
          AppearanceFixture.expectPixels(box(".nol-window-row-middle").width, AppearanceFixture.toPixels(6));
        }
        finally {
          await userEvent.unhover(document.body);
        }
      });

  it("shrinks every tab by the same width to share the row, and overflows only once they are down to 4.5rem, keeping the new-tab button in sight after them", async () => {
    useTitleBar("browser", true);
    await renderAsync("win32", notes(12));
    const shared = boxes()[0]?.width ?? Number.NaN;
    const gap = startGap();

    expect(shared).toBeLessThan(AppearanceFixture.toPixels(16) - 0.5);
    expect(shared).toBeGreaterThan(AppearanceFixture.toPixels(4.5) + 0.5);
    expectEqualTabs(shared);
    expect(Math.abs(box(".nol-window-row-tabs .nol-tab-group-row-end").left - (boxes().at(-1)?.right ?? Number.NaN))).toBeLessThan(0.5);
    expect(tabs().querySelector(".nol-tab-group-overflow")).toBeNull();

    await widenAsync(900);
    const rowEnd = box(".nol-window-row-tabs .nol-tab-group-row-end");
    const actions = box(".nol-window-row-tabs .nol-tab-group-actions");

    expectEqualTabs(AppearanceFixture.toPixels(4.5));
    expectFilledTabs();
    expect(shownCloses().length).toBe(12);
    expect(DomFixture.one(tabs(), ".nol-tab-group-scroller").scrollLeft).toBeGreaterThan(0);
    expect(gap).toBeCloseTo(4, 0);
    expect(startGap()).toBeCloseTo(gap, 0);
    expect(tabs().querySelector(".nol-tab-group-overflow")).not.toBeNull();
    expect(rowEnd.width).toBeGreaterThan(0);
    expect(rowEnd.left).toBeGreaterThanOrEqual(box(".nol-window-row-tabs .nol-tab-group-scroller").left - 0.5);
    expect(rowEnd.right).toBeLessThanOrEqual(actions.left + 0.5);
    const list = await openOverflowAsync();
    expect([list.querySelectorAll(".nol-tab-row-menu-command").length, list.querySelectorAll(".nol-tab-group-overflow-tab").length]).toEqual([0, 12]);
  });

  it("shows every tab's close button at rest", async () => {
    useTitleBar("browser", true);
    await renderAsync("win32", notes(3));

    expect(shownCloses().length).toBe(3);
  });

  it("keeps a marked tab's marker in the close button's place at rest, and shows the button there once the tab is hovered", async () => {
    useTitleBar("browser", true);
    await renderAsync("win32", notes(3));
    const marked = new DocumentTab("notes.note", "note 1");
    TestBed.inject(TabLabelService).setLook(marked, DocumentLook.none.updated({ marker: { glyph: null, label: "Unsaved changes", placement: DocumentMarkerPlacement.Close } }));
    await settleAsync();
    const keys = (): (string | null)[] => shownCloses().map(t => t.getAttribute("data-tab-key"));

    try {
      await userEvent.unhover(document.body);
      await vi.waitFor(() => expect(keys()).toEqual(["document/notes.note/note 0", "document/notes.note/note 2"]));
      await userEvent.hover(DomFixture.tabOf(tabs(), marked));
      await vi.waitFor(() => expect(keys()).toEqual(["document/notes.note/note 0", "document/notes.note/note 1", "document/notes.note/note 2"]));
    }
    finally {
      await userEvent.unhover(document.body);
    }
  });

  it("switches and renames tabs with the keys on a tab only, not on the new-tab button, which stands outside the tab list", async () => {
    useTitleBar("browser", true);
    await renderAsync("win32", notes(3));
    const list = DomFixture.one(tabs(), "[role=tablist]");
    const create = DomFixture.one(tabs(), ".nol-tab-group-row-end button");
    const last = DomFixture.tabOf(tabs(), new DocumentTab("notes.note", "note 2"));
    const selected = (): string | null | undefined => tabs().querySelector("nol-tab[aria-selected=true]")?.getAttribute("data-tab-key");
    const renamed = (): string | undefined => TestBed.inject(TabRenameService).editing()?.key;
    const press = (target: HTMLElement, key: string): boolean => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      fixture.detectChanges();
      return event.defaultPrevented;
    };

    create.focus();
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End", "F2"])
      expect([key, press(create, key), selected(), renamed()]).toEqual([key, false, "document/notes.note/note 2", undefined]);
    expect([list.contains(create), document.activeElement === create]).toEqual([false, true]);
    expect([press(last, "F2"), renamed()]).toEqual([true, "document/notes.note/note 2"]);
    TestBed.inject(TabRenameService).cancel();
    fixture.detectChanges();
    expect([press(last, "Home"), selected()]).toEqual([true, "document/notes.note/note 0"]);
  });

  for (const direction of ["ltr", "rtl"])
    it(`ends the scrolled tabs before the clear new-tab and overflow buttons in a faded window, ${direction}`, async () => {
      const page = document.documentElement;
      useTitleBar("browser", true);
      await renderAsync("win32", notes(20).activate(new DocumentTab("notes.note", "note 0")));
      page.classList.add("nol-window-faded");
      page.style.setProperty("--nol-window-opacity", "60%");
      try {
        host.dir = direction;
        await widenAsync(900);
        const scroller = DomFixture.one(tabs(), ".nol-tab-group-scroller");
        const [rowEnd, actions] = [DomFixture.one(tabs(), ".nol-tab-group-row-end"), DomFixture.one(tabs(), ".nol-tab-group-actions")];
        const [view, create, list] = [scroller, rowEnd, actions].map(t => t.getBoundingClientRect()).map(t => direction === "rtl" ? { start: -t.right, end: -t.left } : { start: t.left, end: t.right });

        expect(tabs().querySelector(".nol-tab-group-overflow")).not.toBeNull();
        expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
        expect(getComputedStyle(scroller).overflowX).toBe("auto");
        expect([scroller.contains(rowEnd), scroller.contains(actions)]).toEqual([false, false]);
        expect(create?.start).toBeGreaterThanOrEqual((view?.end ?? Number.NaN) - 0.5);
        expect(list?.start).toBeGreaterThanOrEqual((create?.end ?? Number.NaN) - 0.5);
        expect([rowEnd, actions].map(t => DomFixture.alphaOf(getComputedStyle(t).backgroundColor))).toEqual([0, 0]);
      }
      finally {
        page.classList.remove("nol-window-faded");
        page.style.removeProperty("--nol-window-opacity");
      }
    });

  it("starts and ends the overflow at the width that just holds every tab at 4.5rem, whichever way the row was resized", async () => {
    useTitleBar("browser", false);
    await renderAsync("win32", notes(12));
    const fitting = 1600 - box(".nol-window-row-tabs .nol-tab-group-scroller").width + 12 * AppearanceFixture.toPixels(4.5);
    const overflows: boolean[] = [];
    for (const width of [fitting + 2, fitting - 2, 700, fitting - 2, fitting + 2]) {
      await widenAsync(width);
      overflows.push(!Object.isNull(tabs().querySelector(".nol-tab-group-overflow")));
    }

    expect(overflows).toEqual([false, true, true, true, false]);
  });

  for (const from of [1600, 700])
    it(`keeps the overflow as it is over several frames at widths a fraction of a pixel around its start, its button 26.25px wide, resized from ${from}px`, async () => {
      useTitleBar("browser", false);
      const typography = new Typography(14.21875);
      await renderAsync("win32", notes(12), typography);
      const fitting = 1600 - box(".nol-window-row-tabs .nol-tab-group-scroller").width + 12 * AppearanceFixture.toPixels(4.5, typography.panelSize);
      const isShown = (): boolean => !Object.isNull(tabs().querySelector(".nol-tab-group-overflow"));
      const seen = new Map<number, readonly boolean[]>();
      const missing = [1, 0.875, 0.75, 0.625, 0.375, 0.25, 0.125, 0];
      for (const width of missing) {
        await widenAsync(from);
        await widenAsync(fitting - width);
        const states: boolean[] = [];
        for (let frame = 0; frame < 5; frame += 1) {
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          fixture.detectChanges();
          states.push(isShown());
        }
        seen.set(width, states);
      }
      await widenAsync(700);

      expect(box(".nol-window-row-tabs .nol-tab-group-overflow").width).toBe(26.25);
      expect([...seen.values()]).toEqual(missing.map(t => Array.from({ length: 5 }, () => t > 0.5)));
    });

  it("shows only the selected tab's close button at rest with panel tabs", async () => {
    useTitleBar("panel", true);
    await renderAsync("win32", notes(3));

    expect(shownCloses().filter(t => !t.matches(":hover")).map(t => t.getAttribute("data-tab-key"))).toEqual(["document/notes.note/note 2"]);
  });

  for (const width of [1600, 1100, 700])
    for (const selected of ["first", "last"])
      it(`keeps a 6rem drag region after the tab group's actions that no tab covers and shows no search field, ${width}px wide with the ${selected} tab selected`, async () => {
        useTitleBar("browser", true);
        const initial = notes(12);
        await renderAsync("win32", selected === "first" ? initial.activate(new DocumentTab("notes.note", "note 0")) : initial);
        await widenAsync(width);
        const middle = DomFixture.one(row(), ".nol-window-row-middle");
        const area = middle.getBoundingClientRect();

        expect(Math.abs(area.width - AppearanceFixture.toPixels(6))).toBeLessThan(0.5);
        expect(getComputedStyle(middle).getPropertyValue("app-region")).toBe("drag");
        expect(area.left).toBeGreaterThanOrEqual(box(".nol-window-row-tabs").right - 0.5);
        expect(area.left).toBeGreaterThanOrEqual(box(".nol-window-row-tabs .nol-tab-group-actions").right - 0.5);
        expect(area.right).toBeLessThanOrEqual(box(".nol-window-row-actions").left + 0.5);
        const strip = DomFixture.one(tabs(), ".nol-tab-group-scroller");
        expect(getComputedStyle(strip).overflowX).toBe("auto");
        expect(strip.getBoundingClientRect().right).toBeLessThanOrEqual(area.left + 0.5);
        expect(boxes().some(t => t.right > strip.getBoundingClientRect().left && t.left < strip.getBoundingClientRect().right)).toBe(true);
        expect(getComputedStyle(DomFixture.one(row(), ".nol-window-row-search")).display).toBe("none");
      });

  for (const tabStyle of ["panel", "browser"])
    it(`leaves the Panel actions out of the row's tab group, its strip and its overflow list, Settings active too, when the app asks, with ${tabStyle} tabs`, async () => {
      useTitleBar(tabStyle, false);
      await renderAsync("win32", notes(40).openDocument(LayoutFixture.settings));

      expect(tabs().querySelector(".nol-tab-group-menu")).toBeNull();
      const list = await openOverflowAsync();
      expect([list.querySelector(".nol-tab-group-overflow-actions"), list.querySelectorAll(".nol-tab-group-overflow-tab").length]).toEqual([null, 41]);
    });

  it("keeps the Panel actions in the row's tab group and in its overflow list for an app whose settings were written before they could be left out", async () => {
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { name: null, icon: null, documentTabs: true } }] });
    await renderAsync("win32", notes(1));
    const shown = tabs().querySelectorAll(".nol-tab-group-menu").length;
    for (const tab of notes(40).documents.tabs)
      TestBed.inject(LayoutService).openDocument(tab);
    await settleAsync();
    await settleAsync();

    expect(shown).toBe(1);
    expect((await openOverflowAsync()).querySelectorAll(".nol-tab-group-overflow-actions").length).toBe(1);
  });

  it("keeps the Panel actions in the row's tab group when the app leaves them in", async () => {
    useTitleBar("browser", true);
    await renderAsync("win32", notes(3));

    expect(tabs().querySelectorAll(".nol-tab-group-menu").length).toBe(1);
  });
});
