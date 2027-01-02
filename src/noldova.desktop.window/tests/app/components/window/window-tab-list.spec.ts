/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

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
import { DocumentGroup } from "../../../../src/app/models/layout/document-group";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../../src/app/models/layout/view-type";
import type { TabSet } from "../../../../src/app/models/layout/tab-set";
import { DocumentLook } from "../../../../src/app/models/document-look";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { MenuSection } from "../../../../src/app/models/menu-section";
import { ShellViews } from "../../../../src/app/models/shell-views";
import { Toolbar } from "../../../../src/app/models/toolbar";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { LiveViewService } from "../../../../src/app/services/live-view.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { SettingsService } from "../../../../src/app/services/settings.service";
import { TabLabelService } from "../../../../src/app/services/tab-label.service";
import { TabSetService } from "../../../../src/app/services/tab-set.service";
import { ToolbarService } from "../../../../src/app/services/toolbar.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { MediaFixture } from "../../../fixtures/media.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../../fixtures/settings.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<p>page</p>"
})
class TestPageComponent {
}

interface IPanelEdges {
  readonly panel: HTMLElement;
  readonly page: HTMLElement;
  readonly meeting: number;
  readonly outer: number;
  readonly panelLines: readonly string[];
  readonly pageLines: readonly string[];
}

