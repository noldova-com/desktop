/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { QualifiedName, SettingChange, SettingEntry, SettingKey, SettingsSnapshot } from "@noldova/desktop.protocol";
import { AppearanceService, DefaultTheme, ModePreference, ThemeMode, Typography } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { WindowComponent } from "../../../../src/app/components/window/window.component";
import { ContentPadding } from "../../../../src/app/enums/content-padding";
import { DockSide } from "../../../../src/app/enums/dock-side";
import { MenuCheck } from "../../../../src/app/enums/menu-check";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { TabSetColor } from "../../../../src/app/enums/tab-set-color";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { CommandRow } from "../../../../src/app/models/command-row";
import { ContributionMatch } from "../../../../src/app/models/contribution-match";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../../src/app/models/layout/view-type";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { MenuSection } from "../../../../src/app/models/menu-section";
import { ShellViews } from "../../../../src/app/models/shell-views";
import { Toolbar } from "../../../../src/app/models/toolbar";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { SettingsService } from "../../../../src/app/services/settings.service";
import { TabSetService } from "../../../../src/app/services/tab-set.service";
import { ToolbarService } from "../../../../src/app/services/toolbar.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../../fixtures/settings.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<p>page</p>"
})
class TestPageComponent {
}

describe("The document tabs of a window with browser-style tabs", () => {
  const { tabsSide } = SettingsFixture;
  const files = new ViewTab("files.tree");
  const registry = new ViewRegistry([new ViewType("desktop.tabs", DockSide.Left, false), new ViewType("files.tree", DockSide.Left, false)],
    ["notes.note", "browser.page"], new Map([["notes.note", "notes.tabRow"]]), new Set(["notes.note"]), new Map(), new Set(), new Set(), [], new Set(), new Set(["browser.page"]));
  let bridge: PreloadBridgeFixture;
  let fixture: ComponentFixture<WindowComponent>;
  let layout: LayoutService;
  let root: HTMLElement;
  let errors: unknown[];

  beforeEach(() => {
    errors = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle: "browser", panelActions: false, leftDock: false, navigation: false } },
        { provide: BuildTokens.statusBar, useValue: false },
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        {
          provide: BuildTokens.menus, useValue: [MenuDeclarations.fromJson("notes", {
            places: [{ name: "notes.tabRow", title: "Notes tabs", shows: "menu" }, { name: "notes.more", title: "More", shows: "menu" }],
            groups: [
              { name: "notes.tabRowActions", place: "notes.tabRow", exclusive: false, items: [{ command: "notes.new", arguments: {} }, { submenu: "notes.more" }] },
              { name: "notes.moreActions", place: "notes.more", exclusive: false, items: [{ command: "notes.new", arguments: {} }] },
              { name: "notes.groupActions", place: "desktop.tabSet", exclusive: false, items: [{ command: "notes.new", arguments: {} }, { submenu: "notes.more" }] }
            ]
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

  function note(name: string): DocumentTab {
    return new DocumentTab("notes.note", name);
  }

  function notes(count: number): Layout {
    return Array.from({ length: count }, (_, index) => note(`note ${index}`)).reduce((current, t) => current.openDocument(t), Layout.createDefault(registry));
  }

  function inPanel(initial: Layout, side: DockSide = DockSide.Left, size: number = 26): Layout {
    return initial.openView(ShellViews.tabsTab, registry, true, side).resizeDock(side, size);
  }

  async function renderAsync(initial: Layout, platform: string = "win32", choice: string = "Panel", mode: ThemeMode = ThemeMode.Light): Promise<void> {
    bridge = PreloadBridgeFixture.install(platform);
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([tabsSide], [new SettingEntry(tabsSide.name, choice, choice !== "Top")]).toJson() });
    const parts = new WindowPartHostFixture();
    parts.contributions.set(ShellViews.tabsTab.key, new ContributionMatch(ShellViews.tabs.loadComponent, null, ContentPadding.None));
    for (const tab of initial.groups.flatMap(t => t.tabs).filter(t => !t.equals(ShellViews.tabsTab)))
      parts.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.None));
    TestBed.configureTestingModule({ providers: [{ provide: WindowPartHostService, useValue: parts }] });
    AppearanceFixture.apply(DefaultTheme.theme, mode);
    const appearance = TestBed.inject(AppearanceService);
    appearance.setTheme(DefaultTheme.theme);
    appearance.setModePreference(mode === ThemeMode.Dark ? ModePreference.Dark : ModePreference.Light);
    appearance.setTypography(new Typography());
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.new", "New note", "add", null, () => Promise.resolve(null))]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
    await TestBed.inject(SettingsService).loadAsync();
    layout = await LayoutServiceFixture.prepareAsync(registry, initial);
    fixture = TestBed.createComponent(WindowComponent);
    root = DomFixture.host(fixture);
    root.style.width = "1200px";
    root.style.height = "700px";
    await settleAsync();
  }

  async function settleAsync(): Promise<void> {
    for (let round = 0; round < 4; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
  }

  function choose(value: string): void {
    bridge.publishEvent("desktop.settingsChanged", new SettingChange(new SettingKey(QualifiedName.parse("desktop.tabsSide")), value, value !== "Top").toJson());
  }

  function box(selector: string): DOMRect {
    const found = DomFixture.one(root, selector).getBoundingClientRect();
    const origin = root.getBoundingClientRect();
    return new DOMRect(found.x - origin.x, found.y - origin.y, found.width, found.height);
  }

  function boxes(selector: string): DOMRect[] {
    return DomFixture.all(root, selector).map(t => t.getBoundingClientRect());
  }

  function listed(): (string | undefined)[] {
    return DomFixture.all(root, "nol-tab-list nol-tab").map(t => t.dataset["tabKey"]);
  }

  function pixels(rem: number): number {
    return AppearanceFixture.toPixels(rem);
  }

  function rowParts(): DOMRect[] {
    return DomFixture.all(root, "nol-window-row button").filter(t => t.checkVisibility({ visibilityProperty: true })).map(t => t.getBoundingClientRect()).filter(t => t.width > 0);
  }

  for (const platform of ["win32", "darwin", "linux"])
    for (const mode of [ThemeMode.Light, ThemeMode.Dark])
      it(`lists the tabs below each other in a panel whose header stands in the top row beside the window's buttons, on ${platform} in ${mode} mode`, async () => {
        await renderAsync(inPanel(notes(3)), platform, "Panel", mode);
        const header = box("nol-tab-group[data-side=Left] .nol-tab-group-bar");
        const tabs = boxes("nol-tab-list nol-tab");
        const list = DomFixture.one(root, "nol-tab-list").getBoundingClientRect();
        const headerTab = DomFixture.one(root, "nol-tab-group[data-side=Left] .nol-tab-group-bar nol-tab").getBoundingClientRect();

        expect(listed()).toEqual(["note 0", "note 1", "note 2"].map(t => note(t).key));
        expect(root.querySelectorAll(".nol-window-row-tabs nol-tab, .nol-tab-group-tabs nol-tab[data-tab-key^='document/']")).toHaveLength(0);
        expect(DomFixture.one(root, ".nol-window-row-search").checkVisibility()).toBe(false);
        AppearanceFixture.expectPixels(box("nol-window-row").height, pixels(2.5));
        AppearanceFixture.expectPixels(header.top, 0);
        AppearanceFixture.expectPixels(header.height, pixels(2.5));
        for (const part of rowParts().filter(t => t.left < headerTab.left))
          expect(part.right).toBeLessThanOrEqual(headerTab.left + 0.5);
        for (const [index, tab] of tabs.entries()) {
          AppearanceFixture.expectPixels(tab.left, tabs[0]?.left ?? Number.NaN);
          AppearanceFixture.expectPixels(tab.width, tabs[0]?.width ?? Number.NaN);
          expect(tab.left).toBeGreaterThanOrEqual(list.left);
          expect(tab.right).toBeLessThanOrEqual(list.right);
          if (index > 0)
            expect(tab.top).toBeGreaterThanOrEqual(tabs[index - 1]?.bottom ?? Number.NaN);
        }
        expect(tabs[0]?.top).toBeGreaterThanOrEqual(DomFixture.one(root, "nol-window-row").getBoundingClientRect().bottom);
        expect(errors).toEqual([]);
      });

  it("leaves a page that draws the window's row the whole height and tells it how much of the row the window's buttons take, and starts another page below the row", async () => {
    const page = new DocumentTab("browser.page", "1");
    await renderAsync(inPanel(notes(1).openDocument(page), DockSide.Right));
    const group = `nol-tab-group[data-group="${layout.layout().documents.id}"]`;
    const drawing = [box(group).top, box(`${group} nol-tab-content, ${group} nol-tab-slot`).top];
    const start = Number.parseFloat(DomFixture.one(root, group).style.getPropertyValue("--nol-document-row-start"));
    const end = Number.parseFloat(DomFixture.one(root, group).style.getPropertyValue("--nol-document-row-end"));
    const left = rowParts().filter(t => t.right < root.getBoundingClientRect().left + box(group).right);
    layout.activate(note("note 0"));
    await settleAsync();
    const body = DomFixture.one(root, `${group} .nol-tab-group-body`);

    for (const top of drawing)
      AppearanceFixture.expectPixels(top, 0);
    expect(start).toBeGreaterThanOrEqual(Math.max(...left.map(t => t.right)) - root.getBoundingClientRect().left - 0.5);
    expect(end).toBe(0);
    AppearanceFixture.expectPixels(Number.parseFloat(getComputedStyle(body).paddingTop), pixels(2.5));
  });

  it("puts the header of a panel too narrow for it below the window's buttons", async () => {
    await renderAsync(inPanel(notes(2), DockSide.Left, 13));
    const header = box("nol-tab-group[data-side=Left] .nol-tab-group-bar");

    AppearanceFixture.expectPixels(box("nol-tab-group[data-side=Left]").top, 0);
    AppearanceFixture.expectPixels(header.top, pixels(2.5));
  });

  it("shows a folded panel's tabs as their images in its strip, below the window's buttons", async () => {
    await renderAsync(inPanel(notes(3)).toggleDock(DockSide.Left));
    const strip = box(".nol-dock-strip");
    const corner = box(".nol-dock-corner");
    const tabs = boxes("nol-tab-list nol-tab");
    const middle = root.getBoundingClientRect().left + strip.left + strip.width / 2;

    expect(listed()).toHaveLength(3);
    AppearanceFixture.expectPixels(strip.top, pixels(2.5));
    AppearanceFixture.expectPixels(corner.top, 0);
    AppearanceFixture.expectPixels(corner.bottom, strip.top);
    for (const tab of tabs) {
      AppearanceFixture.expectPixels(tab.width, tab.height);
      expect(Math.abs(tab.left + tab.width / 2 - middle)).toBeLessThanOrEqual(0.75);
    }
    expect(DomFixture.one(root, "nol-tab-list [role=tablist]").getAttribute("aria-orientation")).toBe("vertical");
  });

  it("lays a folded bottom panel's tabs beside each other, and leaves the row to the pages", async () => {
    await renderAsync(inPanel(notes(3), DockSide.Bottom, 16).toggleDock(DockSide.Bottom));
    const tabs = boxes("nol-tab-list nol-tab");
    const list = DomFixture.one(root, "nol-tab-list .nol-tab-group-list");

    expect(tabs).toHaveLength(3);
    for (const [index, tab] of tabs.entries()) {
      AppearanceFixture.expectPixels(tab.top, tabs[0]?.top ?? Number.NaN);
      if (index > 0)
        expect(tab.left).toBeGreaterThanOrEqual(tabs[index - 1]?.right ?? Number.NaN);
    }
    expect([list.dataset["dropAxis"], DomFixture.one(list, "[role=tablist]").getAttribute("aria-orientation")]).toEqual([undefined, null]);
    expect(root.querySelector(".nol-dock-corner")).toBeNull();
  });

  it("names the tabs of each side of a split page, dims those of the side without the focus, and draws the line between the two through the row", async () => {
    const opened = notes(3);
    await renderAsync(inPanel(opened.splitGroup(note("note 2"), opened.documents.id, PanelEdge.Right)));
    const titles = DomFixture.all(root, "nol-tab-list h2").map(t => t.textContent);
    const labels = DomFixture.all(root, "nol-tab-list [role=tablist]").map(t => t.getAttribute("aria-label"));
    const quiet = DomFixture.all(root, "nol-tab-list .nol-tab-group-list").map(t => t.classList.contains("nol-tab-group-list-quiet"));

    expect([titles, labels, quiet]).toEqual([["Left", "Right"], ["Left", "Right"], [true, false]]);
    AppearanceFixture.expectPixels(box("nol-split-sash").top, 0);
  });

  it("walks the tabs with the up and down arrows, Home and End", async () => {
    await renderAsync(inPanel(notes(3)));
    const strip = DomFixture.one(root, "nol-tab-list [role=tablist]");
    const seen: (string | undefined)[] = [];
    for (const key of ["ArrowUp", "ArrowDown", "Home", "End", "ArrowLeft", "ArrowRight"]) {
      strip.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await settleAsync();
      seen.push(layout.layout().documents.active?.key);
    }

    expect(seen).toEqual(["note 1", "note 2", "note 0", "note 2", "note 2", "note 2"].map(t => note(t).key));
  });

  it("lists the tab row's commands and menus below the tabs, and runs the one that is pressed", async () => {
    await renderAsync(inPanel(notes(2)));
    const run = vi.spyOn(TestBed.inject(CommandService), "runAsync").mockResolvedValue(null);
    const actions = DomFixture.all(root, "nol-tab-list .nol-tab-group-list-action");
    const last = boxes("nol-tab-list nol-tab").at(-1);
    actions[0]?.click();
    actions[1]?.click();
    await settleAsync();

    expect(actions.map(t => t.getAttribute("aria-label"))).toEqual(["New note", "More"]);
    expect(actions[0]?.getBoundingClientRect().top).toBeGreaterThanOrEqual(last?.bottom ?? Number.NaN);
    expect(run.mock.calls.map(t => t[0])).toEqual(["notes.new"]);
    expect(document.querySelectorAll(".cdk-overlay-container [role=menuitem]")).toHaveLength(1);
  });

  it("makes the group of a tab in the panel the current one as the tab takes the focus, not the panel's own", async () => {
    const opened = notes(3);
    await renderAsync(inPanel(opened.splitGroup(note("note 2"), opened.documents.id, PanelEdge.Right)));
    const tab = DomFixture.tabOf(root, note("note 0"));
    tab.focus();
    await settleAsync();

    expect([layout.currentGroup().has(note("note 0")), layout.layout().documents.has(note("note 0"))]).toEqual([true, true]);
  });

  it("opens the panel when the person chooses it, closes it when they choose the top, and shows the tabs in the row again", async () => {
    await renderAsync(notes(2), "win32", "Top");
    const before = [layout.layout().isOpen(ShellViews.tabsTab), listed().length, root.querySelectorAll("nol-window-row nol-tab").length];
    choose("Panel");
    await settleAsync();
    const chosen = [layout.layout().isOpen(ShellViews.tabsTab), listed().length, root.querySelectorAll("nol-window-row nol-tab").length];
    choose("Top");
    await settleAsync();

    expect([before, chosen]).toEqual([[false, 0, 2], [true, 2, 0]]);
    expect([layout.layout().isOpen(ShellViews.tabsTab), listed().length, root.querySelectorAll("nol-window-row nol-tab").length]).toEqual([false, 0, 2]);
    expect(layout.layout().documents.tabs).toHaveLength(2);
  });

  it("puts the tabs back on top when the person closes the panel", async () => {
    await renderAsync(inPanel(notes(2)));
    vi.spyOn(TestBed.inject(SettingsService), "setAsync").mockImplementation((_, value) => {
      choose(String(value));
      return Promise.resolve();
    });
    layout.close(ShellViews.tabsTab);
    await settleAsync();

    expect(vi.mocked(TestBed.inject(SettingsService).setAsync).mock.calls).toEqual([["desktop.tabsSide", "Top"]]);
    expect([layout.layout().isOpen(ShellViews.tabsTab), root.querySelectorAll("nol-window-row nol-tab").length]).toEqual([false, 2]);
  });

  it("opens the panel again and reports why when the choice could not be kept as the person closed it", async () => {
    await renderAsync(inPanel(notes(2)));
    const failure = new Error("The runtime did not answer.");
    vi.spyOn(TestBed.inject(SettingsService), "setAsync").mockRejectedValue(failure);
    layout.close(ShellViews.tabsTab);
    await settleAsync();

    expect(errors).toEqual([failure]);
    expect([layout.layout().isOpen(ShellViews.tabsTab), listed().length]).toEqual([true, 2]);
  });

  it("shows the tabs in the row while another view covers them in the panel", async () => {
    await renderAsync(inPanel(notes(2)).openView(files, registry).activate(files));

    expect([layout.layout().isOpen(ShellViews.tabsTab), listed().length, root.querySelectorAll("nol-window-row nol-tab").length]).toEqual([true, 0, 2]);
  });

  it("keeps the window's row a row of its own while a toolbar stands below it", async () => {
    const toolbar = new Toolbar("notes.main", "Main", [new MenuSection("notes.create", [new CommandRow("notes.new", {}, "New note", "add", null, true, MenuCheck.None, false)])]);
    TestBed.configureTestingModule({ providers: [{ provide: ToolbarService, useValue: { rowsOf: () => [[toolbar]], hasContent: () => true } }] });
    await renderAsync(inPanel(notes(2)));
    const [row, band, panel] = [box("nol-window-row"), box(".nol-toolbar-row"), box("nol-tab-group[data-side=Left]")];

    expect(listed()).toHaveLength(2);
    expect(band.top).toBeGreaterThanOrEqual(row.bottom - 0.5);
    expect(panel.top).toBeGreaterThanOrEqual(band.bottom - 0.5);
  });

  for (const [side, ground] of [[DockSide.Left, "var(--nol-panel)"], [DockSide.Right, "var(--nol-window)"]] as const)
    it(`gives the system ${ground} as the ground its buttons stand on with the panel at the side ${side}`, async () => {
      await renderAsync(inPanel(notes(2), side));

      expect(DomFixture.one(root, "nol-window-row").style.getPropertyValue("--nol-window-row-ground")).toBe(ground);
    });

  describe("with groups of tabs", () => {
    const strip = ":is(nol-tab-list, .nol-window-row-tabs)";

    async function renderGroupAsync(choice: "Top" | "Panel", count: number = 4, isFolded: boolean = false, mode: ThemeMode = ThemeMode.Light): Promise<TabSetService> {
      const initial = notes(count).activate(note("note 0"));
      await renderAsync(choice === "Top" ? initial : isFolded ? inPanel(initial).toggleDock(DockSide.Left) : inPanel(initial), "win32", choice, mode);
      const groups = TestBed.inject(TabSetService);
      groups.create([note("note 1"), note("note 2")], "Trip", TabSetColor.Blue);
      await settleAsync();
      return groups;
    }

    function head(): HTMLElement {
      return DomFixture.one(root, `${strip} .nol-tab-set-head`);
    }

    function button(): HTMLElement {
      return DomFixture.one(head(), ".nol-tab-set-button");
    }

    function shown(): (string | undefined)[] {
      return DomFixture.all(root, `${strip} :is(nol-tab, .nol-tab-set-head)`).map(t => t.dataset["tabKey"] ?? t.dataset["tabSet"]);
    }

    function groupId(): string {
      return String(head().dataset["tabSet"]);
    }

    function card(): HTMLElement | null {
      return document.querySelector<HTMLElement>(".nol-tab-set-card");
    }

    function openCard(): HTMLElement {
      return DomFixture.present(card());
    }

    async function press(target: HTMLElement, key: string): Promise<KeyboardEvent> {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      await settleAsync();
      return event;
    }

    for (const choice of ["Top", "Panel"] as const)
      for (const mode of [ThemeMode.Light, ThemeMode.Dark])
        it(`draws a group as one piece behind its name and its tabs, with the tabs ${choice === "Top" ? "on top" : "in the panel"} in ${mode} mode`, async () => {
          await renderGroupAsync(choice, 4, false, mode);
          const tint = DomFixture.one(root, `${strip} .nol-tab-set-tint`).getBoundingClientRect();
          const name = head().getBoundingClientRect();
          const tabs = boxes(`${strip} nol-tab`);
          const [before, first, last, after] = tabs;
          const keys = ["note 0", "note 1", "note 2", "note 3"].map(t => note(t).key);

          expect(shown()).toEqual([keys[0], groupId(), keys[1], keys[2], keys[3]]);
          for (const inside of [name, first, last]) {
            expect(inside?.left).toBeGreaterThanOrEqual(tint.left - 0.5);
            expect(inside?.right).toBeLessThanOrEqual(tint.right + 0.5);
          }
          if (choice === "Top") {
            AppearanceFixture.expectPixels(tint.left, name.left);
            AppearanceFixture.expectPixels(tint.right, last?.right ?? Number.NaN);
            expect(before?.right).toBeLessThanOrEqual(tint.left + 0.5);
            expect(after?.left).toBeGreaterThanOrEqual(tint.right - 0.5);
            expect(tint.top).toBeGreaterThanOrEqual(name.top - 0.5);
            expect(tint.bottom).toBeLessThanOrEqual(name.bottom + 0.5);
          }
          else {
            AppearanceFixture.expectPixels(tint.top, name.top);
            AppearanceFixture.expectPixels(tint.bottom, last?.bottom ?? Number.NaN);
            expect(before?.bottom).toBeLessThanOrEqual(tint.top + 0.5);
            expect(after?.top).toBeGreaterThanOrEqual(tint.bottom - 0.5);
          }
          expect(getComputedStyle(DomFixture.one(root, `${strip} .nol-tab-set-tint`)).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
          const [dot] = DomFixture.all(head(), ".nol-tab-set-dot").map(t => t.getBoundingClientRect());
          AppearanceFixture.expectPixels(dot?.width ?? Number.NaN, pixels(0.5));
          AppearanceFixture.expectPixels(dot?.height ?? Number.NaN, pixels(0.5));
          expect(errors).toEqual([]);
        });

    it("names the group for a screen reader on its name and on each of its tabs", async () => {
      await renderGroupAsync("Panel");

      expect([button().getAttribute("aria-label"), button().getAttribute("aria-expanded")]).toEqual(["Group Trip, 2 tabs", "true"]);
      expect(DomFixture.all(root, `${strip} nol-tab`).map(t => t.getAttribute("aria-description"))).toEqual([null, "In the group Trip", "In the group Trip", null]);
    });

    for (const choice of ["Top", "Panel"] as const)
      it(`folds a group with a click on its name, showing how many tabs it holds, and opens it with another, with the tabs ${choice === "Top" ? "on top" : "in the panel"}`, async () => {
        await renderGroupAsync(choice);
        button().click();
        await settleAsync();
        const folded = [shown().length, button().getAttribute("aria-expanded"), DomFixture.one(head(), ".nol-tab-set-count").textContent];
        layout.activate(note("note 2"));
        await settleAsync();
        const selected = shown();
        button().click();
        await settleAsync();

        expect(folded).toEqual([3, "false", "2"]);
        expect(selected).toEqual([note("note 0").key, groupId(), note("note 2").key, note("note 3").key]);
        expect([shown().length, button().getAttribute("aria-expanded"), head().querySelector(".nol-tab-set-count")]).toEqual([5, "true", null]);
      });

    it("shows a group's name as its dot alone in a folded panel, as wide as a tab's image there", async () => {
      await renderGroupAsync("Panel", 4, true);
      const [name, tab] = [head().getBoundingClientRect(), boxes(`${strip} nol-tab`)[0]];

      expect([".nol-tab-set-fold", ".nol-tab-set-name", ".nol-tab-set-dot"].map(t => DomFixture.one(head(), t).checkVisibility())).toEqual([false, false, true]);
      AppearanceFixture.expectPixels(button().getBoundingClientRect().width, tab?.width ?? Number.NaN);
      AppearanceFixture.expectPixels(name.left + name.width / 2, (tab?.left ?? Number.NaN) + (tab?.width ?? Number.NaN) / 2);
    });

    it("asks for the name of a group made from a tab's menu, keeps what is typed, and closes on Enter", async () => {
      await renderAsync(inPanel(notes(2)));
      await TestBed.inject(TabSetService).commands[0]?.runAsync({ tab: note("note 0").key });
      await settleAsync();
      const field = DomFixture.oneOf(openCard(), "input", HTMLInputElement);
      const isFocused = document.activeElement === field;
      field.value = "Trip";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await settleAsync();
      const named = DomFixture.one(head(), ".nol-tab-set-name").textContent;
      const enter = await press(field, "Enter");

      expect([isFocused, named, enter.defaultPrevented]).toEqual([true, "Trip", true]);
      await vi.waitFor(() => expect(card()).toBeNull());
    });

    it("opens the group's card with a right click or F2 on its name, and closes it the same way", async () => {
      await renderGroupAsync("Top");
      const click = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      button().dispatchEvent(click);
      await settleAsync();
      const isOpen = !Object.isNull(card());
      button().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      await settleAsync();
      await vi.waitFor(() => expect(card()).toBeNull());
      await press(button(), "F2");

      expect([click.defaultPrevented, isOpen, DomFixture.oneOf(openCard(), "input", HTMLInputElement).value]).toEqual([true, true, "Trip"]);
    });

    it("changes the color with a click and with the arrow keys around the choices", async () => {
      const groups = await renderGroupAsync("Top");
      await press(button(), "F2");
      const color = (): (string | undefined)[] => [groups.sets().sets[0]?.color, document.activeElement instanceof HTMLElement ? document.activeElement.dataset["color"] : undefined];
      const choices = DomFixture.one(openCard(), ".nol-tab-set-colors");
      const swatch = (name: string): HTMLElement => DomFixture.one(choices, `[data-color=${name}]`);
      swatch("Green").click();
      await settleAsync();
      const clicked = groups.sets().sets[0]?.color;
      const left = await press(swatch("Green"), "ArrowLeft");
      const wrapped = color();
      await press(swatch("Grey"), "ArrowDown");
      const forward = color();
      const other = await press(swatch("Green"), "a");

      expect([clicked, wrapped, forward, color()]).toEqual([TabSetColor.Green, ["Grey", "Grey"], ["Green", "Green"], ["Green", "Green"]]);
      expect([left.defaultPrevented, other.defaultPrevented]).toEqual([true, false]);
      expect(DomFixture.all(choices, "[role=radio]").map(t => [t.getAttribute("aria-label"), t.getAttribute("aria-checked"), t.tabIndex]))
        .toEqual([["Green", "true", 0], ["Blue", "false", -1], ["Purple", "false", -1], ["Orange", "false", -1], ["Red", "false", -1], ["Gray", "false", -1]]);
    });

    it("lists what a module adds, Ungroup and Close in the card, and Delete too while a module keeps closed groups", async () => {
      const groups = await renderGroupAsync("Top");
      const run = vi.spyOn(TestBed.inject(CommandService), "runAsync").mockResolvedValue(null);
      const rows = (): string[] => DomFixture.all(openCard(), ".nol-tab-set-row").map(t => String(t.lastChild?.textContent).trim());
      await press(button(), "F2");
      const plain = rows();
      const kept: string[] = [];
      groups.onClosing("notes.note", t => kept.push(t.name));
      await settleAsync();
      const keeping = rows();
      DomFixture.one(openCard(), "[data-command]").click();
      await vi.waitFor(() => expect(card()).toBeNull());
      await press(button(), "F2");
      DomFixture.one(openCard(), "[data-action=ungroup]").click();
      await settleAsync();
      const ungrouped = [groups.sets().sets.length, layout.layout().documents.tabs.length];
      groups.create([note("note 1"), note("note 2")], "Trip");
      await settleAsync();
      await press(button(), "F2");
      DomFixture.one(openCard(), "[data-action=close]").click();
      await settleAsync();
      groups.create([note("note 3")], "Home");
      await settleAsync();
      await press(button(), "F2");
      DomFixture.one(openCard(), "[data-action=delete]").click();
      await settleAsync();

      expect([plain, keeping]).toEqual([["New note", "Ungroup", "Close these 2 tabs"], ["New note", "Ungroup", "Close the group and keep it", "Delete the group"]]);
      expect(run.mock.calls.map(t => t[0])).toEqual(["notes.new"]);
      expect([ungrouped, kept, layout.layout().documents.tabs]).toEqual([[0, 4], ["Trip"], [note("note 0")]]);
    });

    it("walks through a group's name with the arrow keys, and leaves F2 on it to the group", async () => {
      await renderGroupAsync("Panel");
      DomFixture.tabOf(root, note("note 0")).focus();
      await press(DomFixture.tabOf(root, note("note 0")), "ArrowDown");
      const onName = document.activeElement === button();
      await press(button(), "ArrowDown");
      const after = layout.layout().documents.active;
      await press(DomFixture.tabOf(root, note("note 1")), "ArrowUp");

      expect([onName, after, document.activeElement === button()]).toEqual([true, note("note 1"), true]);
    });

    it("lists the tabs under their groups in Show all tabs", async () => {
      await renderGroupAsync("Top", 40);
      DomFixture.one(root, ".nol-tab-group-overflow").click();
      await settleAsync();
      const menu = DomFixture.present(document.querySelector<HTMLElement>(".nol-tab-group-overflow-menu"));
      const titles = DomFixture.all(menu, ".nol-tab-group-overflow-set");
      const inside = DomFixture.all(menu, ".nol-tab-group-overflow-in-set");

      expect(titles.map(t => t.textContent.trim())).toEqual(["Trip"]);
      expect(inside.map(t => [t.dataset["tab"], t.getAttribute("aria-description")])).toEqual(["note 1", "note 2"].map(t => [note(t).key, "In the group Trip"]));
      expect(titles[0]?.nextElementSibling).toBe(inside[0]);
    });

    it("drags a whole group by its name, with its color and its name at the pointer", async () => {
      const groups = await renderGroupAsync("Top");
      const [from, to] = [button().getBoundingClientRect(), boxes(`${strip} nol-tab`).at(-1)];
      const at = (type: string, x: number, y: number): PointerEvent => new PointerEvent(type, { pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true });
      const y = from.top + from.height / 2;
      button().dispatchEvent(at("pointerdown", from.left + 5, y));
      document.dispatchEvent(at("pointermove", (to?.right ?? Number.NaN) - 5, y));
      await settleAsync();
      const label = DomFixture.one(root, ".nol-drag-label");
      const seen = [label.textContent.trim(), DomFixture.all(label, ".nol-drag-label-set").length, DomFixture.all(root, `${strip} .nol-tab-dragged`).length];
      document.dispatchEvent(at("pointerup", (to?.right ?? Number.NaN) - 5, y));
      await settleAsync();

      expect(seen).toEqual([expect.stringContaining("Trip"), 1, 3]);
      expect([layout.layout().documents.tabs, groups.sets().sets[0]?.keys]).toEqual([["note 0", "note 3", "note 1", "note 2"].map(t => note(t)), [note("note 1").key, note("note 2").key]]);
    });
  });
});
