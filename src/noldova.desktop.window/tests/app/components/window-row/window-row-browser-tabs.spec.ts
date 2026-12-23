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

import { AppearanceService, DefaultTheme, ModePreference, ThemeMode, Typography } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { TabGroupComponent } from "../../../../src/app/components/tab-group/tab-group.component";
import { WindowRowComponent } from "../../../../src/app/components/window-row/window-row.component";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import type { GroupFrame } from "../../../../src/app/models/layout/group-frame";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { SearchService } from "../../../../src/app/services/search.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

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
  const registry = new ViewRegistry(LayoutFixture.createRegistry().views, ["notes.note", "desktop.settings"], new Map([["notes.note", "notes.tabRow"]]));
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

  function notes(count: number): Layout {
    return Array.from({ length: count }, (_, index) => new DocumentTab("notes.note", `note ${index}`)).reduce((current, t) => current.openDocument(t), Layout.createDefault(registry));
  }

  async function renderAsync(platform: string, initial: Layout): Promise<void> {
    PreloadBridgeFixture.install(platform);
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light);
    const appearance = TestBed.inject(AppearanceService);
    appearance.setTheme(DefaultTheme.theme);
    appearance.setModePreference(ModePreference.Light);
    appearance.setTypography(new Typography());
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

  it("keeps the Panel actions in the row's tab group when the app leaves them in", async () => {
    useTitleBar("browser", true);
    await renderAsync("win32", notes(3));

    expect(tabs().querySelectorAll(".nol-tab-group-menu").length).toBe(1);
  });
});