describe("The document tabs of a window with browser-style tabs", () => {
  const { tabsSide } = SettingsFixture;
  const files = new ViewTab("files.tree");
  const search = new ViewTab("files.search");
  const registry = new ViewRegistry([new ViewType("desktop.tabs", DockSide.Left, false), new ViewType("files.tree", DockSide.Left, false), new ViewType("files.search", DockSide.Right, false)],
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

  async function renderAsync(initial: Layout, platform: string = "win32", choice: string = "Panel", mode: ThemeMode = ThemeMode.Light, size: number = 700): Promise<void> {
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
    root.style.height = `${size}px`;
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

  function shownInList(): number {
    return DomFixture.all(root, "nol-tab-list nol-tab").filter(t => t.checkVisibility({ visibilityProperty: true })).length;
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

  function linesOf(target: HTMLElement): readonly string[] {
    const style = getComputedStyle(target);
    return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
  }

  function readEdges(side: DockSide, isFolded: boolean): IPanelEdges {
    const panel = DomFixture.one(root, isFolded ? ".nol-dock-strip" : "nol-tab-group[data-side] .nol-tab-group-card");
    const page = DomFixture.one(root, "nol-tab-group:not([data-side]) .nol-tab-group-card");
    const [around, dock, beside] = [DomFixture.one(root, "nol-workspace").getBoundingClientRect(), panel.getBoundingClientRect(), page.getBoundingClientRect()];
    const meeting = { [DockSide.Left]: beside.left - dock.right, [DockSide.Right]: dock.left - beside.right, [DockSide.Bottom]: dock.top - beside.bottom }[side];
    const outer = { [DockSide.Left]: dock.left - around.left, [DockSide.Right]: around.right - dock.right, [DockSide.Bottom]: around.bottom - dock.bottom }[side];
    return { panel, page, meeting, outer, panelLines: linesOf(panel), pageLines: linesOf(page) };
  }

  async function readForcedAsync(side: DockSide, isFolded: boolean): Promise<IPanelEdges> {
    try {
      await MediaFixture.forceColorsAsync("active");
      return readEdges(side, isFolded);
    }
    finally {
      await MediaFixture.forceColorsAsync("none");
    }
  }

  function keepToolbar(): void {
    const toolbar = new Toolbar("notes.main", "Main", [new MenuSection("notes.create", [new CommandRow("notes.new", {}, "New note", "add", null, true, MenuCheck.None, false)])]);
    TestBed.configureTestingModule({ providers: [{ provide: ToolbarService, useValue: { rowsOf: () => [[toolbar]], hasContent: () => true } }] });
  }

  for (const [place, choice, hasToolbar, mode] of [
    ["the tabs in a panel", "Panel", false, ThemeMode.Light],
    ["the tabs in a panel", "Panel", false, ThemeMode.Dark],
    ["the tabs on top", "Top", false, ThemeMode.Light],
    ["a toolbar below the window's row", "Panel", true, ThemeMode.Light]
  ] as const)
    for (const side of [DockSide.Left, DockSide.Right, DockSide.Bottom])
      for (const isFolded of [false, true])
        it(`sets the ${isFolded ? "folded" : "open"} panel at ${side} apart from the page by its color alone, with no line and no strip between them, with ${place}, in ${mode} mode`, async () => {
          if (hasToolbar)
            keepToolbar();
          const opened = choice === "Top" ? notes(2).openView(files, registry, true, side).resizeDock(side, 16) : inPanel(notes(2), side, 16);
          await renderAsync(isFolded ? opened.toggleDock(side) : opened, "win32", choice, mode);
          const shown = readEdges(side, isFolded);
          const forced = await readForcedAsync(side, isFolded);

          expect(shown.panelLines).toEqual(["0px", "0px", "0px", "0px"]);
          expect(shown.pageLines.slice(1)).toEqual(["0px", "0px", "0px"]);
          expect(getComputedStyle(shown.panel).backgroundColor).toBe(AppearanceFixture.readColor(DefaultTheme.theme, mode, "window"));
          expect(getComputedStyle(shown.page).backgroundColor).toBe(AppearanceFixture.readColor(DefaultTheme.theme, mode, "panel"));
          for (const { meeting, outer } of [shown, forced]) {
            expect(Math.abs(meeting)).toBeLessThan(0.05);
            expect(Math.abs(outer)).toBeLessThan(0.05);
          }
          expect(forced.panelLines[{ [DockSide.Left]: 1, [DockSide.Right]: 3, [DockSide.Bottom]: 0 }[side]]).toBe("1px");
        });

  for (const side of [DockSide.Left, DockSide.Right, DockSide.Bottom])
    for (const isFolded of [false, true])
      it(`keeps the gap and the lines of the ${isFolded ? "folded" : "open"} panel at ${side} in an app without browser-style tabs`, async () => {
        TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true } }] });
        const opened = notes(2).openView(files, registry, true, side).resizeDock(side, 16);
        await renderAsync(isFolded ? opened.toggleDock(side) : opened, "win32", "Top");
        const shown = readEdges(side, isFolded);
        const forced = await readForcedAsync(side, isFolded);

        for (const { meeting, outer, panelLines, pageLines } of [shown, forced]) {
          AppearanceFixture.expectPixels(meeting, pixels(0.25));
          expect(outer).toBeGreaterThan(1);
          expect([panelLines, pageLines.slice(1)]).toEqual([["1px", "1px", "1px", "1px"], ["1px", "1px", "1px"]]);
        }
      });

  for (const side of [DockSide.Left, DockSide.Right, DockSide.Bottom])
    it(`lays the sash of the panel at ${side} over its edge with the page, as wide as the gap between two pages and three quarters of it on the panel, where its dots stand whole, shown at rest under forced colors, takes the pointer there and no further, and has none while the panel is maximized`, async () => {
      await renderAsync(inPanel(notes(2), side, 16));
      const sash = DomFixture.one(root, "nol-sash");
      const box = sash.getBoundingClientRect();
      const isUpright = side !== DockSide.Bottom;
      const readEdge = (): number => {
        const page = DomFixture.one(root, "nol-tab-group:not([data-side])").getBoundingClientRect();
        return { [DockSide.Left]: page.left, [DockSide.Right]: page.right, [DockSide.Bottom]: page.bottom }[side];
      };
      const readDots = (): readonly number[] => DomFixture.all(sash, ".nol-sash-dot").map(t => t.getBoundingClientRect())
        .flatMap(t => isUpright ? [t.left, t.right] : [t.top, t.bottom]).map(t => (t - readEdge()) * inward);
      const edge = readEdge();
      const [start, thickness] = isUpright ? [box.left, box.width] : [box.top, box.height];
      const isTaken = (offset: number): boolean =>
        sash.contains(isUpright ? document.elementFromPoint(edge + offset, box.top + box.height / 3) : document.elementFromPoint(box.left + box.width / 3, edge + offset));
      const inward = side === DockSide.Left ? -1 : 1;
      const taken = [thickness * 0.75 + 1.5, 2, -0.5, thickness * -0.25 - 1.5].map(t => isTaken(t * inward));
      const dots = [readDots()];
      try {
        await MediaFixture.forceColorsAsync("active");
        await settleAsync();
        await vi.waitFor(() => expect([".nol-sash-bar", ".nol-sash-grip"].map(t => getComputedStyle(DomFixture.one(sash, t)).opacity)).toEqual(["0", "1"]));
        dots.push(readDots());
      }
      finally {
        await MediaFixture.forceColorsAsync("none");
      }
      layout.toggleMaximized(side);
      await settleAsync();

      AppearanceFixture.expectPixels(thickness, pixels(0.25));
      AppearanceFixture.expectPixels(start + thickness / 2, edge + inward * thickness / 4);
      expect(dots.map(t => t.length)).toEqual([6, 6]);
      expect(Math.min(...dots.flat())).toBeGreaterThan(-0.05);
      expect(taken).toEqual([false, true, true, false]);
      expect(root.querySelector("nol-sash")).toBeNull();
    });

  it("shows nothing of the panel's sash at rest and its bar while it is in use, and moves nothing for it", async () => {
    await renderAsync(inPanel(notes(2)));
    const sash = DomFixture.one(root, "nol-sash");
    const readShown = (): readonly string[] => [".nol-sash-bar", ".nol-sash-grip"].map(t => getComputedStyle(DomFixture.one(sash, t)).opacity);
    const readPlaces = (): readonly number[] => ["nol-sash", "nol-tab-group[data-side]", "nol-tab-group:not([data-side])"].map(box).flatMap(t => [t.left, t.top, t.width, t.height]);
    const places = readPlaces();
    await vi.waitFor(() => expect(readShown()).toEqual(["0", "0"]));
    await userEvent.keyboard("{Shift}");
    sash.focus();
    await vi.waitFor(() => expect(readShown()).toEqual(["1", "0"]));
    const used = readPlaces();
    sash.blur();

    await vi.waitFor(() => expect(readShown()).toEqual(["0", "0"]));
    expect(used).toEqual(places);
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

  async function giveButtonAsync(tab: DocumentTab): Promise<HTMLElement> {
    const button = { glyph: "volume_up", label: "Mute tab", description: "playing sound", command: "notes.new" };
    TestBed.inject(TabLabelService).setLook(tab, DocumentLook.none.updated({ imageGlyph: "public", button, buttonRoom: true }));
    await settleAsync();
    return DomFixture.tabOf(root, tab);
  }

  async function expectSpokenAsync(tab: DocumentTab, told: string): Promise<void> {
    await expect.element(DomFixture.tabOf(root, tab)).toHaveAccessibleName(`${TestBed.inject(TabLabelService).of(tab).title}, ${told}`);
    for (const description of ["Preview", "Garden, Beds"])
      await expect.element(DomFixture.tabOf(root, tab)).toHaveAccessibleDescription(expect.stringContaining(description));
  }

  function pressedAt(shown: HTMLElement, place: number): Element | null {
    const { top, height } = shown.getBoundingClientRect();
    return document.elementFromPoint(place, top + height / 2)?.closest("button, nol-tab") ?? null;
  }

  for (const [choice, count, size] of [["Top", 2, 26], ["Top", 14, 26], ["Panel", 2, 26], ["Panel", 2, 10]] as const)
    it(`gives a tab's button and its Close each its own place to press, and moves nothing when the button goes, with ${count} tabs ${choice === "Top" ? "on top" : `in a panel ${size} rem wide`}`, async () => {
      await renderAsync(choice === "Top" ? notes(count) : inPanel(notes(count), DockSide.Left, size), "win32", choice);
      const tab = note(`note ${count - 1}`);
      const shown = await giveButtonAsync(tab);
      const [button, close] = [".nol-tab-button", ".nol-tab-close"].map(t => DomFixture.one(shown, t));
      const bounds = shown.getBoundingClientRect();
      const targets = [button, close].map(t => DomFixture.present(t).getBoundingClientRect());
      const pressed = targets.map(t => [pressedAt(shown, t.left + 1), pressedAt(shown, t.right - 1)]);
      const places = (): readonly number[] => [...DomFixture.all(root, "nol-tab"), DomFixture.one(shown, ".nol-tab-label")].flatMap((t, index, all) => {
        const { left, right, top } = t.getBoundingClientRect();
        return index === all.length - 1 ? [left, top] : [left, right, top];
      });
      const before = places();
      const labels = TestBed.inject(TabLabelService);
      labels.changeLook(tab, labels.lookOf(tab), { button: null });
      await settleAsync();

      expect(pressed).toEqual([[button, button], [close, close]]);
      for (const target of targets) {
        expect(target.width).toBeGreaterThanOrEqual(24);
        expect(target.left).toBeGreaterThanOrEqual(bounds.left - 0.5);
        expect(target.right).toBeLessThanOrEqual(bounds.right + 0.5);
      }
      expect(DomFixture.maybe(shown, ".nol-tab-button")).toBeNull();
      expect(places()).toEqual(before);
      expect(errors).toEqual([]);
    });

  for (const side of [DockSide.Left, DockSide.Bottom])
    it(`gives every press on a tab's image in the panel folded at ${side} to the tab, never to its button, and names what the button tells beside the tab's own descriptions, as it changes and in the open panel`, async () => {
      await renderAsync(inPanel(notes(1), side, 16).openDocument(note("note 1"), true).toggleDock(side));
      const tab = note("note 1");
      const shown = await giveButtonAsync(tab);
      const labels = TestBed.inject(TabLabelService);
      labels.changeLook(tab, labels.lookOf(tab), { tooltip: "Garden, Beds" });
      await settleAsync();
      const { left, right } = shown.getBoundingClientRect();
      const places = Array.from({ length: Math.floor(right - left) - 1 }, (_, index) => left + 1 + index);

      expect(places.length).toBeGreaterThan(20);
      expect(places.filter(t => pressedAt(shown, t) !== shown)).toEqual([]);
      await expectSpokenAsync(tab, "playing sound");
      const muted = { glyph: "volume_off", label: "Unmute tab", description: "muted", command: "notes.new" };
      labels.changeLook(tab, labels.lookOf(tab), { button: muted });
      await settleAsync();
      await expectSpokenAsync(tab, "muted");
      layout.toggleDock(side);
      await settleAsync();
      await expectSpokenAsync(tab, "muted");
    });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      for (const side of [DockSide.Left, DockSide.Right, DockSide.Bottom])
        it(`shows a tab's button as a small glyph at the corner of its image in the panel folded at ${side}, whole and on a round ground, as it changes, until it goes or the panel opens, with the ${theme.id} theme in ${mode} mode`, async () => {
          await renderAsync(inPanel(notes(2), side, 16).toggleDock(side));
          AppearanceFixture.apply(theme, mode);
          const tab = note("note 1");
          const shown = await giveButtonAsync(tab);
          const glyphOf = (element: Element): string => getComputedStyle(element, "::after").content;
          const first = glyphOf(shown);
          const style = getComputedStyle(shown, "::after");
          const [width, height, font] = [style.width, style.height, style.fontSize].map(t => Number.parseFloat(t));
          const [right, bottom] = [style.right, style.bottom].map(t => Number.parseFloat(t));
          const look = [style.color, style.backgroundColor, style.borderRadius, style.pointerEvents];
          const expected = [...["text", "window"].map(t => AppearanceFixture.readColor(theme, mode, t)), "50%", "none"];
          const fontOf = (read: CSSStyleDeclaration): readonly string[] => [read.fontFamily, read.fontWeight, read.fontVariationSettings, read.fontFeatureSettings];
          const symbols = [fontOf(style), fontOf(getComputedStyle(DomFixture.one(shown, ".nol-tab-image-glyph")))];
          const bounds = shown.getBoundingClientRect();
          const image = DomFixture.one(shown, ".nol-tab-image").getBoundingClientRect();
          const labels = TestBed.inject(TabLabelService);
          const muted = { glyph: "volume_off", label: "Unmute tab", description: "muted", command: "notes.new" };
          labels.changeLook(tab, labels.lookOf(tab), { button: muted });
          await settleAsync();
          const second = glyphOf(shown);
          const other = glyphOf(DomFixture.tabOf(root, note("note 0")));
          layout.toggleDock(side);
          await settleAsync();
          const open = glyphOf(DomFixture.tabOf(root, tab));
          layout.toggleDock(side);
          labels.changeLook(tab, labels.lookOf(tab), { button: null });
          await settleAsync();

          expect([first, second, other, open, glyphOf(DomFixture.tabOf(root, tab))]).toEqual(["\"volume_up\"", "\"volume_off\"", "none", "none", "none"]);
          AppearanceFixture.expectPixels(width ?? Number.NaN, image.width * 0.8125);
          AppearanceFixture.expectPixels(height ?? Number.NaN, image.width * 0.8125);
          AppearanceFixture.expectPixels(font ?? Number.NaN, image.width * 0.75);
          expect([right, bottom].every(t => (t ?? Number.NaN) >= 0)).toBe(true);
          AppearanceFixture.expectPixels(bounds.right - (right ?? Number.NaN), Math.min(bounds.right, image.right + image.width * 0.375));
          AppearanceFixture.expectPixels(bounds.bottom - (bottom ?? Number.NaN), Math.min(bounds.bottom, image.bottom + image.height * 0.3125));
          expect(look).toEqual(expected);
          expect(symbols[0]).toEqual(symbols[1]);
        });

  for (const side of [DockSide.Left, DockSide.Right, DockSide.Bottom])
    it(`shows a tab's button at the lower left corner of its image in a right-to-left window's panel folded at ${side}`, async () => {
      await renderAsync(inPanel(notes(2), side, 16).toggleDock(side));
      root.dir = "rtl";
      const shown = await giveButtonAsync(note("note 1"));
      const style = getComputedStyle(shown, "::after");
      const [left, bottom] = [style.left, style.bottom].map(t => Number.parseFloat(t));
      const bounds = shown.getBoundingClientRect();
      const image = DomFixture.one(shown, ".nol-tab-image").getBoundingClientRect();

      expect(left ?? Number.NaN).toBeGreaterThanOrEqual(0);
      AppearanceFixture.expectPixels(bounds.left + (left ?? Number.NaN), Math.max(bounds.left, image.left - image.width * 0.375));
      AppearanceFixture.expectPixels(bounds.bottom - (bottom ?? Number.NaN), Math.min(bounds.bottom, image.bottom + image.height * 0.3125));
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

  for (const isSaved of [true, false])
    it(`shows the tabs in the row while another view covers them in a maximized panel ${isSaved ? "a saved layout opens with" : "the person maximized"}, and shows the page of the one that is pressed`, async () => {
      const covered = inPanel(notes(2)).openView(files, registry).activate(files);
      await renderAsync(isSaved ? covered.toggleMaximized(DockSide.Left) : inPanel(notes(2)).openView(files, registry).activate(ShellViews.tabsTab).toggleMaximized(DockSide.Left));
      const before = listed().length;
      layout.activate(files);
      await settleAsync();
      const tabs = DomFixture.all(root, "nol-window-row nol-tab");
      const [row, first] = [DomFixture.one(root, "nol-window-row").getBoundingClientRect(), tabs[0]?.getBoundingClientRect()];
      const maximized = [before, shownInList(), layout.layout().maximizedSide, tabs.map(t => t.dataset["tabKey"])];
      DomFixture.tabOf(root, note("note 0")).click();
      await settleAsync();

      expect(maximized).toEqual([isSaved ? 0 : 2, 0, DockSide.Left, [note("note 0").key, note("note 1").key]]);
      expect([(first?.width ?? 0) > 0, (first?.left ?? -1) >= row.left - 0.5, (first?.right ?? Number.NaN) <= row.right + 0.5]).toEqual([true, true, true]);
      expect([layout.layout().maximizedSide, layout.layout().documents.active, root.querySelectorAll("nol-window-row nol-tab").length]).toEqual([null, note("note 0"), 2]);
    });

  const [openDock, foldedDock, narrowDock, hidingDock] = ["open", "folded", "folded by a narrow window", "hiding by itself"] as const;
  const dockStates: readonly string[] = [openDock, foldedDock, narrowDock, hidingDock];
  const [onTop, inFront, behind] = ["on top", "in front in that dock", "behind another view in that dock"] as const;

  async function changeLeftDockAsync(state: string): Promise<void> {
    root.style.width = `${pixels(75)}px`;
    await settleAsync();
    if (layout.layout().dock(DockSide.Left).isAutoHide !== (state === hidingDock))
      layout.toggleAutoHide(DockSide.Left);
    if (state === foldedDock)
      layout.hideDock(DockSide.Left);
    else if (Object.isNull(layout.layout().maximizedSide) && !layout.layout().dock(DockSide.Left).isExpanded)
      layout.toggleDock(DockSide.Left);
    root.style.width = `${pixels(state === narrowDock ? 22 : 75)}px`;
    await settleAsync();
  }

  for (const place of [onTop, inFront, behind])
    for (const side of [DockSide.Left, DockSide.Right])
      for (const from of dockStates.filter(t => side === DockSide.Right || t !== foldedDock))
        it(`gives every page hidden behind the maximized ${side} dock the place and size it comes back to, from a left dock that is ${from} to each other state and back, with the tabs ${place}`, async () => {
          const opened = notes(4);
          const below = opened.splitGroup(note("note 3"), opened.documents.id, PanelEdge.Bottom);
          const moved = below.moveTab(note("note 2"), below.groupOf(note("note 3"))?.id ?? -1, 0).activate(note("note 3"));
          const split = moved.splitGroup(note("note 1"), moved.groupOf(note("note 0"))?.id ?? -1, PanelEdge.Right);
          const placed = (place === onTop ? split : inPanel(split, DockSide.Left, 14)).openView(search, registry).openView(files, registry);
          await renderAsync(place === inFront ? placed.activate(ShellViews.tabsTab) : placed, "win32", place === onTop ? "Top" : "Panel");
          const row = DomFixture.one(root, "nol-window-row");
          const placeOf = (name: string): readonly number[] => {
            const { x, y, width, height } = DomFixture.one(root, `[data-tab-content="${note(name).key}"]`).getBoundingClientRect();
            return [x, y, width, height];
          };
          const placesOf = (): readonly (readonly number[])[] => ["note 0", "note 1", "note 3"].map(placeOf);
          const contents = ["note 0", "note 1", "note 3"].map(t => DomFixture.one(root, `[data-tab-content="${note(t).key}"]`));
          const outcomes: string[] = [];
          for (const to of dockStates) {
            await changeLeftDockAsync(from);
            const before = placesOf();
            if (side === DockSide.Left && !layout.layout().dock(side).isExpanded)
              layout.toggleDock(side);
            layout.toggleMaximized(side);
            TestBed.inject(LiveViewService).request(note("note 2"));
            await settleAsync();
            expect([layout.layout().maximizedSide, contents.map(t => t.checkVisibility({ visibilityProperty: true }))]).toEqual([side, [false, false, false]]);
            expect(placesOf(), `once it is maximized, from ${from}`).toEqual(before);
            expect(placeOf("note 2")).toEqual(placeOf("note 3"));

            await changeLeftDockAsync(to);
            const [hidden, height] = [placesOf(), row.getBoundingClientRect().height];
            if (Object.isNull(layout.layout().maximizedSide)) {
              outcomes.push(`${to}: ends it`);
              continue;
            }

            layout.toggleMaximized(side);
            await settleAsync();
            outcomes.push(`${to}: ${Math.sign(row.getBoundingClientRect().height - height)}`);
            expect(hidden, `before it is restored, to ${to}`).toEqual(placesOf());
            expect(placeOf("note 2")).toEqual(placeOf("note 3"));
          }

          expect(contents.map(t => t.isConnected && t.checkVisibility({ visibilityProperty: true }))).toEqual([true, true, true]);
          const grown = place === behind && side === DockSide.Left ? 1 : 0;
          const lowered = place === behind && side === DockSide.Right && from !== foldedDock ? -1 : 0;
          const ending = side === DockSide.Left ? [foldedDock] : from === hidingDock ? [openDock, foldedDock, narrowDock] : [];
          expect(outcomes).toEqual(dockStates.map(t => `${t}: ${ending.some(u => u === t) ? "ends it" : t === openDock || t === foldedDock ? lowered : grown}`));
        });

  for (const side of [DockSide.Left, DockSide.Right])
    for (const [from, wasFolded] of [[-0.25, false], [0.25, false], [0.25, true], [0.75, true]] as const)
      for (const isListBelow of [true, false])
        it(`gives the hidden pages the place they come back to at each height, with the tabs ${isListBelow ? "behind another view in" : "in a folded side dock above"} a bottom dock ${from}rem from folding, ${wasFolded ? "folded" : "open"} before, and the ${side} dock maximized`, async () => {
          const opened = notes(2);
          const split = opened.splitGroup(note("note 1"), opened.documents.id, PanelEdge.Bottom);
          const beside = side === DockSide.Left ? DockSide.Right : DockSide.Left;
          const listed = isListBelow ? inPanel(split, DockSide.Bottom, 14) : inPanel(split, beside, 14).toggleDock(beside);
          await renderAsync(listed.openView(files, registry, true, DockSide.Bottom).resizeDock(DockSide.Bottom, 14).openView(search, registry, true, side));
          const row = DomFixture.one(root, "nol-window-row");
          const workspace = DomFixture.one(root, "nol-workspace");
          const geometry = layout.geometry();
          const folding = 700 - pixels(geometry.maximumSize(DockSide.Bottom) - layout.layout().dock(DockSide.Bottom).minimumSize(geometry.metrics));
          const resizeAsync = async (rem: number): Promise<void> => {
            root.style.height = `${folding + pixels(rem)}px`;
            await settleAsync();
          };
          const read = (): readonly unknown[] => [layout.geometry().closedSides.has(DockSide.Bottom), row.getBoundingClientRect().height, workspace.getBoundingClientRect().height];
          const placesOf = (): readonly (readonly number[])[] => ["note 0", "note 1"].map(t => {
            const { x, y, width, height } = DomFixture.one(root, `[data-tab-content="${note(t).key}"]`).getBoundingClientRect();
            return [x, y, width, height];
          });
          const isFolded = from < 0;
          const enterAsync = async (): Promise<void> => {
            await resizeAsync(wasFolded ? -2 : 6);
            await resizeAsync(from);
          };
          const toggleAsync = async (): Promise<void> => {
            layout.toggleMaximized(side);
            await settleAsync();
          };
          await enterAsync();
          const [before, state] = [placesOf(), read()];
          expect([state[0], state[1]]).toEqual([isFolded, pixels(isFolded || !isListBelow ? 2.5 : 2)]);
          await toggleAsync();
          expect([layout.layout().maximizedSide, row.getBoundingClientRect().height]).toEqual([side, pixels(2.5)]);
          expect(placesOf(), "once it is maximized").toEqual(before);
          await toggleAsync();
          expect([placesOf(), read()], "restored at the same height").toEqual([before, state]);

          for (const to of [-0.25, 0.25, 0.75]) {
            await enterAsync();
            await toggleAsync();
            await resizeAsync(to);
            const hidden = placesOf();
            await toggleAsync();
            expect(hidden, `before it is restored at ${to}rem`).toEqual(placesOf());
            expect(read()[0]).toBe(to < 0);
          }
        });

  it("shows the tabs of both sides of a split page in the row while another view covers them in a maximized panel", async () => {
    const opened = notes(3);
    const split = opened.splitGroup(note("note 2"), opened.documents.id, PanelEdge.Right);
    await renderAsync(inPanel(split).openView(files, registry).activate(files).toggleMaximized(DockSide.Left));

    expect(DomFixture.all(root, "nol-window-row .nol-window-row-segment").map(t => DomFixture.all(t, "nol-tab").map(u => u.dataset["tabKey"])))
      .toEqual([[note("note 0").key, note("note 1").key], [note("note 2").key]]);
  });

  for (const isMixed of [false, true])
    it(`shows the tabs of every group of a page split ${isMixed ? "both ways" : "in two, one below the other"}, side by side in the row, while another view covers them in a maximized panel, and shows the lower page once its tab is pressed`, async () => {
      const opened = notes(4);
      const stacked = opened.splitGroup(note("note 3"), opened.documents.id, PanelEdge.Bottom);
      const split = isMixed ? stacked.splitGroup(note("note 2"), stacked.groupOf(note("note 0"))?.id ?? -1, PanelEdge.Right) : stacked;
      await renderAsync(inPanel(split).openView(files, registry).activate(files).toggleMaximized(DockSide.Left));
      const row = DomFixture.one(root, "nol-window-row").getBoundingClientRect();
      const tabs = DomFixture.all(root, "nol-window-row nol-tab").filter(t => t.checkVisibility({ visibilityProperty: true }));
      const places = tabs.map(t => t.getBoundingClientRect());
      const lower = DomFixture.one(root, `nol-window-row nol-tab[data-tab-key="${note("note 3").key}"]`);
      const place = lower.getBoundingClientRect();
      const isPressable = lower.contains(document.elementFromPoint(place.left + place.width / 2, place.top + place.height / 2));
      const segments = DomFixture.all(root, "nol-window-row .nol-window-row-segment").length;
      lower.click();
      await settleAsync();
      const group = `nol-tab-group[data-group="${layout.layout().groupOf(note("note 3"))?.id ?? -1}"]`;

      expect([segments, isPressable]).toEqual([isMixed ? 3 : 2, true]);
      expect(tabs.map(t => t.dataset["tabKey"])).toEqual(["note 0", "note 1", "note 2", "note 3"].map(t => note(t).key));
      for (const [index, t] of places.entries()) {
        expect(t.width).toBeGreaterThan(0);
        expect(t.left).toBeGreaterThanOrEqual((places[index - 1]?.right ?? row.left) - 0.5);
        expect(t.right).toBeLessThanOrEqual(row.right + 0.5);
      }
      expect([layout.layout().maximizedSide, layout.layout().documents.active]).toEqual([null, note("note 3")]);
      expect(DomFixture.all(root, `${group} [role=tablist] nol-tab`).map(t => t.dataset["tabKey"])).toEqual([note("note 3").key]);
    });

  function inNine(): Layout {
    const idOf = (from: Layout, index: number): number => from.groupOf(note(`note ${index}`))?.id ?? -1;
    const rows = [[3, 0], [6, 3]].reduce((from, [tab = 0, over = 0]) => from.splitGroup(note(`note ${tab}`), idOf(from, over), PanelEdge.Bottom), notes(9));
    return [1, 2, 4, 5, 7, 8].reduce((from, tab) => from.splitGroup(note(`note ${tab}`), idOf(from, tab - 1), PanelEdge.Right), rows);
  }

  function pressableGroups(end: number = Number.POSITIVE_INFINITY): boolean[] {
    return DomFixture.all(root, "nol-window-row .nol-window-row-segment").map(t => DomFixture.all(t, "nol-tab, .nol-tab-group-overflow").some(u => {
      const place = u.getBoundingClientRect();
      const x = place.left + place.width / 2;
      return x < end && u.contains(document.elementFromPoint(x, place.top + place.height / 2));
    }));
  }

  for (const platform of ["win32", "linux"])
    it(`folds the menus before they take the room of nine groups' tabs or of the window's buttons while another view covers the panel in a maximized dock, and unfolds them in a wide window, on ${platform}`, async () => {
      await renderAsync(inPanel(inNine()).openView(files, registry).activate(files).toggleMaximized(DockSide.Left), platform);
      const row = DomFixture.one(root, "nol-window-row");
      const buttons = platform === "linux" ? DomFixture.one(row, "nol-window-controls").getBoundingClientRect().width : 138;
      if (platform === "win32")
        row.style.paddingRight = `${buttons}px`;
      const folded: boolean[] = [];
      for (const width of [90, 80, 70, 60, 50, 45, 90]) {
        root.style.width = `${pixels(width)}px`;
        await settleAsync();
        const end = row.getBoundingClientRect().right - buttons;
        folded.push(!Object.isNull(row.querySelector(".nol-window-row-menu-bar-folded")));

        expect(pressableGroups(end)).toEqual(Array.from({ length: 9 }, () => true));
        expect(DomFixture.one(row, ".nol-window-row-tabs").getBoundingClientRect().right).toBeLessThanOrEqual(end + 0.5);
        if (platform === "linux")
          expect(DomFixture.one(row, "nol-window-controls").getBoundingClientRect().right).toBeLessThanOrEqual(row.getBoundingClientRect().right + 0.5);
      }

      expect([folded[0], folded[5], folded[6]]).toEqual([false, true, false]);
    });

  it("keeps a tab or the list of the tabs of each of nine groups in reach beside the traffic lights of a narrow window while another view covers the panel in a maximized dock", async () => {
    await renderAsync(inPanel(inNine()).openView(files, registry).activate(files).toggleMaximized(DockSide.Left), "darwin");
    root.style.width = "640px";
    await settleAsync();
    const widths = DomFixture.all(root, "nol-window-row .nol-window-row-segment").map(t => t.getBoundingClientRect().width);

    expect(pressableGroups()).toEqual(Array.from({ length: 9 }, () => true));
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(pixels(1));
  });

  for (const isClosed of [true, false])
    it(`shows the pages and their tabs again when the person ${isClosed ? "closes the panel" : "chooses the top"} while its dock, which keeps another view, is maximized`, async () => {
      const opened = notes(3);
      await renderAsync(inPanel(opened.splitGroup(note("note 2"), opened.documents.id, PanelEdge.Bottom)).openView(files, registry).toggleMaximized(DockSide.Left));
      vi.spyOn(TestBed.inject(SettingsService), "setAsync").mockImplementation((_, value) => {
        choose(String(value));
        return Promise.resolve();
      });
      const before = layout.layout().maximizedSide;
      if (isClosed)
        layout.close(ShellViews.tabsTab);
      else
        choose("Top");
      await settleAsync();
      const shown = DomFixture.all(root, "nol-tab").filter(t => t.checkVisibility({ visibilityProperty: true })).map(t => t.dataset["tabKey"]);

      expect([before, layout.layout().maximizedSide, layout.layout().isOpen(files), layout.layout().isOpen(ShellViews.tabsTab)]).toEqual([DockSide.Left, null, true, false]);
      expect(shown).toEqual(expect.arrayContaining(["note 0", "note 1", "note 2"].map(t => note(t).key)));
    });

  it("moves the focus along the tabs of a lower page, which keep their own row, once another view covered the panel that listed them", async () => {
    const opened = notes(3);
    const split = opened.splitGroup(note("note 2"), opened.documents.id, PanelEdge.Bottom);
    await renderAsync(inPanel(split.moveTab(note("note 1"), split.groupOf(note("note 2"))?.id ?? -1, 0)).openView(files, registry).activate(ShellViews.tabsTab));
    const before = shownInList();
    layout.activate(files);
    await settleAsync();
    const strip = DomFixture.one(root, `nol-tab-group[data-group="${layout.layout().groupOf(note("note 1"))?.id ?? -1}"] [role=tablist]`);
    const focused: (string | undefined)[] = [];
    for (const key of ["End", "Home"]) {
      strip.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await settleAsync();
      focused.push(document.activeElement?.closest<HTMLElement>("nol-tab")?.dataset["tabKey"]);
    }

    expect([before, shownInList()]).toEqual([3, 0]);
    expect(focused).toEqual([note("note 2").key, note("note 1").key]);
  });

  it("lists the tabs once, in the strip or in the panel, as the person folds the panel and opens it again", async () => {
    await renderAsync(inPanel(notes(3)));
    const seen = [listed().length];
    for (let round = 0; round < 2; round++) {
      layout.toggleDock(DockSide.Left);
      await settleAsync();
      seen.push(listed().length);
    }

    expect(seen).toEqual([3, 3, 3]);
  });

  it("keeps the page's part marked as the one that is shown while a view in a dock has the focus", async () => {
    await renderAsync(inPanel(notes(2)).openView(search, registry));
    layout.focusGroup(layout.layout().groupOf(search)?.id ?? -1);
    await settleAsync();

    expect(layout.currentGroup().has(search)).toBe(true);
    expect(DomFixture.one(root, "nol-tab-list .nol-tab-group-list").classList.contains("nol-tab-group-list-quiet")).toBe(false);
  });

  for (const isFolded of [false, true])
    it(`brings the selected tab back in sight on Home, on End and when it moves, and leaves the list where it was scrolled when another tab closes, in the ${isFolded ? "folded" : "open"} panel`, async () => {
      const initial = inPanel(notes(40).activate(note("note 0")));
      await renderAsync(isFolded ? initial.toggleDock(DockSide.Left) : initial, "win32", "Panel", ThemeMode.Light, 400);
      const list = DomFixture.one(root, "nol-tab-list");
      const isInSight = (name: string): boolean => {
        const [tab, frame] = [DomFixture.tabOf(root, note(name)).getBoundingClientRect(), list.getBoundingClientRect()];
        return tab.top >= frame.top - 0.5 && tab.bottom <= frame.bottom + 0.5;
      };
      const scrollAsync = async (top: number): Promise<void> => {
        list.scrollTop = top;
        await settleAsync();
      };
      const pressAsync = async (key: string): Promise<void> => {
        DomFixture.one(root, "nol-tab-list [role=tablist]").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        await settleAsync();
      };
      const seen: boolean[] = [];
      await scrollAsync(10000);
      seen.push(isInSight("note 0"));
      await pressAsync("a");
      seen.push(isInSight("note 0"));
      await pressAsync("Home");
      seen.push(isInSight("note 0"));
      await pressAsync("End");
      await scrollAsync(0);
      seen.push(isInSight("note 39"));
      await pressAsync("End");
      seen.push(isInSight("note 39"));
      await scrollAsync(0);
      layout.close(note("note 1"));
      await settleAsync();
      seen.push(isInSight("note 39"));
      layout.moveTab(note("note 39"), layout.layout().documents.id, 30, true);
      await settleAsync();
      seen.push(isInSight("note 39"));

      expect(seen).toEqual([false, false, true, false, true, false, true]);
    });

  it("keeps the window's row a row of its own while a toolbar stands below it", async () => {
    keepToolbar();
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

  function beside(tabs: readonly ViewTab[]): Layout {
    const opened = notes(2);
    const [first, ...rest] = tabs;
    if (Object.isUndefined(first))
      return opened;
    const split = opened.openView(first, registry).splitGroup(first, opened.documents.id, PanelEdge.Right);
    const groupId = split.groupOf(first)?.id ?? -1;
    return rest.reduce((current, t) => current.openView(t, registry).moveTab(t, groupId, 1), split);
  }

  for (const side of [DockSide.Left, DockSide.Right, DockSide.Bottom])
    it(`keeps every tab in the panel while it is maximized at ${side}, as after a restart, and shows the page of the one that is pressed`, async () => {
      await renderAsync(inPanel(notes(3), side).toggleMaximized(side));
      const maximized = [listed(), layout.layout().maximizedSide, root.querySelectorAll("nol-window-row nol-tab").length];
      const hidden = DomFixture.all(root, ".nol-tab-group-concealed").map(t => t.checkVisibility({ visibilityProperty: true }));
      DomFixture.tabOf(root, note("note 0")).click();
      await settleAsync();

      expect(maximized).toEqual([["note 0", "note 1", "note 2"].map(t => note(t).key), side, 0]);
      expect(hidden).toEqual([false]);
      expect([layout.layout().maximizedSide, layout.layout().documents.active, listed().length]).toEqual([null, note("note 0"), 3]);
      expect(root.querySelectorAll(".nol-tab-group-concealed")).toHaveLength(0);
    });

  it("keeps the folded panel's tabs in its strip while another dock is maximized", async () => {
    await renderAsync(inPanel(notes(3)).openView(search, registry).toggleMaximized(DockSide.Right));
    const strip = [listed().length, DomFixture.one(root, ".nol-dock-strip nol-tab-list").checkVisibility(), layout.layout().maximizedSide];
    layout.toggleMaximized(DockSide.Right);
    await settleAsync();

    expect(strip).toEqual([3, true, DockSide.Right]);
    expect(listed()).toHaveLength(3);
  });

  for (const isFolded of [false, true])
    it(`lists the views split beside the pages too, which switch and close there, in the ${isFolded ? "folded" : "open"} panel`, async () => {
      const initial = inPanel(beside([files, search]));
      await renderAsync(isFolded ? initial.toggleDock(DockSide.Left) : initial);
      const all = listed();
      DomFixture.tabOf(root, files).click();
      await settleAsync();
      const shown = layout.layout().groupOf(files)?.active;
      layout.close(files);
      await settleAsync();
      const rest = listed();
      layout.close(search);
      await settleAsync();

      expect(all).toEqual([note("note 0").key, note("note 1").key, files.key, search.key]);
      expect(shown).toEqual(files);
      expect([rest, listed()]).toEqual([[note("note 0").key, note("note 1").key, search.key], [note("note 0").key, note("note 1").key]]);
    });

  for (const isFolded of [false, true])
    it(`keeps the selected tab of the side with the focus in sight when the other side's stands far below, in the ${isFolded ? "folded" : "open"} panel`, async () => {
      const opened = notes(40);
      const right = Array.from({ length: 20 }, (_, index) => note(`note ${index + 20}`));
      const split = opened.splitGroup(note("note 20"), opened.documents.id, PanelEdge.Right);
      const groupId = split.groupOf(note("note 20"))?.id ?? -1;
      const both = right.reduce((current, t, index) => current.moveTab(t, groupId, index), split);
      const initial = inPanel(both);
      await renderAsync(isFolded ? initial.toggleDock(DockSide.Left) : initial, "win32", "Panel", ThemeMode.Light, 400);
      const list = DomFixture.one(root, "nol-tab-list");
      const isInSight = (name: string): boolean => {
        const [tab, frame] = [DomFixture.tabOf(root, note(name)).getBoundingClientRect(), list.getBoundingClientRect()];
        return tab.top >= frame.top - 0.5 && tab.bottom <= frame.bottom + 0.5;
      };
      const start = isInSight("note 39");
      DomFixture.tabOf(root, note("note 1")).focus();
      const strip = DomFixture.all(root, "nol-tab-list [role=tablist]")[0];
      strip?.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }));
      await settleAsync();
      const home = [isInSight("note 0"), isInSight("note 39")];
      strip?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));
      await settleAsync();
      const end = [isInSight("note 19"), isInSight("note 0")];
      DomFixture.tabOf(root, note("note 39")).focus();
      await settleAsync();

      expect([start, home, end, isInSight("note 39")]).toEqual([true, [true, false], [true, false], true]);
    });

  it("keeps the panel at a side: it offers no place among the pages, and one kept there opens at the left", async () => {
    await renderAsync(inPanel(notes(2)));
    const { documents } = layout.layout();
    layout.moveTab(ShellViews.tabsTab, documents.id, 0, true);
    await settleAsync();
    const moved = layout.layout().sideOf(layout.layout().groupOf(ShellViews.tabsTab)?.id ?? -1);

    expect([moved, listed().length]).toEqual([DockSide.Left, 2]);
    expect([layout.layout().takes(ShellViews.tabsTab, documents), layout.layout().canSplit(ShellViews.tabsTab, documents.id), layout.layout().takes(files, documents)]).toEqual([false, false, true]);
  });

  it("opens the panel at the left when a saved layout has it among the pages", async () => {
    const saved = notes(2);
    const pages = new DocumentGroup([...saved.documents.tabs, ShellViews.tabsTab], ShellViews.tabsTab);
    await renderAsync(new Layout(saved.docks, pages, saved.bottomSpan));

    expect([layout.layout().sideOf(layout.layout().groupOf(ShellViews.tabsTab)?.id ?? -1), layout.layout().documents.tabs, listed().length]).toEqual([DockSide.Left, [note("note 0"), note("note 1")], 2]);
  });

  for (const [width, isAtRow] of [[34, true], [14, false]] as const)
    it(`keeps the panel's header clear of the app's name and icon and of what stands after them, in a panel ${width} rem wide`, async () => {
      const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
      TestBed.overrideProvider(BuildTokens.titleBar, { useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle: "browser", panelActions: false, leftDock: false, navigation: false, name: "Notes", icon } });
      await renderAsync(inPanel(notes(2), DockSide.Left, width));
      const header = DomFixture.one(root, "nol-tab-group[data-side=Left] .nol-tab-group-bar nol-tab").getBoundingClientRect();
      const row = DomFixture.one(root, "nol-window-row").getBoundingClientRect();
      const parts = [...rowParts(), DomFixture.one(root, ".nol-window-row-identity").getBoundingClientRect()].filter(t => t.left < header.right);

      expect(parts.length).toBeGreaterThan(0);
      expect(header.top < row.bottom).toBe(isAtRow);
      for (const part of parts)
        expect(part.right <= header.left + 0.5 || part.bottom <= header.top + 0.5).toBe(true);
    });

  for (const choice of ["Panel", "Top"])
    it(`tells the system the row's new height when the text size changes with the tabs ${choice === "Top" ? "on top" : "in a panel"}`, async () => {
      await renderAsync(choice === "Top" ? notes(2) : inPanel(notes(2)), "darwin", choice);
      const before = box("nol-window-row").height;
      const told = bridge.changes.length;
      TestBed.inject(AppearanceService).setTypography(new Typography(16));
      await settleAsync();
      const after = box("nol-window-row").height;

      expect(after).toBeGreaterThan(before);
      expect(bridge.changes.length).toBeGreaterThan(told);
      expect(bridge.changes.at(-1)?.["titleBarHeight"]).toBeCloseTo(after, 0);
    });

  it("lays the commands of a folded bottom panel out beside its tabs, wholly inside the strip", async () => {
    await renderAsync(inPanel(notes(3), DockSide.Bottom, 16).toggleDock(DockSide.Bottom));
    const strip = DomFixture.one(root, "nol-tab-list").getBoundingClientRect();
    const actions = DomFixture.all(root, "nol-tab-list .nol-tab-group-list-action");
    const run = vi.spyOn(TestBed.inject(CommandService), "runAsync").mockResolvedValue(null);

    expect(actions).toHaveLength(2);
    for (const action of actions) {
      const place = action.getBoundingClientRect();
      expect([place.top >= strip.top - 0.5, place.bottom <= strip.bottom + 0.5, place.right <= strip.right + 0.5]).toEqual([true, true, true]);
      expect(action.contains(document.elementFromPoint(place.left + place.width / 2, place.top + place.height / 2))).toBe(true);
    }
    expect(actions[1]?.getBoundingClientRect().left).toBeGreaterThanOrEqual(actions[0]?.getBoundingClientRect().right ?? Number.NaN);
    actions[0]?.click();
    expect(run.mock.calls.map(t => t[0])).toEqual(["notes.new"]);
  });

  for (const isFolded of [false, true])
    it(`starts the ${isFolded ? "folded strip" : "panel's header"} at the window's edge in macOS full screen, and beside or below the traffic lights again after it`, async () => {
      TestBed.overrideProvider(BuildTokens.hideMacLayoutButton, { useValue: true });
      const initial = inPanel(notes(3));
      await renderAsync(isFolded ? initial.toggleDock(DockSide.Left) : initial, "darwin");
      const placeOf = (): readonly [number, number] => {
        const part = isFolded ? box(".nol-dock-strip") : box("nol-tab-group[data-side=Left] .nol-tab-group-bar nol-tab");
        return [part.left, part.top];
      };
      const before = placeOf();
      bridge.changeFullScreen(true);
      await settleAsync();
      const full = placeOf();
      bridge.changeFullScreen(false);
      await settleAsync();

      expect(placeOf()).toEqual(before);
      if (isFolded)
        expect(full[1]).toBeLessThan(before[1]);
      else
        expect(full[0]).toBeLessThan(before[0]);
      expect(full[isFolded ? 1 : 0]).toBeLessThanOrEqual(pixels(0.75));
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
      for (const name of ["", " "])
        it(`says how many tabs a group named "${name}" holds once, folded and open, on it, on its tabs and to a screen reader, with the tabs ${choice === "Top" ? "on top" : "in the panel"}`, async () => {
          const groups = await renderGroupAsync(choice);
          groups.sets().sets.forEach(t => groups.rename(t, name));
          await settleAsync();
          const texts = (): readonly unknown[] => [DomFixture.one(head(), ".nol-tab-set-name").textContent, head().querySelector(".nol-tab-set-count"), button().getAttribute("aria-label")];
          const open = texts();
          const inside = DomFixture.all(root, `${strip} nol-tab`).map(t => t.getAttribute("aria-description"));
          button().click();
          await settleAsync();

          expect([open, texts()]).toEqual(Array.from({ length: 2 }, () => ["2 tabs", null, "Group of 2 tabs"]));
          expect(inside).toEqual([null, "In a group of 2 tabs", "In a group of 2 tabs", null]);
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
      await vi.waitFor(() => expect(document.activeElement).toBe(openCard().querySelector("input")));
      const field = DomFixture.oneOf(openCard(), "input", HTMLInputElement);
      field.value = "Trip";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await settleAsync();
      const named = DomFixture.one(head(), ".nol-tab-set-name").textContent;
      const enter = await press(field, "Enter");

      expect([named, enter.defaultPrevented]).toEqual(["Trip", true]);
      await vi.waitFor(() => expect(card()).toBeNull());
    });

    it("keeps a new group's card open when its name makes the row scroll by itself and while the name is typed, shows the current tab whole once it closes, and closes it when the person scrolls the row", async () => {
      const count = 40;
      await renderAsync(notes(count), "win32", "Top");
      const row = DomFixture.one(root, `${strip} .nol-tab-group-scroller`);
      root.style.width = `${root.offsetWidth + row.scrollWidth - row.clientWidth + 2}px`;
      await settleAsync();
      const before = row.scrollLeft;
      const overhang = (): number => DomFixture.one(row, "nol-tab.nol-tab-selected").getBoundingClientRect().right - row.getBoundingClientRect().right;
      await TestBed.inject(TabSetService).commands[0]?.runAsync({ tab: note(`note ${count - 1}`).key });
      await vi.waitFor(() => expect(document.activeElement).toBe(openCard().querySelector("input")));
      await settleAsync();
      const scrolled = row.scrollLeft;
      const typed: unknown[] = [];
      for (const name of ["i", "Weekend trip", "i", "Weekend trip"]) {
        const field = DomFixture.oneOf(openCard(), "input", HTMLInputElement);
        field.value = name;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        await settleAsync();
        typed.push([!Object.isNull(card()), row.scrollLeft, DomFixture.one(head(), ".nol-tab-set-name").textContent]);
      }
      const cut = overhang();
      await press(DomFixture.oneOf(openCard(), "input", HTMLInputElement), "Enter");
      await vi.waitFor(() => expect(card()).toBeNull());
      await settleAsync();
      const [shown, followed] = [overhang(), row.scrollLeft];
      await press(button(), "F2");
      const isOpenAgain = !Object.isNull(card());
      row.scrollLeft = 0;

      expect(before).toBe(0);
      expect(scrolled).toBeGreaterThan(0);
      expect(typed).toEqual(["i", "Weekend trip", "i", "Weekend trip"].map(t => [true, scrolled, t]));
      expect(cut).toBeGreaterThan(1);
      expect(shown).toBeLessThan(1);
      expect(followed).toBeGreaterThan(scrolled);
      expect(isOpenAgain).toBe(true);
      await vi.waitFor(() => expect(card()).toBeNull());
      await settleAsync();
      expect(row.scrollLeft).toBe(0);
    });

    for (const key of ["Enter", "Escape"] as const) {
      it(`shows the current tab whole after ${key} closes the card of a group whose long name no longer fits in the row`, async () => {
        const count = 40;
        await renderAsync(notes(count), "win32", "Top");
        const row = DomFixture.one(root, `${strip} .nol-tab-group-scroller`);
        const edge = (selector: string): number => DomFixture.one(row, selector).getBoundingClientRect().right - row.getBoundingClientRect().right;
        root.style.width = `${root.offsetWidth + row.scrollWidth - row.clientWidth + 2}px`;
        await settleAsync();
        await TestBed.inject(TabSetService).commands[0]?.runAsync({ tab: note(`note ${count - 1}`).key });
        await vi.waitFor(() => expect(document.activeElement).toBe(openCard().querySelector("input")));
        await settleAsync();
        const field = DomFixture.oneOf(openCard(), "input", HTMLInputElement);
        field.value = "A long trip around the whole world in spring";
        field.dispatchEvent(new Event("input", { bubbles: true }));
        await settleAsync();
        const nameEdge = edge("nol-tab-set-head");
        await press(field, key);
        await vi.waitFor(() => expect(card()).toBeNull());
        await settleAsync();

        expect(nameEdge).toBeGreaterThan(1);
        expect(edge("nol-tab.nol-tab-selected")).toBeLessThan(1);
        expect(document.activeElement).toBe(button());
      });

      it(`keeps the current tab whole after ${key} closes the card of a group whose name shows only its last edge at the row's start, and leaves a row the person scrolled away from the name`, async () => {
        const count = 40;
        await renderAsync(notes(count), "win32", "Top");
        const row = DomFixture.one(root, `${strip} .nol-tab-group-scroller`);
        const overhang = (): number => DomFixture.one(row, "nol-tab.nol-tab-selected").getBoundingClientRect().right - row.getBoundingClientRect().right;
        const cut = (): number => row.getBoundingClientRect().left - head().getBoundingClientRect().left;
        const groups = TestBed.inject(TabSetService);
        groups.create([note(`note ${count - 4}`)], "Trip");
        await settleAsync();
        root.style.width = `${root.offsetWidth + cut() - head().offsetWidth + 16}px`;
        await settleAsync();
        const [shownBefore, wholeBefore] = [head().offsetWidth - cut(), overhang()];
        const openCardAsync = async (): Promise<HTMLInputElement> => {
          button().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
          await settleAsync();
          await vi.waitFor(() => expect(document.activeElement).toBe(openCard().querySelector("input")));
          return DomFixture.oneOf(openCard(), "input", HTMLInputElement);
        };
        const overhangs: number[] = [];
        for (const name of ["Trip", "Trips"]) {
          const field = await openCardAsync();
          field.value = name;
          field.dispatchEvent(new Event("input", { bubbles: true }));
          await settleAsync();
          await press(field, key);
          await vi.waitFor(() => expect(card()).toBeNull());
          await settleAsync();
          overhangs.push(overhang());
        }
        await openCardAsync();
        row.scrollLeft = 0;
        await vi.waitFor(() => expect(card()).toBeNull());
        await settleAsync();

        expect(shownBefore).toBeGreaterThan(1);
        expect(shownBefore).toBeLessThan(24);
        expect(wholeBefore).toBeLessThan(1);
        expect(overhangs.map(t => Math.abs(t) < 1)).toEqual([true, true]);
        expect(row.scrollLeft).toBe(0);
      });
    }

    it("keeps the current tab whole in a full row when a group is made, named, folded and taken apart", async () => {
      const count = 40;
      await renderAsync(notes(count), "win32", "Top");
      const row = DomFixture.one(root, `${strip} .nol-tab-group-scroller`);
      const overhang = (): number => DomFixture.one(row, "nol-tab.nol-tab-selected").getBoundingClientRect().right - row.getBoundingClientRect().right;
      const groups = TestBed.inject(TabSetService);
      const only = (): TabSet => DomFixture.present(groups.sets().sets[0]);
      const overhangs = [overhang()];
      for (const change of [() => groups.create([note("note 30"), note("note 31")]), () => groups.rename(only(), "Weekend trip"), () => groups.toggle(only()), () => groups.toggle(only()), () => groups.ungroup(only())]) {
        change();
        await settleAsync();
        overhangs.push(overhang());
      }

      expect(row.scrollLeft).toBeGreaterThan(0);
      expect(overhangs.map(t => Math.abs(t) < 1)).toEqual([true, true, true, true, true, true]);
    });

    it("opens no card for a new group that is gone, or whose name another group's took over, before its row stands still", async () => {
      await renderAsync(notes(3), "win32", "Top");
      const groups = TestBed.inject(TabSetService);
      const asked = groups.create([note("note 0")]);
      groups.ask(asked);
      fixture.detectChanges();
      groups.ask(null);
      await settleAsync();
      const withdrawn = card();
      const gone = groups.create([note("note 1")]);
      groups.ask(gone);
      fixture.detectChanges();
      groups.ungroup(DomFixture.present(groups.sets().sets.find(t => t.id === gone) ?? null));
      await settleAsync();

      expect([withdrawn, card()]).toEqual([null, null]);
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

    it("offers to keep only what a module keeps of a group, and plain Close where it keeps nothing", async () => {
      const page = new DocumentTab("browser.page", "1");
      await renderAsync(notes(3).openDocument(page).activate(note("note 0")), "win32", "Top");
      const groups = TestBed.inject(TabSetService);
      groups.create([note("note 1"), note("note 2"), page], "Trip");
      await settleAsync();
      const rowsAsync = async (): Promise<string[]> => {
        await settleAsync();
        return DomFixture.all(openCard(), "[data-action=close], [data-action=delete]").map(t => String(t.lastChild?.textContent).trim());
      };
      await press(button(), "F2");
      groups.onClosing("notes.sheet", () => undefined);
      const unrelated = await rowsAsync();
      groups.onClosing("browser.page", () => undefined);
      const mixed = await rowsAsync();
      groups.onClosing("notes.note", () => undefined);

      expect([unrelated, mixed, await rowsAsync()]).toEqual([
        ["Close these 3 tabs"], ["Close the group and keep 1 of its 3 tabs", "Delete the group"], ["Close the group and keep it", "Delete the group"]]);
    });

    it.each([["the pointer", 1], ["the keyboard", 0]] as const)("shows a module's row as disabled while its command is, and keeps the card open when it is chosen with %s", async (_, detail) => {
      await renderGroupAsync("Top");
      const isEnabled = signal(false);
      const ran: string[] = [];
      TestBed.inject(CommandService).setCommands([new CommandContribution("notes.new", "New note", "add", null, () => {
        ran.push("new");
        return Promise.resolve(null);
      }, () => isEnabled())]);
      await press(button(), "F2");
      const row = (): HTMLElement => DomFixture.one(openCard(), "[data-command]");
      const look = (): readonly (string | null)[] => [row().getAttribute("aria-disabled"), getComputedStyle(row()).opacity];
      const chooseAsync = async (): Promise<void> => {
        row().focus();
        row().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
        await settleAsync();
      };
      const disabled = look();
      await chooseAsync();
      const kept = [document.activeElement === row(), ran.length];
      isEnabled.set(true);
      await settleAsync();
      const enabled = look();
      await chooseAsync();

      expect([disabled, kept, enabled]).toEqual([["true", "0.5"], [true, 0], [null, "1"]]);
      await vi.waitFor(() => expect(card()).toBeNull());
      expect(ran).toEqual(["new"]);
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

    it.each([["Trip", "Trip", "In the group Trip"], ["", "2 tabs", "In a group of 2 tabs"]])("lists the tabs under their groups in Show all tabs, with a group named \"%s\"", async (name, title, membership) => {
      const groups = await renderGroupAsync("Top", 40);
      groups.sets().sets.forEach(t => groups.rename(t, name));
      await settleAsync();
      DomFixture.one(root, ".nol-tab-group-overflow").click();
      await settleAsync();
      const menu = DomFixture.present(document.querySelector<HTMLElement>(".nol-tab-group-overflow-menu"));
      const titles = DomFixture.all(menu, ".nol-tab-group-overflow-set");
      const inside = DomFixture.all(menu, ".nol-tab-group-overflow-in-set");

      expect(titles.map(t => t.textContent.trim())).toEqual([title]);
      expect(inside.map(t => [t.dataset["tab"], t.getAttribute("aria-description")])).toEqual(["note 1", "note 2"].map(t => [note(t).key, membership]));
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
