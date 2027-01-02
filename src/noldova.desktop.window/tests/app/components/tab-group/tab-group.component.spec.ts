/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, type Signal, computed, inject } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type {} from "@vitest/browser-playwright";
import { userEvent } from "vitest/browser";

import { SettingEntry, SettingsSnapshot } from "@noldova/desktop.protocol";
import { TooltipDirective } from "@noldova/ui.components.angular";

import { FieldMenuComponent } from "../../../../src/app/components/field-menu/field-menu.component";
import { TabGroupComponent } from "../../../../src/app/components/tab-group/tab-group.component";
import { AccentEdgeReach } from "../../../../src/app/enums/accent-edge-reach";
import { AccentEdgeSide } from "../../../../src/app/enums/accent-edge-side";
import { DockSide } from "../../../../src/app/enums/dock-side";
import { DocumentMarkerPlacement } from "../../../../src/app/enums/document-marker-placement";
import { DocumentTone } from "../../../../src/app/enums/document-tone";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { DocumentLook } from "../../../../src/app/models/document-look";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import type { GroupFrame } from "../../../../src/app/models/layout/group-frame";
import { Layout } from "../../../../src/app/models/layout/layout";
import type { Tab } from "../../../../src/app/models/layout/tab";
import { SplitDropTarget } from "../../../../src/app/models/layout/split-drop-target";
import { TabDropTarget } from "../../../../src/app/models/layout/tab-drop-target";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewType } from "../../../../src/app/models/layout/view-type";
import { AccentEdgeService } from "../../../../src/app/services/accent-edge.service";
import { CloseCheckService } from "../../../../src/app/services/close-check.service";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { SettingsService } from "../../../../src/app/services/settings.service";
import { TabLabelService } from "../../../../src/app/services/tab-label.service";
import { TabRenameService } from "../../../../src/app/services/tab-rename.service";
import { TabDragService } from "../../../../src/app/services/tab-drag.service";
import { TabFocusService } from "../../../../src/app/services/tab-focus.service";
import { TabStripService } from "../../../../src/app/services/tab-strip.service";
import { WindowTranslucencyService } from "../../../../src/app/services/window-translucency.service";
import { AppearanceFixture, PointerFixture } from "@noldova/ui.components.angular/testing";
import { AllTabsFixture } from "../../../fixtures/all-tabs.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { MediaFeature } from "../../../fixtures/media-feature";
import { MediaFixture } from "../../../fixtures/media.fixture";
import { SettingsFixture } from "../../../fixtures/settings.fixture";
import { TooltipFixture } from "../../../fixtures/tooltip.fixture";
import { CloseQuestionsFixture } from "../../../fixtures/close-questions.fixture";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PageFocusFixture } from "../../../fixtures/page-focus.fixture";
import { PaintedColor } from "../../../fixtures/painted-color";
import { PaintedPixelsFixture } from "../../../fixtures/painted-pixels.fixture";

@Component({
  imports: [TabGroupComponent],
  template: `
    <div class="workspace">
      @for (frame of frames(); track frame.group.id) {
        <nol-tab-group [frame]="frame" />
      }
    </div>
  `,
  styles: [".workspace { position: relative; width: 1920px; height: 960px; }"]
})
class TabGroupHostComponent {
  private readonly layout: LayoutService = inject(LayoutService);

  public readonly frames: Signal<readonly GroupFrame[]> = computed(() => this.layout.geometry().frames);
}

class SideCase {
  public readonly name: string;
  public readonly sides: readonly AccentEdgeSide[];
  public readonly drawn: readonly boolean[];

  public constructor(name: string, sides: readonly AccentEdgeSide[], drawn: readonly boolean[]) {
    this.name = name;
    this.sides = sides;
    this.drawn = drawn;
  }
}

describe("TabGroupComponent", () => {
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  const registry = LayoutFixture.createRegistry();
  const revealTolerance = 4 / 64;
  const forcedColorsFeature = "forced-colors";
  const playwrightMedia: readonly MediaFeature[] = [new MediaFeature("prefers-color-scheme", "light"), new MediaFeature("prefers-reduced-motion", "no-preference"),
    new MediaFeature("prefers-contrast", "no-preference"), new MediaFeature(forcedColorsFeature, "none")];
  const prepared = Layout.createDefault(registry).openView(LayoutFixture.search, registry).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo);
  let fixture: ComponentFixture<TabGroupHostComponent>;
  let layout: LayoutService;
  let host: HTMLElement;

  async function renderAsync(initial: Layout = prepared, width: number = 120, chosen: ViewRegistry = registry): Promise<void> {
    layout = await LayoutServiceFixture.prepareAsync(chosen, initial, width);
    fixture = TestBed.createComponent(TabGroupHostComponent);
    host = DomFixture.host(fixture);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function group(id: number): HTMLElement {
    const found = host.querySelector<HTMLElement>(`nol-tab-group[data-group="${id}"]`);
    if (Object.isNull(found))
      throw new Error(`No group ${id} is shown.`);
    return found;
  }

  function tabs(id: number): HTMLElement[] {
    return [...group(id).querySelectorAll<HTMLElement>("nol-tab")];
  }

  function tab(id: number, index: number): HTMLElement {
    const found = tabs(id)[index];
    if (Object.isUndefined(found))
      throw new Error(`Group ${id} has no tab ${index}.`);
    return found;
  }

  function update(): void {
    fixture.detectChanges();
  }

  function emulateForcedColorsAsync(forcedColors: string): Promise<void> {
    return emulateMediaAsync(forcedColorsFeature, forcedColors);
  }

  function emulateMediaAsync(feature: string, setting: string): Promise<void> {
    return MediaFixture.emulateAsync(playwrightMedia.map(t => t.name === feature ? new MediaFeature(t.name, setting) : t));
  }

  function isWhole(target: HTMLElement): boolean {
    const scroller = DomFixture.closest(target, ".nol-tab-group-scroller");
    const actions = find(scroller, ":scope > .nol-tab-group-actions").getBoundingClientRect();
    const [box, row] = [target.getBoundingClientRect(), scroller.getBoundingClientRect()];
    const padding = Number.parseFloat(getComputedStyle(scroller).paddingInlineStart);
    const [start, end] = getComputedStyle(scroller).direction === "rtl" ? [actions.right, row.right - padding] : [row.left + padding, actions.left];
    return box.left >= start - 0.5 && box.right <= end + 0.5;
  }

  function surroundingsOf(row: HTMLElement): string {
    const places: string[] = [];
    for (let around = row.parentElement; !Object.isNull(around); around = around.parentElement) {
      const box = around.getBoundingClientRect();
      places.push([around.tagName, around.scrollLeft, around.scrollTop, box.x, box.y, box.width, box.height].join(" "));
    }
    return places.join("\n");
  }

  function find(root: Element, selector: string): HTMLElement {
    const found = root.querySelector<HTMLElement>(selector);
    if (Object.isNull(found))
      throw new Error(`Nothing in ${root.tagName.toLowerCase()} matches ${selector}.`);
    return found;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector(".cdk-overlay-container")?.replaceChildren();
    document.documentElement.removeAttribute("dir");
    AppearanceFixture.reset();
  });

  it("shows each group as a card at its frame with its tabs, the selected one and the right surface", async () => {
    await renderAsync();
    const left = layout.geometry().frameOf(1);

    expect(group(1).style.left).toBe(`${left?.bounds.x}rem`);
    expect(group(1).style.width).toBe(`${left?.bounds.width}rem`);
    expect(group(1).dataset["side"]).toBe(DockSide.Left);
    expect(group(1).querySelector("nol-panel-card")?.classList.contains("nol-panel-card-shell")).toBe(true);
    expect(group(0).querySelector("nol-panel-card")?.classList.contains("nol-panel-card-shell")).toBe(false);
    expect(group(0).querySelector<HTMLElement>("nol-panel-card")?.dataset["dropGroup"]).toBe("0");
    expect(tabs(1).map(t => t.textContent?.trim())).toEqual(["files.treeclose", "files.searchclose"].map(t => `web_asset${t}`));
    expect(tabs(1).map(t => t.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(tabs(1).map(t => t.getAttribute("aria-label"))).toEqual(["files.tree", "files.search"]);
    expect(group(1).querySelector(".nol-tab-group-actions")?.classList.contains("nol-tab-group-actions-shell")).toBe(true);
    expect(group(0).querySelector(".nol-tab-group-actions")?.classList.contains("nol-tab-group-actions-shell")).toBe(false);
    expect(tabs(0).map(t => t.dataset["tabKey"])).toEqual([LayoutFixture.plan.key, LayoutFixture.todo.key]);
    const panel = group(1).querySelector<HTMLElement>("[role=tabpanel]");
    expect(tabs(1).map(t => t.id)).toEqual(["nol-tab-1-0", "nol-tab-1-1"]);
    expect([panel?.id, panel?.getAttribute("aria-labelledby")]).toEqual(["nol-tab-panel-1", "nol-tab-1-1"]);
    layout.closeTabs(layout.layout().documents.tabs);
    update();
    expect(group(0).querySelector("[role=tabpanel]")?.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("clears a group's card behind its content and paints its tab row in the view surface only while its shown tab belongs to a module that asks for a translucent window", async () => {
    await renderAsync();
    const translucency = TestBed.inject(WindowTranslucencyService);
    const shell = colorOf(group(1), "var(--nol-window)");
    const panel = colorOf(group(0), "var(--nol-panel)");
    const surfaces = [colorOf(group(1), "var(--nol-view-surface)"), colorOf(group(0), "var(--nol-view-surface)")];

    const release = translucency.request("files");
    update();
    const asked = [getComputedStyle(find(group(1), "nol-panel-card")).backgroundColor, getComputedStyle(find(group(1), ".nol-tab-group-bar")).backgroundColor,
      getComputedStyle(find(group(0), "nol-panel-card")).backgroundColor, group(0).classList.contains("nol-tab-group-see-through")];
    release();
    update();

    expect(surfaces).toEqual([shell, panel]);
    expect(asked).toEqual(["rgba(0, 0, 0, 0)", shell, panel, false]);
    expect(getComputedStyle(find(group(1), "nol-panel-card")).backgroundColor).toBe(shell);
  });

  function tabOf(key: string): HTMLElement {
    return find(host, `nol-tab[data-tab-key="${key}"]`);
  }

  function rem(): number {
    return Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  }

  function colorOf(within: HTMLElement, value: string): string {
    const probe = within.appendChild(document.createElement("span"));
    try {
      probe.style.color = value;
      return getComputedStyle(probe).color;
    }
    finally {
      probe.remove();
    }
  }

  function lengthOf(within: HTMLElement, value: string): number {
    const probe = within.appendChild(document.createElement("span"));
    try {
      probe.style.display = "block";
      probe.style.width = value;
      return probe.getBoundingClientRect().width;
    }
    finally {
      probe.remove();
    }
  }

  it("runs the command of a tab's button for that tab without selecting it, and moves no title when the button goes", async () => {
    await renderAsync();
    const ran: unknown[] = [];
    TestBed.inject(CommandService).setCommands([new CommandContribution("player.mute", "Mute", null, null, t => {
      ran.push(t);
      return Promise.resolve(null);
    })]);
    const labels = TestBed.inject(TabLabelService);
    const button = { glyph: "volume_up", label: "Mute tab", description: "playing sound", command: "player.mute" };
    labels.setLook(LayoutFixture.plan, DocumentLook.none.updated({ button, buttonRoom: true }));
    update();
    const active = layout.layout().documents.active;
    const plan = tabOf(LayoutFixture.plan.key);
    const before = find(plan, ".nol-tab-label").getBoundingClientRect().left;
    const shown = find(plan, ".nol-tab-button");

    shown.click();
    update();
    const name = plan.getAttribute("aria-label") ?? String.empty;
    labels.changeLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan), { button: null });
    update();

    expect([ran, layout.layout().documents.active?.key]).toEqual([[{ tab: LayoutFixture.plan.key }], active?.key]);
    expect([shown.getAttribute("aria-label"), name.includes("playing sound"), plan.querySelector(".nol-tab-button")]).toEqual(["Mute tab", true, null]);
    expect(find(plan, ".nol-tab-label").getBoundingClientRect().left).toBe(before);
  });

  it("keeps a tab with a short title as wide without its button while its module keeps room for one, and only then", async () => {
    await renderAsync();
    const labels = TestBed.inject(TabLabelService);
    labels.setTitle(LayoutFixture.plan, "I");
    labels.setLook(LayoutFixture.plan, DocumentLook.none.updated({ button: { glyph: "volume_up", label: "Mute tab", description: "playing sound", command: "player.mute" }, buttonRoom: true }));
    update();
    const places = (): readonly number[] => [tabOf(LayoutFixture.plan.key).getBoundingClientRect().width, tabOf(LayoutFixture.todo.key).getBoundingClientRect().left];
    const shown = places();
    labels.changeLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan), { button: null });
    update();
    const kept = places();
    labels.changeLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan), { buttonRoom: false });
    update();
    const given = places();

    expect(kept).toEqual(shown);
    expect(shown.map((t, index) => t - (given[index] ?? Number.NaN)).every(t => t > 4)).toBe(true);
  });

  function showLooks(): void {
    const labels = TestBed.inject(TabLabelService);
    const older = { image: "data:image/png;base64,iVBORw0KGgo=", imageGlyph: "public", marker: { glyph: "subdirectory_arrow_right", label: "Opened from Todo" }, underline: "A teammate is using this page" };
    labels.setLook(LayoutFixture.plan, DocumentLook.none.updated(older));
    labels.setLook(LayoutFixture.todo, DocumentLook.none.updated({ status: { glyph: "error", description: "Can't reach this page", tone: DocumentTone.Failed } }));
    update();
  }

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      it(`draws a document tab's marker, image and status at the icon size and part gap and names each part, with no underline even from an older module, with the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        try {
          await renderAsync();
          showLooks();
          const plan = tabOf(LayoutFixture.plan.key);
          const todo = tabOf(LayoutFixture.todo.key);
          const marker = find(plan, ".nol-tab-marker").getBoundingClientRect();
          const image = find(plan, ".nol-tab-image").getBoundingClientRect();
          const planLabel = find(plan, ".nol-tab-label").getBoundingClientRect();
          const status = find(todo, ".nol-tab-status");
          const statusBounds = status.getBoundingClientRect();
          const todoLabel = find(todo, ".nol-tab-label").getBoundingClientRect();
          const name = plan.getAttribute("aria-label") ?? String.empty;

          expect([marker.width, marker.height, image.width, image.height, statusBounds.width, statusBounds.height].map(t => t / rem())).toEqual([0.875, 0.875, 0.875, 0.875, 0.875, 0.875]);
          expect([image.left - marker.right, planLabel.left - image.right, todoLabel.left - statusBounds.right].map(t => t / rem())).toEqual([0.375, 0.375, 0.375]);
          expect([image.top + image.height / 2 - (planLabel.top + planLabel.height / 2), statusBounds.top + statusBounds.height / 2 - (todoLabel.top + todoLabel.height / 2)]
            .every(t => Math.abs(t) <= 0.5)).toBe(true);
          expect([getComputedStyle(find(plan, ".nol-tab-pill")).boxShadow, getComputedStyle(find(todo, ".nol-tab-pill")).boxShadow]).toEqual(["none", "none"]);
          expect([(status.textContent ?? String.empty).trim(), status.getAttribute("data-nol-tone"), todo.getAttribute("aria-label")?.includes("Can't reach this page")]).toEqual(["error", "Failed", true]);
          expect([name.indexOf("Opened from Todo") > 0, name.includes("A teammate is using this page")]).toEqual([true, false]);
          expect([getComputedStyle(status).color, getComputedStyle(find(plan, ".nol-tab-marker")).color])
            .toEqual([colorOf(todo, "var(--nol-status-failed)"), colorOf(plan, "var(--nol-accent)")]);
          expect(colorOf(todo, "var(--nol-status-failed)")).not.toBe(getComputedStyle(find(todo, ".nol-tab-label")).color);
          await TooltipFixture.expectTooltipAsync(find(plan, ".nol-tab-marker"), "Opened from Todo");
        }
        finally {
          AppearanceFixture.reset();
        }
      });

  it("dims a document's tab for the reason its module gives, without its Close, and names the reason after the title, until the module takes it back", async () => {
    await renderAsync();
    showLooks();
    const labels = TestBed.inject(TabLabelService);
    const plan = tabOf(LayoutFixture.plan.key);
    const read = (): readonly unknown[] => [plan.getAttribute("aria-label")?.includes(", asleep"),
      ...[".nol-tab-image", ".nol-tab-label", ".nol-tab-close"].map(t => getComputedStyle(find(plan, t)).opacity)];
    const before = read();
    labels.setLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan).updated({ dimmed: "asleep" }));
    update();
    const dimmed = read();
    labels.setLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan).updated({ dimmed: null }));
    update();

    expect([dimmed.slice(0, 3), dimmed[3] === before[3], read()]).toEqual([[true, "0.6", "0.6"], true, before]);
  });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      it(`shows a working document's spinner before its title and keeps its Close, while a working view keeps its spinner at the end, with the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        try {
          await renderAsync();
          showLooks();
          const labels = TestBed.inject(TabLabelService);
          labels.setWorking(LayoutFixture.todo.key, true);
          labels.setWorking(LayoutFixture.search.key, true);
          update();
          const todo = tabOf(LayoutFixture.todo.key);
          const search = tabOf(LayoutFixture.search.key);
          const leading = find(todo, ".nol-tab-leading-spinner");
          const spinner = leading.getBoundingClientRect();
          const label = find(todo, ".nol-tab-label").getBoundingClientRect();
          const size = lengthOf(leading, "var(--nol-spinner)");
          const gap = Number.parseFloat(getComputedStyle(leading).marginInlineEnd);

          expect([spinner.width, spinner.height, label.left - spinner.right]).toEqual([size, size, gap]);
          expect([todo.querySelector(".nol-tab-status"), todo.querySelector(".nol-tab-spinner"), todo.querySelector(".nol-tab-close") instanceof HTMLButtonElement, todo.getAttribute("aria-busy")])
            .toEqual([null, null, true, "true"]);
          expect([search.querySelector(".nol-tab-leading-spinner"), search.querySelector(".nol-tab-action .nol-tab-spinner") instanceof HTMLElement]).toEqual([null, true]);
          await emulateMediaAsync("prefers-reduced-motion", "reduce");
          const ring = find(todo, ".nol-tab-leading-spinner .nol-spinner-ring");
          const still = getComputedStyle(ring);
          const progress = colorOf(ring, "var(--nol-progress)");

          expect([still.animationName, still.borderTopColor, still.borderInlineEndColor, ring.getBoundingClientRect().width / rem()]).toEqual(["none", progress, progress, 0.75]);
          expect(ring.getBoundingClientRect().left - spinner.left).toBe((size - ring.getBoundingClientRect().width) / 2);
        }
        finally {
          await emulateMediaAsync("prefers-reduced-motion", "no-preference");
          AppearanceFixture.reset();
        }
      });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      it(`draws a document tab's marker and status in its text colour, its image's glyph in the image's place and no underline under forced colors, with the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        await emulateForcedColorsAsync("active");
        try {
          await renderAsync();
          showLooks();
          const plan = tabOf(LayoutFixture.plan.key);
          const todo = tabOf(LayoutFixture.todo.key);
          const line = getComputedStyle(find(plan, ".nol-tab-pill"), "::after");
          const glyph = find(plan, ".nol-tab-image-glyph");

          expect([getComputedStyle(find(plan, ".nol-tab-marker")).color, getComputedStyle(find(todo, ".nol-tab-status")).color])
            .toEqual([getComputedStyle(find(plan, ".nol-tab-label")).color, getComputedStyle(find(todo, ".nol-tab-label")).color]);
          expect([(glyph.textContent ?? String.empty).trim(), getComputedStyle(glyph).visibility, line.content]).toEqual(["public", "visible", "none"]);
        }
        finally {
          await emulateForcedColorsAsync("none");
          AppearanceFixture.reset();
        }
      });

  for (const theme of AppearanceFixture.themes)
    it(`keeps a group's strip a tab high, its bar as high and its body where it was once its last tab closes, with the ${theme.id} theme`, async () => {
      AppearanceFixture.apply(theme);
      try {
        await renderAsync();
        const bounds = (): readonly number[] => {
          const strip = group(0).querySelector(".nol-tab-group-strip")?.getBoundingClientRect();
          const bar = group(0).querySelector(".nol-tab-group-bar")?.getBoundingClientRect();
          const body = group(0).querySelector(".nol-tab-group-body")?.getBoundingClientRect();
          return [strip?.height ?? Number.NaN, bar?.height ?? Number.NaN, body?.top ?? Number.NaN, body?.height ?? Number.NaN];
        };
        const before = bounds();
        const tabHeight = getComputedStyle(tab(0, 0)).minHeight;

        layout.closeTabs(layout.layout().documents.tabs);
        update();

        expect([tabs(0).length, ...bounds(), getComputedStyle(DomFixture.one(group(0), ".nol-tab-group-strip")).minHeight]).toEqual([0, ...before, tabHeight]);
      }
      finally {
        AppearanceFixture.reset();
      }
    });

  it("sets the first tab 0.25rem from its card's start and ends the last action's glyph where the page's content ends, in both directions, and lines a one-view header's title up with a tab's label", async () => {
    AppearanceFixture.apply();
    await renderAsync();
    const card = (id: number): DOMRect => {
      const element = group(id).querySelector("nol-panel-card");
      const bounds = element?.getBoundingClientRect() ?? new DOMRect();
      const border = element?.clientLeft ?? 0;
      return new DOMRect(bounds.left + border, bounds.top, bounds.width - border * 2, bounds.height);
    };
    const lastAction = (id: number): Element | undefined => [...group(id).querySelectorAll(".nol-tab-group-actions button .nol-icon-button-glyph")].at(-1);
    const insets = (): readonly [number, number] => {
      const isReversed = document.documentElement.dir === "rtl";
      const first = tab(1, 0).getBoundingClientRect();
      const last = lastAction(1)?.getBoundingClientRect() ?? new DOMRect(Number.NaN, Number.NaN);
      const frame = card(1);
      return isReversed ? [frame.right - first.right, last.left - frame.left] : [first.left - frame.left, frame.right - last.right];
    };
    const [firstTab, lastActionEnd] = insets();
    document.documentElement.dir = "rtl";
    const [firstTabReversed, lastActionEndReversed] = insets();
    document.documentElement.removeAttribute("dir");
    const start = (element: Element | null | undefined): number => element?.getBoundingClientRect().left ?? Number.NaN;
    const pill = tab(1, 0).querySelector(".nol-tab-pill");
    const label = start(pill) + Number.parseFloat(pill ? getComputedStyle(pill).paddingLeft : String.empty) - card(1).left;
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.leftDockStyle", value: "Icons", isSet: true });
    update();
    const title = group(1).querySelector<HTMLElement>(".nol-tab-group-title");
    const titleText = start(title) + Number.parseFloat(title ? getComputedStyle(title).paddingLeft : String.empty) - card(1).left;
    const headerActionEnd = card(1).right - (lastAction(1)?.getBoundingClientRect().right ?? Number.NaN);

    const content = AppearanceFixture.measureLook("tab-inset") * 3 + (AppearanceFixture.measureLook("tab-pill") - AppearanceFixture.measureLook("icon")) / 2;

    for (const inset of [firstTab, firstTabReversed])
      AppearanceFixture.expectPixels(inset, AppearanceFixture.toPixels(0.25));
    for (const inset of [lastActionEnd, lastActionEndReversed, headerActionEnd])
      AppearanceFixture.expectPixels(inset, content);
    AppearanceFixture.expectPixels(titleText, label);
  });

  for (const theme of AppearanceFixture.themes)
    for (const direction of ["ltr", "rtl"])
      it(`scrolls an overflowing row sideways to bring the chosen tab, last, first or in the middle, whole between the row's start and its actions, ${direction} with the ${theme.id} theme`, async () => {
        AppearanceFixture.apply(theme);
        document.documentElement.dir = direction;
        const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
        await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
        update();
        await fixture.whenStable();
        update();
        const scroller = find(group(0), ".nol-tab-group-scroller");
        const range = scroller.scrollWidth - scroller.clientWidth;
        const surroundings = surroundingsOf(scroller);
        const chooseAsync = async (index: number): Promise<number> => {
          const chosen = many[index];
          if (Object.isUndefined(chosen))
            throw new Error(`There is no note ${index}.`);
          layout.activate(chosen);
          update();
          await fixture.whenStable();
          update();
          expect(surroundingsOf(scroller)).toBe(surroundings);
          return Math.abs(scroller.scrollLeft);
        };

        expect([range > 0, scroller.offsetHeight - scroller.clientHeight, tab(0, 11).getAttribute("aria-selected")]).toEqual([true, 0, "true"]);
        await vi.waitFor(() => expect(Math.abs(scroller.scrollLeft)).toBeCloseTo(range, 0));
        expect(isWhole(tab(0, 11))).toBe(true);
        expect(await chooseAsync(0)).toBe(0);
        expect(isWhole(tab(0, 0))).toBe(true);
        const middle = await chooseAsync(6);
        expect([middle > 0, middle < range]).toEqual([true, true]);
        expect(isWhole(tab(0, 6))).toBe(true);
      });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it.each(["ltr", "rtl"])(`shows no tab beneath the actions of an overflowing row while the window is faded, where they look like the rest of the row, and leaves a solid window as it is, in the ${theme.id} theme in ${mode} mode: %s`, async direction => {
        const root = document.documentElement;
        const fadeAsync = async (opacity: number): Promise<void> => {
          bridge.responses.set("desktop.settings", {
            payload: new SettingsSnapshot([SettingsFixture.windowOpacity], [new SettingEntry(SettingsFixture.windowOpacity.name, opacity, true)]).toJson()
          });
          await TestBed.inject(SettingsService).loadAsync();
          update();
          AppearanceFixture.apply(theme, mode);
          root.dir = direction;
          root.classList.toggle("nol-window-faded", opacity < 100);
          root.style.setProperty("--nol-window-opacity", `${opacity}%`);
        };
        onTestFinished(() => {
          root.classList.remove("nol-window-faded");
          root.style.removeProperty("--nol-window-opacity");
        });
        const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
        await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)).activate(new DocumentTab("notes.note", "note 5")), 60);
        tabs(0).forEach(t => t.style.setProperty("background-color", "rgb(255, 0, 255)", "important"));
        const scroller = find(group(0), ".nol-tab-group-scroller");
        const strip = find(scroller, ".nol-tab-group-strip");
        const actions = find(scroller, ".nol-tab-group-actions");
        const restAsync = async (): Promise<void> => {
          const positions: number[] = [];
          const watch = (): number => requestAnimationFrame(() => {
            positions.push(scroller.scrollLeft);
            frame = watch();
          });
          let frame = watch();
          try {
            await vi.waitFor(() => expect(positions.slice(-2), "the tab row's scroll positions in the last two frames").toEqual([scroller.scrollLeft, scroller.scrollLeft]), { timeout: 10_000 });
          }
          finally {
            cancelAnimationFrame(frame);
          }
        };
        const tabPixelsAsync = async (): Promise<readonly string[]> => {
          const shown = await PaintedPixelsFixture.captureAsync(actions);
          strip.style.opacity = "0";
          const bare = await PaintedPixelsFixture.captureAsync(actions);
          strip.style.opacity = "";
          const width = Math.floor(actions.getBoundingClientRect().width);
          return Array.from({ length: width - 2 }, (_, x) => [x + 1, shown.at(x + 1, 2), bare.at(x + 1, 2)] as const).filter(([, t, other]) => PaintedPixelsFixture.distance(t, other) > 1)
            .map(([x, t, other]) => `${x} of ${width}: ${t.red} ${t.green} ${t.blue} over ${other.red} ${other.green} ${other.blue}`);
        };
        const beneath = (): boolean => tabs(0).some(t => {
          const [box, end] = [t.getBoundingClientRect(), actions.getBoundingClientRect()];
          return box.left < end.right && box.right > end.left;
        });

        await fadeAsync(100);
        const solid = [getComputedStyle(strip).clipPath, getComputedStyle(actions).backgroundColor];
        expect(beneath()).toBe(true);

        await fadeAsync(60);
        await restAsync();
        expect(await tabPixelsAsync()).toEqual([]);
        expect([beneath(), getComputedStyle(actions).backgroundColor]).toEqual([true, "rgba(0, 0, 0, 0)"]);
        strip.style.visibility = "hidden";
        const row = await PaintedPixelsFixture.captureAsync(scroller);
        strip.style.visibility = "";
        expect(PaintedPixelsFixture.distance(row.at(1, 2), row.at(scroller.clientWidth - 2, 2))).toBeLessThanOrEqual(1);

        const isCut = (element: HTMLElement): boolean => {
          const [box, end] = [element.getBoundingClientRect(), actions.getBoundingClientRect()];
          return direction === "ltr" ? box.right > end.left + 1 : box.left < end.right - 1;
        };
        const reachAsync = async (key: string, index: number): Promise<void> => {
          await userEvent.keyboard(key);
          await vi.waitFor(() => {
            update();
            expect(document.activeElement).toBe(tab(0, index));
            expect(isCut(tab(0, index))).toBe(false);
          });
          const pill = find(tab(0, index), ".nol-tab-pill");
          pill.style.setProperty("outline-color", "rgb(0, 255, 0)", "important");
          await restAsync();
          const pixels = await PaintedPixelsFixture.captureAsync(scroller);
          const [box, edge] = [tab(0, index).getBoundingClientRect(), pill.getBoundingClientRect()];
          const [view, end] = [scroller.getBoundingClientRect(), actions.getBoundingClientRect()];
          const unpainted = Array.from({ length: Math.floor(box.width) - 2 }, (_, x) => Math.floor(box.left - view.left) + x + 1)
            .filter(x => direction === "ltr" ? x + 1 <= end.left - view.left : x >= end.right - view.left)
            .filter(x => PaintedPixelsFixture.distance(pixels.at(x, box.top - view.top + 2), new PaintedColor(255, 0, 255)) > 8);
          const outline = [0.5, 1.5].map(t => direction === "ltr" ? edge.right - view.left - t : edge.left - view.left + t)
            .map(x => pixels.at(x, edge.top + edge.height / 2 - view.top)).filter(t => t.green - Math.max(t.red, t.blue) > 60);
          expect([unpainted, outline.length > 0, isCut(tab(0, index))]).toEqual([[], true, false]);
          expect(await tabPixelsAsync()).toEqual([]);
        };
        tab(0, 5).focus();
        await reachAsync("{Home}", 0);
        const cut = tabs(0).findIndex(isCut);
        expect(cut).toBeGreaterThan(1);
        for (let index = 1; index <= cut; index++)
          await reachAsync("{ArrowRight}", index);
        await reachAsync("{End}", 11);

        await fadeAsync(100);
        expect([getComputedStyle(strip).clipPath, getComputedStyle(actions).backgroundColor]).toEqual(solid);
        expect(solid[0]).toBe("none");
      });

  it("ends a header's title too long for its width with an ellipsis", async () => {
    AppearanceFixture.apply();
    await renderAsync();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.leftDockStyle", value: "Icons", isSet: true });
    update();
    const title = DomFixture.one(group(1), ".nol-tab-group-title");
    title.style.maxWidth = "2.5rem";

    AppearanceFixture.expectTruncates(title);
  });

  it("draws a one-view header's title at the kit's emphasis weight", async () => {
    AppearanceFixture.apply();
    await renderAsync();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.leftDockStyle", value: "Icons", isSet: true });
    update();
    const title = getComputedStyle(DomFixture.one(group(1), ".nol-tab-group-title"));

    expect(title.fontWeight).toBe(title.getPropertyValue("--nol-weight-emphasis").trim());
  });

  it("shows a tab's title below it only while its label is cut short", async () => {
    await renderAsync();
    const whole = tab(1, 1);
    const target = tab(1, 0);
    target.style.maxWidth = "3rem";
    const decided = vi.spyOn(fixture.debugElement.query(t => t.nativeElement === whole).injector.get(TooltipDirective), "isTruncatedOnly");

    const { fitting, cut } = await TooltipFixture.shieldAsync(async () => {
      whole.dispatchEvent(new PointerEvent("pointerenter"));
      await vi.waitFor(() => expect(decided).toHaveBeenCalledTimes(2));
      const shown = TooltipFixture.find("files.search");
      whole.dispatchEvent(new PointerEvent("pointerleave"));
      target.dispatchEvent(new PointerEvent("pointerenter"));
      await vi.waitFor(() => expect(TooltipFixture.find("files.tree")).toBeDefined());
      return { fitting: shown, cut: TooltipFixture.find("files.tree") };
    });

    expect(fitting).toBeUndefined();
    expect(cut?.getBoundingClientRect().top).toBeGreaterThan(target.getBoundingClientRect().bottom);
  });

  it("shows the tooltip a document gives while its title fits and reads it after the tab's name, through a new title and a new tooltip, until it is removed", async () => {
    await renderAsync();
    const labels = TestBed.inject(TabLabelService);
    const plan = tabOf(LayoutFixture.plan.key);
    const titled = plan.getAttribute("aria-label");
    labels.setLook(LayoutFixture.plan, DocumentLook.none.updated({ tooltip: "Garden, Spring, Plan" }));
    update();
    await expect.element(plan).toHaveAccessibleDescription("Garden, Spring, Plan");
    await TooltipFixture.expectTooltipAsync(plan, "Garden, Spring, Plan");

    labels.setTitle(LayoutFixture.plan, "Beds");
    update();
    await TooltipFixture.expectTooltipAsync(plan, "Garden, Spring, Plan");
    const renamed = plan.getAttribute("aria-label");
    await expect.element(plan).toHaveAccessibleDescription("Garden, Spring, Plan");
    labels.setLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan).updated({ tooltip: "Garden, Summer, Beds" }));
    update();
    await TooltipFixture.expectTooltipAsync(plan, "Garden, Summer, Beds");
    labels.setLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan).updated({ tooltip: null }));
    update();

    await expect.element(plan).not.toHaveAccessibleDescription();
    expect([titled, renamed]).toEqual([LayoutFixture.plan.instance, "Beds"]);
  });

  it("closes the shown tooltip of a document when the document removes it over a title that fits", async () => {
    await renderAsync();
    const labels = TestBed.inject(TabLabelService);
    labels.setLook(LayoutFixture.plan, DocumentLook.none.updated({ tooltip: "Garden, Spring, Plan" }));
    update();

    await TooltipFixture.shieldAsync(async () => {
      tabOf(LayoutFixture.plan.key).dispatchEvent(new PointerEvent("pointerenter"));
      await vi.waitFor(() => expect(TooltipFixture.find("Garden, Spring, Plan")).toBeDefined());
      labels.setLook(LayoutFixture.plan, labels.lookOf(LayoutFixture.plan).updated({ tooltip: null }));
      update();
      await vi.waitFor(() => expect(document.querySelector(".cdk-overlay-container nol-tooltip")).toBeNull());
    });
  });

  it("shows the tooltip a document gives when the keyboard reaches its tab", async () => {
    await renderAsync();
    layout.activate(LayoutFixture.plan);
    TestBed.inject(TabLabelService).setLook(LayoutFixture.plan, DocumentLook.none.updated({ tooltip: "Garden, Spring, Plan" }));
    update();
    const plan = tabOf(LayoutFixture.plan.key);
    const before = document.createElement("button");
    plan.before(before);
    before.focus();

    await userEvent.keyboard("{Tab}");

    expect(document.activeElement).toBe(plan);
    await vi.waitFor(() => expect(TooltipFixture.find("Garden, Spring, Plan")).toBeDefined());
    before.remove();
  });

  it("shows a noted tab's dot in the list of all tabs in its glyph's place, with the note in the row's name, until the tab waits or the note is cleared", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    const noted = DomFixture.present(many[1]);
    const plain = DomFixture.present(many[2]);
    const labels = TestBed.inject(TabLabelService);
    labels.setNote(noted.key, "for you, no rush");
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    const list = new AllTabsFixture(fixture);
    await list.openByKeyAsync();
    const boxOf = (tab: Tab, selector: string): readonly number[] => {
      const row = list.row(tab).getBoundingClientRect();
      const box = find(list.row(tab), selector).getBoundingClientRect();
      return [box.left - row.left, box.top - row.top, box.width, box.height];
    };

    const dot = boxOf(noted, ".nol-tab-group-overflow-dot");
    const icon = boxOf(plain, ".nol-menu-item-icon");
    const heights = [noted, plain].map(t => list.row(t).getBoundingClientRect().height);
    const labelPlaces = [noted, plain].map(t => boxOf(t, ".nol-menu-item-label").slice(0, 2));
    const names = [noted, plain].map(t => list.row(t).getAttribute("aria-label"));
    labels.setWaiting(noted.key, true);
    update();
    const waiting = [DomFixture.maybe(list.row(noted), ".nol-tab-group-overflow-dot"), list.row(noted).getAttribute("aria-label")];
    labels.setWaiting(noted.key, false);
    labels.setNote(noted.key, null);
    update();

    expect([dot, heights[0], labelPlaces[0]]).toEqual([icon, heights[1], labelPlaces[1]]);
    expect(names).toEqual([`${noted.instance}, for you, no rush`, null]);
    expect([waiting, DomFixture.maybe(list.row(noted), ".nol-tab-group-overflow-dot"), list.row(noted).getAttribute("aria-label")]).toEqual([[null, null], null, null]);
  });

  it("shows in the list of all tabs the dot each tab shows, green, yellow or blue, pulsing or still, and says the same, and no dot where the tab shows none", async () => {
    const dotted = new ViewRegistry(registry.views, ["notes.note", "desktop.settings"], new Map(), new Set(), new Map(), new Set(), new Set(["notes.note"]));
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    const green = DomFixture.present(many[1]);
    const yellow = DomFixture.present(many[2]);
    const blue = DomFixture.present(many[3]);
    const both = DomFixture.present(many[4]);
    const spinning = new DocumentTab("desktop.settings");
    const shown = [green, yellow, blue, both, DomFixture.present(many[5]), spinning];
    const labels = TestBed.inject(TabLabelService);
    for (const working of [green, both, spinning])
      labels.setWorking(working.key, true);
    labels.setWaiting(yellow.key, true);
    for (const noted of [yellow, blue, both])
      labels.setNote(noted.key, "for you, no rush");
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(dotted)).openDocument(spinning), 60, dotted);
    update();
    await fixture.whenStable();
    update();
    const list = new AllTabsFixture(fixture);
    await list.openByKeyAsync();
    const colorOf = (token: string): string => {
      const probe = document.createElement("span");
      probe.style.color = `var(${token})`;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    const lookOf = (row: HTMLElement, selector: string): string => {
      const dot = DomFixture.maybe(row, selector);
      return Object.isNull(dot) ? "none" : `${getComputedStyle(dot).color} ${getComputedStyle(dot, "::before").animationName}`;
    };
    const sayOf = (element: HTMLElement): string | null => element.getAttribute("aria-label")?.replace(/^[^,]*(, )?/, String.empty) ?? null;

    const rows = shown.map(t => list.row(t));
    const tabs = shown.map(t => tabOf(t.key));

    expect(rows.map(t => lookOf(t, ".nol-tab-group-overflow-dot"))).toEqual([`${colorOf("--nol-status-ok")} nol-motion-pulse`, `${colorOf("--nol-warning")} none`,
      `${colorOf("--nol-accent")} none`, `${colorOf("--nol-accent")} nol-motion-pulse`, "none", "none"]);
    expect(tabs.map(t => lookOf(t, ".nol-tab-work-dot"))).toEqual(rows.map(t => lookOf(t, ".nol-tab-group-overflow-dot")));
    expect(rows.map(sayOf)).toEqual([null, "waiting for your answer", "for you, no rush", "for you, no rush", null, null]);
    expect(rows.map(t => t.getAttribute("aria-busy"))).toEqual(["true", null, null, "true", null, null]);
  });

  it("draws the dot in the list of all tabs at the size the theme gives the tab's own dot", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    const noted = DomFixture.present(many[1]);
    TestBed.inject(TabLabelService).setNote(noted.key, "for you, no rush");
    document.documentElement.style.setProperty("--nol-tab-dot", "0.625rem");
    try {
      await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
      update();
      await fixture.whenStable();
      update();
      const list = new AllTabsFixture(fixture);
      await list.openByKeyAsync();
      const sizeOf = (element: HTMLElement, selector: string): readonly string[] => {
        const look = getComputedStyle(find(element, selector), "::before");
        return [look.width, look.height, look.borderTopWidth];
      };

      const row = sizeOf(list.row(noted), ".nol-tab-group-overflow-dot");
      const tab = sizeOf(tabOf(noted.key), ".nol-tab-work-dot");

      expect(row).toEqual(["10px", "10px", "5px"]);
      expect(tab).toEqual(row);
    }
    finally {
      document.documentElement.style.removeProperty("--nol-tab-dot");
    }
  });

  it("shows the tooltip a document gives in place of its cut title in the list of all tabs, under the pointer and for the keys", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    const named = DomFixture.present(many[1]);
    const title = "Notes on every bed of the garden, from spring to winter ".repeat(6).trim();
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    const labels = TestBed.inject(TabLabelService);
    labels.setTitle(named, title);
    labels.setLook(named, DocumentLook.none.updated({ tooltip: "Garden, Notes" }));
    update();
    await fixture.whenStable();
    update();
    const list = new AllTabsFixture(fixture);

    await list.openByKeyAsync();
    const label = find(list.row(named), ".nol-menu-item-label");
    AppearanceFixture.expectTruncates(label);
    await PointerFixture.hoverAsync(label);
    await vi.waitFor(() => expect(TooltipFixture.find("Garden, Notes")).toBeDefined());
    const hovered = TooltipFixture.find(title);

    await list.closeByKeyAsync();
    const park = await AppearanceFixture.parkPointerAsync();
    try {
      await list.openByKeyAsync();
      expect(TooltipFixture.find("Garden, Notes")).toBeUndefined();
      await list.moveToAsync(named);

      expect(document.activeElement).toBe(list.row(named));
      await vi.waitFor(() => expect(TooltipFixture.find("Garden, Notes")).toBeDefined());
      expect([hovered, TooltipFixture.find(title)]).toEqual([undefined, undefined]);
    }
    finally {
      park.remove();
    }
  });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      for (const forcedColors of ["none", "active"])
        it(`ends a tab too wide for its group with an ellipsis, reaching from the row's start to its actions, its whole title on hover, with the ${theme.id} theme in ${mode} mode and forced colors ${forcedColors}`, async () => {
          const title = "Background tasks of every project and window";
          AppearanceFixture.apply(theme, mode);
          await emulateForcedColorsAsync(forcedColors);
          try {
            TestBed.inject(TabLabelService).setTitle(LayoutFixture.files, title);
            await renderAsync(Layout.createDefault(registry).resizeDock(DockSide.Left, 10));
            update();
            const target = tab(1, 0);
            const scroller = find(group(1), ".nol-tab-group-scroller");
            const actions = find(group(1), ".nol-tab-group-actions");

            const shown = await TooltipFixture.shieldAsync(async () => {
              target.dispatchEvent(new PointerEvent("pointerenter"));
              await vi.waitFor(() => expect(TooltipFixture.find(title)).toBeDefined());
              return TooltipFixture.find(title);
            });

            AppearanceFixture.expectTruncates(find(target, ".nol-tab-label"));
            AppearanceFixture.expectPixels(actions.getBoundingClientRect().left - target.getBoundingClientRect().right, 0);
            expect([scroller.scrollWidth - scroller.clientWidth, shown?.textContent?.trim()]).toEqual([0, title]);
          }
          finally {
            await emulateForcedColorsAsync("none");
          }
        });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      for (const forcedColors of ["none", "active"])
        it(`folds the panel actions into the overflow list of an overflowing row in a 10rem dock, so its selected tab ends its title with an ellipsis after its first letters, clear of the actions, its whole title on hover, with the ${theme.id} theme in ${mode} mode and forced colors ${forcedColors}`, async () => {
          const title = "Background tasks of every project and window";
          AppearanceFixture.apply(theme, mode);
          await emulateForcedColorsAsync(forcedColors);
          try {
            TestBed.inject(TabLabelService).setTitle(LayoutFixture.search, title);
            await renderAsync(prepared.resizeDock(DockSide.Left, 10));
            update();
            await vi.waitFor(() => expect(group(1).querySelector(".nol-tab-group-overflow")).not.toBeNull());
            update();
            await fixture.whenStable();
            const target = tab(1, 1);
            const label = find(target, ".nol-tab-label");
            const actions = find(group(1), ".nol-tab-group-scroller > .nol-tab-group-actions");
            const probe = document.body.appendChild(document.createElement("span"));
            probe.style.font = getComputedStyle(label).font;
            probe.style.whiteSpace = "nowrap";
            probe.textContent = `${title.slice(0, 2)}…`;
            const least = probe.getBoundingClientRect().width;
            probe.remove();

            const shown = await TooltipFixture.shieldAsync(async () => {
              target.dispatchEvent(new PointerEvent("pointerenter"));
              await vi.waitFor(() => expect(TooltipFixture.find(title)).toBeDefined());
              return TooltipFixture.find(title);
            });

            expect([target.getAttribute("aria-selected"), group(1).querySelector(".nol-tab-group-menu"), !Object.isNull(group(1).querySelector(".nol-tab-group-hide")), shown?.textContent?.trim()])
              .toEqual(["true", null, true, title]);
            expect(label.getBoundingClientRect().width).toBeGreaterThanOrEqual(least);
            expect(target.getBoundingClientRect().right - actions.getBoundingClientRect().left).toBeLessThan(revealTolerance);
            AppearanceFixture.expectTruncates(label);
          }
          finally {
            await emulateForcedColorsAsync("none");
          }
        });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      for (const forcedColors of ["none", "active"])
        it(`lays a thin thumb over an overflowing row's bottom edge, shown while the pointer is over the row and taking none of its height, and none on a row whose tabs fit, with the ${theme.id} theme in ${mode} mode and forced colors ${forcedColors}`, async () => {
          AppearanceFixture.apply(theme, mode);
          await emulateForcedColorsAsync(forcedColors);
          try {
            const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
            await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
            update();
            await fixture.whenStable();
            const fitting = find(group(1), ".nol-tab-group-scroller");
            const overflowing = find(group(0), ".nol-tab-group-scroller");
            const [bar, thumb] = [find(group(0), ".nol-tab-group-tabs"), find(group(0), ".nol-tab-group-thumb")];
            const probe = bar.appendChild(document.createElement("span"));
            probe.style.backgroundColor = forcedColors === "active" ? "CanvasText" : "var(--nol-scrollbar)";
            probe.style.forcedColorAdjust = "none";
            const shownColor = getComputedStyle(probe).backgroundColor;
            probe.remove();
            await userEvent.unhover(document.body);
            const away = getComputedStyle(thumb).backgroundColor;

            overflowing.scrollLeft = 0;
            overflowing.dispatchEvent(new WheelEvent("wheel", { deltaY: 80, bubbles: true, cancelable: true }));
            await userEvent.hover(find(group(0), ".nol-tab-group-scroller > .nol-tab-group-actions"));

            await vi.waitFor(() => expect(getComputedStyle(thumb).backgroundColor).toBe(shownColor));
            const [row, box] = [bar.getBoundingClientRect(), thumb.getBoundingClientRect()];
            expect([fitting.offsetHeight - fitting.clientHeight, overflowing.offsetHeight - overflowing.clientHeight, overflowing.scrollLeft, away, find(group(1), ".nol-tab-group-thumb").hidden])
              .toEqual([0, 0, 80, "rgba(0, 0, 0, 0)", true]);
            AppearanceFixture.expectPixels(row.height, find(group(1), ".nol-tab-group-tabs").getBoundingClientRect().height);
            AppearanceFixture.expectPixels(row.bottom - box.bottom, 0);
            AppearanceFixture.expectPixels(box.height, AppearanceFixture.toPixels(0.375));
            AppearanceFixture.expectPixels(box.width, overflowing.clientWidth * overflowing.clientWidth / overflowing.scrollWidth);
            AppearanceFixture.expectPixels(box.left - overflowing.getBoundingClientRect().left, 80 * overflowing.clientWidth / overflowing.scrollWidth);
          }
          finally {
            await userEvent.unhover(document.body);
            await emulateForcedColorsAsync("none");
          }
        });

  for (const theme of AppearanceFixture.themes)
    it(`scrolls a long selected tab that isn't first in an overflowing row into view whole, from the row's start to its actions, its title ending with an ellipsis, with the ${theme.id} theme`, async () => {
      AppearanceFixture.apply(theme);
      TestBed.inject(TabLabelService).setTitle(LayoutFixture.search, "Search across every file of every open project");
      await renderAsync(prepared.resizeDock(DockSide.Left, 10));
      update();
      const target = tab(1, 1);
      const scroller = find(group(1), ".nol-tab-group-scroller");
      const actions = find(group(1), ".nol-tab-group-actions");
      const start = scroller.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(scroller).paddingInlineStart);

      await vi.waitFor(() => expect(scroller.scrollLeft).toBeGreaterThan(0));
      expect([target.getAttribute("aria-selected"), scroller.scrollWidth > scroller.clientWidth]).toEqual(["true", true]);
      expect(Math.abs(target.getBoundingClientRect().left - start)).toBeLessThan(revealTolerance);
      expect(Math.abs(actions.getBoundingClientRect().left - target.getBoundingClientRect().right)).toBeLessThan(revealTolerance);
      AppearanceFixture.expectTruncates(find(target, ".nol-tab-label"));
    });

  it("reads both that a tab is a preview and the tooltip its document gives", async () => {
    await renderAsync(Layout.createDefault(registry).openDocument(new DocumentTab("notes.note", "beds"), true));
    const beds = new DocumentTab("notes.note", "beds");
    TestBed.inject(TabLabelService).setLook(beds, DocumentLook.none.updated({ tooltip: "Garden, Beds" }));
    update();

    await expect.element(tabOf(beds.key)).toHaveAccessibleDescription(expect.stringContaining("Garden, Beds"));
    await expect.element(tabOf(beds.key)).toHaveAccessibleDescription(expect.stringContaining("Preview"));
  });

  it("shows a preview in italics with its description and keeps it on a double-click", async () => {
    await renderAsync(prepared.openDocument(LayoutFixture.settings, true));
    const preview = tabs(0)[2];

    expect(preview?.classList.contains("nol-tab-preview")).toBe(true);
    await expect.element(DomFixture.present(preview)).toHaveAccessibleDescription("Preview");
    await expect.element(tab(0, 0)).not.toHaveAccessibleDescription();
    preview?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    update();

    expect(layout.layout().documents.preview).toBeNull();
    expect(preview?.classList.contains("nol-tab-preview")).toBe(false);
  });

  describe("with a part that declares its notes and terminals renamable", () => {
    const renamable = new ViewRegistry([
      new ViewType("files.tree", DockSide.Left, true),
      new ViewType("files.search", DockSide.Left, false),
      new ViewType("git.changes", DockSide.Right, true),
      new ViewType("terminal.shell", DockSide.Bottom, false, true, null, true)
    ], ["notes.note", "desktop.settings"], new Map(), new Set(["notes.note"]));

    function strip(id: number): HTMLElement {
      return find(group(id), ".nol-tab-group-strip");
    }

    function field(target: HTMLElement): HTMLInputElement {
      const found = target.querySelector<HTMLInputElement>("input.nol-tab-field");
      if (Object.isNull(found))
        throw new Error("The tab shows no title field.");
      return found;
    }

    function textStart(element: HTMLElement): number {
      const style = getComputedStyle(element);
      return element.getBoundingClientRect().left + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.paddingLeft);
    }

    function expectGrownBox(box: DOMRect, expected: DOMRect, growth: number): void {
      AppearanceFixture.expectPixels(box.left, expected.left);
      AppearanceFixture.expectPixels(box.right, expected.right + growth);
      AppearanceFixture.expectPixels(box.top, expected.top);
      AppearanceFixture.expectPixels(box.bottom, expected.bottom);
    }

    for (const theme of AppearanceFixture.themes)
      for (const mode of AppearanceFixture.modes)
        for (const forcedColors of ["none", "active"])
          it(`edits a short title in a field that starts where the title did and is a quarter of the tab's largest width, the tab growing by the same, with the ${theme.id} theme in ${mode} mode and forced colors ${forcedColors}`, async () => {
            AppearanceFixture.apply(theme, mode);
            await emulateForcedColorsAsync(forcedColors);
            try {
              TestBed.inject(TabLabelService).setTitle(LayoutFixture.plan, "Plan");
              await renderAsync(prepared, 120, renamable);
              update();
              const target = tab(0, 0);
              const label = find(target, ".nol-tab-label");
              const tabBefore = target.getBoundingClientRect();
              const labelBefore = label.getBoundingClientRect();
              const titleStart = textStart(label);
              TestBed.inject(TabRenameService).begin(LayoutFixture.plan);
              update();
              await fixture.whenStable();
              const input = field(target);

              const growth = Number.parseFloat(getComputedStyle(target).maxWidth) / 4 - labelBefore.width;
              expect(growth).toBeGreaterThan(0);
              expectGrownBox(target.getBoundingClientRect(), tabBefore, growth);
              expectGrownBox(input.getBoundingClientRect(), labelBefore, growth);
              AppearanceFixture.expectPixels(textStart(input), titleStart);
              expect([document.activeElement, input.value, input.selectionStart, input.selectionEnd]).toEqual([input, "Plan", 0, 4]);
            }
            finally {
              await emulateForcedColorsAsync("none");
            }
          });

    it("tells the part the title kept with Enter, nothing on Escape, gives the focus back to the tab, and starts no drag from a press in the field", async () => {
      await renderAsync(prepared, 120, renamable);
      const renames = TestBed.inject(TabRenameService);
      const heard: string[] = [];
      renames.onRenamed("notes.note", (instance, title) => heard.push(`${instance} ${title}`));
      const begin = vi.spyOn(TestBed.inject(TabDragService), "begin");
      const target = tab(0, 0);
      renames.begin(LayoutFixture.plan);
      update();
      await fixture.whenStable();
      field(target).dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 0, bubbles: true }));
      field(target).value = "  Roadmap ";
      field(target).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      update();
      await fixture.whenStable();
      const kept = [target.querySelector("input.nol-tab-field"), document.activeElement === target];
      renames.begin(LayoutFixture.plan);
      update();
      await fixture.whenStable();
      field(target).value = "Gone";
      field(target).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      update();
      await fixture.whenStable();

      expect([heard, kept, target.querySelector("input.nol-tab-field"), renames.editing(), begin.mock.calls.length]).toEqual([["plan Roadmap"], [null, true], null, null, 0]);
    });

    it("renames a renamable tab on a double-click, and still keeps a preview open", async () => {
      await renderAsync(prepared.openDocument(LayoutFixture.settings, true), 120, renamable);
      const renames = TestBed.inject(TabRenameService);
      tab(0, 0).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      const editing = renames.editing();
      renames.cancel();
      tabs(0)[2]?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      update();

      expect([editing, renames.editing(), layout.layout().documents.preview]).toEqual([LayoutFixture.plan, null, null]);
    });

    it("renames the active tab on F2 only where its part declares it renamable, and leaves F2 alone elsewhere", async () => {
      await renderAsync(prepared, 120, renamable);
      const renames = TestBed.inject(TabRenameService);
      const onNote = new KeyboardEvent("keydown", { key: "F2", bubbles: true, cancelable: true });
      const onView = new KeyboardEvent("keydown", { key: "F2", bubbles: true, cancelable: true });
      strip(0).dispatchEvent(onNote);
      const editing = renames.editing();
      renames.cancel();
      strip(1).dispatchEvent(onView);

      expect([editing, onNote.defaultPrevented, renames.editing(), onView.defaultPrevented]).toEqual([layout.layout().documents.active, true, null, false]);
      expect(editing).not.toBeNull();
    });

    it("ends the rename when its tab closes, tells the part nothing, and shows no field when the tab opens again", async () => {
      await renderAsync(prepared, 120, renamable);
      const renames = TestBed.inject(TabRenameService);
      const heard: string[] = [];
      renames.onRenamed("notes.note", (instance, title) => heard.push(`${instance} ${title}`));
      renames.begin(LayoutFixture.plan);
      update();
      await fixture.whenStable();
      layout.close(LayoutFixture.plan);
      update();
      await fixture.whenStable();
      const closed = renames.editing();
      layout.openDocument(LayoutFixture.plan);
      update();
      await fixture.whenStable();

      expect([closed, renames.editing(), group(0).querySelector("input.nol-tab-field"), heard]).toEqual([null, null, null, []]);
    });

    it("opens the field menu, not a tab menu, from a right-click in the title field, keeps the rename once it closes, and still opens a tab menu from another tab", async () => {
      const menu = (place: string): Element | null => document.querySelector(`.cdk-overlay-container nol-menu[data-place='${place}']`);
      await renderAsync(prepared, 120, renamable);
      const fieldMenu = TestBed.createComponent(FieldMenuComponent);
      document.body.append(host);
      const renames = TestBed.inject(TabRenameService);
      renames.begin(LayoutFixture.plan);
      update();
      await fixture.whenStable();
      const box = field(tab(0, 0)).getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const click = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y });
      const settleAsync = async (): Promise<void> => {
        fieldMenu.detectChanges();
        update();
        await Promise.all([fieldMenu.whenStable(), fixture.whenStable()]);
        await new Promise(resolve => requestAnimationFrame(resolve));
      };
      field(tab(0, 0)).dispatchEvent(click);
      await settleAsync();
      bridge.publishFieldMenu({ x, y, isKeyboard: false, word: String.empty, suggestions: [] });
      await settleAsync();
      const inField = [!Object.isNull(menu("desktop.field")), menu("desktop.tab")];
      await userEvent.keyboard("{Escape}");
      await settleAsync();
      const afterMenu = [menu("desktop.field"), renames.editing(), document.activeElement === tab(0, 0).querySelector("input.nol-tab-field")];
      fieldMenu.destroy();
      tab(0, 1).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 10 }));
      update();
      await fixture.whenStable();
      host.remove();

      expect(inField).toEqual([true, null]);
      expect(afterMenu).toEqual([null, LayoutFixture.plan, true]);
      expect(Object.isNull(menu("desktop.tab"))).toBe(false);
    });
  });

  it("shows a tab marked as working busy with its spinner, before a document's title and at a view's end, and keeps a document's close button", async () => {
    TestBed.inject(TabLabelService).setWorking(LayoutFixture.plan.key, true);
    TestBed.inject(TabLabelService).setWorking(LayoutFixture.search.key, true);
    await renderAsync();
    const [documentTab, viewTab] = [tab(0, 0), tabOf(LayoutFixture.search.key)];

    expect([documentTab.getAttribute("aria-busy"), !Object.isNull(documentTab.querySelector(".nol-tab-leading-spinner")), documentTab.querySelector(".nol-tab-spinner"), !Object.isNull(documentTab.querySelector(".nol-tab-close"))])
      .toEqual(["true", true, null, true]);
    expect([viewTab.getAttribute("aria-busy"), viewTab.classList.contains("nol-tab-working"), !Object.isNull(viewTab.querySelector(".nol-tab-spinner"))]).toEqual(["true", true, true]);
    expect([tab(0, 1).hasAttribute("aria-busy"), tab(0, 1).querySelector(".nol-tab-leading-spinner"), tab(0, 1).querySelector(".nol-tab-spinner")]).toEqual([false, null, null]);
  });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      for (const forcedColors of ["none", "active"])
        it(`shows a tab marked as waiting, also while working, with a raised hand in a working tab's spinner place and size, Close on hover and focus, and its name saying it waits, with the ${theme.id} theme in ${mode} mode and forced colors ${forcedColors}`, async () => {
          AppearanceFixture.apply(theme, mode);
          await emulateForcedColorsAsync(forcedColors);
          try {
            const labels = TestBed.inject(TabLabelService);
            labels.setWorking(LayoutFixture.search.key, true);
            labels.setWorking(LayoutFixture.todo.key, true);
            labels.setWaiting(LayoutFixture.todo.key, true);
            await renderAsync();
            const working = tabOf(LayoutFixture.search.key);
            const waiting = tab(0, 1);
            const spinner = find(working, ".nol-tab-spinner").getBoundingClientRect();
            const glyph = find(waiting, ".nol-tab-waiting-glyph");
            const hand = glyph.getBoundingClientRect();
            const workingBox = working.getBoundingClientRect();
            const waitingBox = waiting.getBoundingClientRect();
            const shown = [getComputedStyle(glyph).visibility, getComputedStyle(find(waiting, ".nol-tab-close")).visibility];
            const revealed = ["Hover", "Focus"].map(t => {
              waiting.setAttribute("data-nol-state", t);
              const look = [getComputedStyle(glyph).visibility, getComputedStyle(find(waiting, ".nol-tab-close")).visibility];
              waiting.removeAttribute("data-nol-state");
              return look;
            });

            for (const [actual, expected] of [[hand.width, spinner.width], [hand.height, spinner.height], [waitingBox.right - hand.right, workingBox.right - spinner.right],
              [hand.top - waitingBox.top, spinner.top - workingBox.top]] as const)
              AppearanceFixture.expectPixels(actual, expected);
            expect([waiting.classList.contains("nol-tab-waiting"), waiting.hasAttribute("aria-busy"), waiting.querySelector(".nol-tab-spinner"), getComputedStyle(glyph).color])
              .toEqual([true, false, null, getComputedStyle(find(waiting, ".nol-tab-pill")).color]);
            expect(waiting.getAttribute("aria-label")).toBe(`${find(waiting, ".nol-tab-label").textContent?.trim()}, waiting for your answer`);
            expect([shown, revealed]).toEqual([["visible", "hidden"], [["hidden", "visible"], ["hidden", "visible"]]]);
            expect([working.getAttribute("aria-busy"), working.querySelector(".nol-tab-waiting-glyph")]).toEqual(["true", null]);
          }
          finally {
            await emulateForcedColorsAsync("none");
          }
        });

  it("shows the work dot in place of the spinner and the hand on the tabs of a document that asks for it, and the spinner on every other tab", async () => {
    const settings = new DocumentTab("desktop.settings");
    const dotted = new ViewRegistry(registry.views, ["notes.note", "desktop.settings"], new Map(), new Set(), new Map(), new Set(), new Set(["notes.note"]));
    const labels = TestBed.inject(TabLabelService);
    for (const working of [LayoutFixture.plan, LayoutFixture.todo, settings, LayoutFixture.search])
      labels.setWorking(working.key, true);
    labels.setWaiting(LayoutFixture.todo.key, true);
    await renderAsync(Layout.createDefault(dotted).openView(LayoutFixture.search, dotted).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo)
      .openDocument(settings), 160, dotted);
    const plan = tabOf(LayoutFixture.plan.key);
    const todo = tabOf(LayoutFixture.todo.key);
    const other = tabOf(settings.key);
    const view = tabOf(LayoutFixture.search.key);

    expect([plan.querySelector(".nol-tab-leading.nol-tab-work-dot")?.classList.contains("nol-tab-work-dot-waiting"), plan.querySelector("nol-spinner"),
      plan.getAttribute("aria-busy")]).toEqual([false, null, "true"]);
    expect([todo.querySelector(".nol-tab-leading.nol-tab-work-dot")?.classList.contains("nol-tab-work-dot-waiting"),
      todo.querySelector(".nol-tab-waiting-glyph"), todo.hasAttribute("aria-busy"), todo.getAttribute("aria-label")?.endsWith(", waiting for your answer")])
      .toEqual([true, null, false, true]);
    expect([other.querySelector(".nol-tab-work-dot"), !Object.isNull(other.querySelector(".nol-tab-leading-spinner"))]).toEqual([null, true]);
    expect([view.querySelector(".nol-tab-work-dot"), !Object.isNull(view.querySelector(".nol-tab-action .nol-tab-spinner"))]).toEqual([null, true]);
  });

  it("shows a noted tab's blue dot where the work dot stands, still or pulsing with its work, behind waiting, and in the group it moves to", async () => {
    const dotted = new ViewRegistry(registry.views, ["notes.note"], new Map(), new Set(), new Map(), new Set(), new Set(["notes.note"]));
    const labels = TestBed.inject(TabLabelService);
    labels.setWorking(LayoutFixture.plan.key, true);
    await renderAsync(Layout.createDefault(dotted).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo), 160, dotted);
    const placeOf = (tabElement: HTMLElement): readonly number[] => {
      const dot = find(tabElement, ".nol-tab-leading.nol-tab-work-dot").getBoundingClientRect();
      const box = tabElement.getBoundingClientRect();
      return [dot.left - box.left, dot.top - box.top, dot.width, dot.height];
    };
    const lookOf = (tabElement: HTMLElement): readonly unknown[] => {
      const dot = find(tabElement, ".nol-tab-leading.nol-tab-work-dot");
      return [["waiting", "noted", "still"].filter(t => dot.classList.contains(`nol-tab-work-dot-${t}`)), tabElement.getAttribute("aria-busy"),
        tabElement.getAttribute("aria-label")?.replace(/^[^,]*, /, String.empty)];
    };
    const green = placeOf(tabOf(LayoutFixture.plan.key));

    labels.setNote(LayoutFixture.plan.key, "for you, no rush");
    labels.setNote(LayoutFixture.todo.key, "for you, no rush");
    update();
    const working = lookOf(tabOf(LayoutFixture.plan.key));
    const still = lookOf(tabOf(LayoutFixture.todo.key));
    const places = [placeOf(tabOf(LayoutFixture.plan.key)), placeOf(tabOf(LayoutFixture.todo.key))];
    labels.setWaiting(LayoutFixture.todo.key, true);
    update();
    const waiting = lookOf(tabOf(LayoutFixture.todo.key));
    labels.setWaiting(LayoutFixture.todo.key, false);
    layout.place(LayoutFixture.todo, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    update();
    await fixture.whenStable();
    const isAlone = Object.isNull(DomFixture.present(tabOf(LayoutFixture.todo.key).closest("nol-tab-group")).querySelector(`[data-tab-key="${LayoutFixture.plan.key}"]`));

    expect([working, still, waiting]).toEqual([
      [["noted"], "true", "for you, no rush"], [["noted", "still"], null, "for you, no rush"], [["waiting", "still"], null, "waiting for your answer"]
    ]);
    expect(places).toEqual([green, green]);
    expect([isAlone, lookOf(tabOf(LayoutFixture.todo.key))]).toEqual([true, still]);
  });

  it("shows a tab whose waiting mark is cleared as it was, working again where it still works", async () => {
    const labels = TestBed.inject(TabLabelService);
    labels.setWorking(LayoutFixture.todo.key, true);
    labels.setWaiting(LayoutFixture.todo.key, true);
    labels.setWaiting(LayoutFixture.plan.key, true);
    await renderAsync();

    labels.setWaiting(LayoutFixture.todo.key, false);
    labels.setWaiting(LayoutFixture.plan.key, false);
    update();
    const [plan, todo] = [tab(0, 0), tab(0, 1)];

    expect([plan.classList.contains("nol-tab-waiting"), plan.querySelector(".nol-tab-waiting-glyph"), plan.hasAttribute("aria-busy"), plan.getAttribute("aria-label")?.includes("waiting")])
      .toEqual([false, null, false, false]);
    expect([todo.classList.contains("nol-tab-waiting"), !Object.isNull(todo.querySelector(".nol-tab-leading-spinner")), todo.getAttribute("aria-busy")]).toEqual([false, true, "true"]);
  });

  it("activates a clicked tab, closes a tab with its close button and starts a drag from a tab", async () => {
    await renderAsync();
    const begin = vi.spyOn(TestBed.inject(TabDragService), "begin");

    tab(1, 0).click();
    update();
    expect(layout.layout().group(1)?.active).toEqual(LayoutFixture.files);

    tab(0, 1).querySelector<HTMLElement>(".nol-tab-close")?.click();
    update();
    expect(layout.layout().documents.tabs).toEqual([LayoutFixture.plan]);

    tab(1, 1).dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 0, bubbles: true }));
    expect(begin).toHaveBeenCalledWith(LayoutFixture.search, expect.any(PointerEvent));
  });

  it("asks a document's close check before its close button closes it, and keeps the tab while the check refuses", async () => {
    await renderAsync();
    const asked: string[] = [];
    TestBed.inject(CloseCheckService).register("notes.note", t => Promise.resolve(asked.push(t) > 0 && t !== "todo"));

    tab(0, 1).querySelector<HTMLElement>(".nol-tab-close")?.click();
    await vi.waitFor(() => expect(asked).toEqual(["todo"]));
    update();
    const afterRefused = layout.layout().documents.tabs;
    tab(0, 0).querySelector<HTMLElement>(".nol-tab-close")?.click();
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([LayoutFixture.todo]));

    expect([afterRefused, asked]).toEqual([[LayoutFixture.plan, LayoutFixture.todo], ["todo", "plan"]]);
  });

  it("asks a document's close check before the close button that takes a close-place marker's place closes it", async () => {
    await renderAsync();
    const asked: string[] = [];
    TestBed.inject(CloseCheckService).register("notes.note", t => Promise.resolve(asked.push(t) > 0 && t !== "todo"));
    const unsaved = DocumentLook.none.updated({ marker: { glyph: null, label: "Unsaved changes", placement: DocumentMarkerPlacement.Close } });
    TestBed.inject(TabLabelService).setLook(LayoutFixture.todo, unsaved);
    TestBed.inject(TabLabelService).setLook(LayoutFixture.plan, unsaved);
    update();

    await userEvent.hover(tab(0, 1));
    find(tab(0, 1), ".nol-tab-close").click();
    await vi.waitFor(() => expect(asked).toEqual(["todo"]));
    update();
    const afterRefused = layout.layout().documents.tabs;
    await userEvent.hover(tab(0, 0));
    find(tab(0, 0), ".nol-tab-close").click();
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([LayoutFixture.todo]));

    expect([afterRefused, asked]).toEqual([[LayoutFixture.plan, LayoutFixture.todo], ["todo", "plan"]]);
  });

  it.each([true, false])("leaves the focus where the person moved it while the close check ran, whether the tab closes or stays: %s", async canClose => {
    await renderAsync();
    const questions = new CloseQuestionsFixture();
    TestBed.inject(CloseCheckService).register("notes.note", t => questions.askAsync(t));
    const focus = TestBed.inject(TabFocusService);
    const watchPlace = focus.watchPlace.bind(focus);
    let ends = 0;
    vi.spyOn(focus, "watchPlace").mockImplementation(() => {
      const moveIfUnmoved = watchPlace();
      return move => {
        moveIfUnmoved(move);
        ends += 1;
      };
    });
    tab(0, 1).focus();
    tab(0, 1).querySelector<HTMLElement>(".nol-tab-close")?.click();
    const chosen = tab(1, 1);
    chosen.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 2, bubbles: true }));
    chosen.focus();
    questions.answer("todo", canClose);
    await vi.waitFor(() => expect(ends).toBe(1));
    update();
    await fixture.whenStable();

    expect([document.activeElement, tabs(0).length]).toEqual([chosen, canClose ? 1 : 2]);
  });

  it("moves focus to the tab that becomes active when the focused tab closes, and leaves focus in another group alone", async () => {
    await renderAsync();
    const key = (element: Element | null): string | undefined => element instanceof HTMLElement ? element.dataset["tabKey"] : undefined;
    const focused = tabs(0).find(t => t.getAttribute("aria-selected") === "true");
    focused?.focus();

    focused?.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    update();
    await fixture.whenStable();

    expect(key(document.activeElement)).toBe(layout.layout().documents.active?.key);
    tab(1, 1).focus();
    tab(0, 0).querySelector<HTMLElement>(".nol-tab-close")?.click();
    update();
    await fixture.whenStable();
    expect(key(document.activeElement)).toBe(LayoutFixture.search.key);
  });

  it("gives the page of the tab that becomes active the element it last focused when the focused tab closes by Delete or its close button", async () => {
    await renderAsync(prepared.openDocument(new DocumentTab("notes.note", "notes")));
    const plan = PageFocusFixture.note(LayoutFixture.plan);
    const todo = PageFocusFixture.note(LayoutFixture.todo);
    try {
      tab(0, 2).focus();
      tab(0, 2).dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
      update();
      await fixture.whenStable();
      const afterDelete = document.activeElement;
      tab(0, 1).focus();
      tab(0, 1).querySelector<HTMLElement>(".nol-tab-close")?.click();
      update();
      await fixture.whenStable();

      expect([afterDelete, document.activeElement]).toEqual([todo.field, plan.field]);
    }
    finally {
      plan.remove();
      todo.remove();
    }
  });

  it("moves focus to the current group's active tab when the focused tab was the last of its group", async () => {
    await renderAsync(prepared.splitGroup(LayoutFixture.search, 1, PanelEdge.Bottom));
    const alone = [...document.querySelectorAll<HTMLElement>(`nol-tab[data-tab-key="${LayoutFixture.search.key}"]`)][0];
    alone?.focus();

    alone?.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    update();
    await fixture.whenStable();

    expect(document.activeElement instanceof HTMLElement ? document.activeElement.dataset["tabKey"] : undefined).toBe(layout.currentGroup().active?.key);
  });

  it("marks where a dragged tab would land and dims the dragged tab", async () => {
    await renderAsync();
    let under: Element | null = null;
    vi.spyOn(document, "elementFromPoint").mockImplementation(() => under);
    tab(1, 0).dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 0, clientY: 0, bubbles: true }));
    under = tab(0, 1);
    const bounds = under.getBoundingClientRect();
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: bounds.left + 1, clientY: bounds.top + 1 }));
    update();

    expect(tab(0, 1).classList.contains("nol-drop-line-before")).toBe(true);
    expect(tab(1, 0).classList.contains("nol-tab-dragged")).toBe(true);

    under = group(0).querySelector(".nol-tab-group-end");
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: bounds.right + 40, clientY: bounds.top + 1 }));
    update();
    expect(group(0).querySelector(".nol-tab-group-end")?.classList.contains("nol-drop-line-before")).toBe(true);

    under = group(0).querySelector(".nol-tab-group-menu");
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: bounds.right + 60, clientY: bounds.top + 1 }));
    update();
    expect([group(0).querySelector(".nol-tab-group-end")?.classList.contains("nol-drop-line-before"), group(0).querySelector(".nol-tab-group-actions")?.classList.contains("nol-drop-line-before")])
      .toEqual([true, false]);
    expect(TestBed.inject(TabDragService).hoveredGroup()).toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

  it("marks the end of overflowing tabs at the start of the actions, which stay in view", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    vi.spyOn(document, "elementFromPoint").mockReturnValue(group(0).querySelector(".nol-tab-group-actions"));
    tab(0, 0).dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 0, clientY: 0, bubbles: true }));
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 40, clientY: 40 }));
    update();

    expect([group(0).querySelector(".nol-tab-group-end")?.classList.contains("nol-drop-line-before"), group(0).querySelector(".nol-tab-group-actions")?.classList.contains("nol-drop-line-before")])
      .toEqual([false, true]);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

  it("maximizes its dock from the top-right group and gives the dock back its size, its glyph, label and tooltip saying which, as a dialog's do", async () => {
    await renderAsync();
    const button = (): HTMLButtonElement => DomFixture.oneOf(group(1), ".nol-tab-group-maximize", HTMLButtonElement);

    expect(group(0).querySelector(".nol-tab-group-maximize")).toBeNull();
    expect([button().getAttribute("aria-label"), button().textContent?.trim()]).toEqual(["Maximize the left dock", "crop_square"]);
    await TooltipFixture.expectTooltipAsync(button(), "Maximize the left dock");
    button().click();
    update();
    const maximized = [layout.layout().maximizedSide, layout.layout().dock(DockSide.Right).isCollapsed, button().getAttribute("aria-label"), button().textContent?.trim(), host.querySelector("nol-tab-group[data-group=\"0\"]")];
    await TooltipFixture.expectTooltipAsync(button(), "Restore the left dock's size");
    button().click();
    update();

    expect(maximized).toEqual([DockSide.Left, true, "Restore the left dock's size", "filter_none", null]);
    expect([layout.layout().maximizedSide, layout.layout().dock(DockSide.Right).isCollapsed, button().getAttribute("aria-label")]).toEqual([null, false, "Maximize the left dock"]);
  });

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      it(`places the maximize button between Panel actions and the hide button at their size and spacing, in either state, with the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        try {
          await renderAsync();
          const rect = (selector: string): DOMRect => DomFixture.oneOf(group(1), selector, HTMLButtonElement).getBoundingClientRect();
          const expectRow = (menu: DOMRect, maximize: DOMRect, hide: DOMRect): void => {
            AppearanceFixture.expectPixels(maximize.width, hide.width);
            AppearanceFixture.expectPixels(maximize.height, hide.height);
            AppearanceFixture.expectPixels(maximize.top, hide.top);
            AppearanceFixture.expectPixels(maximize.top, menu.top);
            AppearanceFixture.expectPixels(maximize.left - menu.right, hide.left - maximize.right);
            expect(maximize.left).toBeGreaterThan(menu.left);
          };
          expectRow(rect(".nol-tab-group-menu"), rect(".nol-tab-group-maximize"), rect(".nol-tab-group-hide"));

          DomFixture.oneOf(group(1), ".nol-tab-group-maximize", HTMLButtonElement).click();
          update();

          expectRow(rect(".nol-tab-group-menu"), rect(".nol-tab-group-maximize"), rect(".nol-tab-group-hide"));
        }
        finally {
          AppearanceFixture.reset();
        }
      });

  it("hides its dock from the top-right group only", async () => {
    await renderAsync(prepared.splitGroup(LayoutFixture.search, 1, PanelEdge.Bottom));
    const groups = layout.layout().dock(DockSide.Left).root?.groups.map(t => t.id) ?? [];
    const corner = layout.layout().dock(DockSide.Left).root?.cornerGroup.id;
    const other = groups.find(t => t !== corner) ?? -1;

    expect(group(other).querySelector(".nol-tab-group-hide")).toBeNull();
    expect(group(0).querySelector(".nol-tab-group-hide")).toBeNull();
    const hide = DomFixture.oneOf(group(corner ?? -1), ".nol-tab-group-hide", HTMLButtonElement);
    expect(hide.getAttribute("aria-label")).toBe("Hide the left dock");
    await TooltipFixture.expectTooltipAsync(hide, "Hide the left dock");
    hide.click();
    update();

    expect(layout.layout().dock(DockSide.Left).isCollapsed).toBe(true);
  });

  it("shows a header with the active view's title and the group's actions instead of a tab bar, whatever its number of views, on a side set to icons", async () => {
    await renderAsync(prepared.splitGroup(LayoutFixture.search, 1, PanelEdge.Bottom));
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.leftDockStyle", value: "Icons", isSet: true });
    update();
    const begin = vi.spyOn(TestBed.inject(TabDragService), "begin").mockImplementation(() => undefined);
    const corner = layout.layout().dock(DockSide.Left).root?.cornerGroup.id ?? -1;
    const title = group(corner).querySelector<HTMLElement>(".nol-tab-group-title");
    const body = group(corner).querySelector<HTMLElement>(".nol-tab-group-body");

    expect(group(corner).querySelector("[role=tablist]")).toBeNull();
    expect(title?.textContent?.trim()).toBe("files.tree");
    expect([body?.getAttribute("role"), body?.getAttribute("aria-labelledby")]).toEqual(["region", title?.id]);
    expect([group(corner).querySelector(".nol-tab-group-menu"), group(corner).querySelector(".nol-tab-group-hide")].every(t => !Object.isNull(t))).toBe(true);
    expect(group(layout.layout().dock(DockSide.Right).root?.cornerGroup.id ?? -1).querySelector("[role=tablist]")).not.toBeNull();
    title?.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 0 }));
    expect(begin).not.toHaveBeenCalled();

    layout.place(LayoutFixture.search, new TabDropTarget(corner, 1));
    update();
    const shared = group(corner).querySelector<HTMLElement>(".nol-tab-group-title");
    const sharedBody = group(corner).querySelector<HTMLElement>(".nol-tab-group-body");
    expect(layout.layout().group(corner)?.tabs.length).toBe(2);
    expect([group(corner).querySelector("[role=tablist]"), group(corner).querySelectorAll("nol-tab").length]).toEqual([null, 0]);
    expect(shared?.textContent?.trim()).toBe("files.search");
    expect([sharedBody?.getAttribute("role"), sharedBody?.getAttribute("aria-labelledby")]).toEqual(["region", shared?.id]);
    expect([group(corner).querySelector(".nol-tab-group-menu"), group(corner).querySelector(".nol-tab-group-hide")].every(t => !Object.isNull(t))).toBe(true);

    layout.activate(LayoutFixture.files);
    update();
    expect(group(corner).querySelector(".nol-tab-group-title")?.textContent?.trim()).toBe("files.tree");
  });

  it("takes a tab dropped on a header at the group's end and marks it at the start of the actions", async () => {
    await renderAsync(prepared.splitGroup(LayoutFixture.search, 1, PanelEdge.Bottom));
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.leftDockStyle", value: "Icons", isSet: true });
    update();
    const drag = TestBed.inject(TabDragService);
    const corner = layout.layout().dock(DockSide.Left).root?.cornerGroup.id ?? -1;
    vi.spyOn(document, "elementFromPoint").mockReturnValue(group(corner).querySelector(".nol-tab-group-title"));
    drag.begin(LayoutFixture.search, new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 0, clientY: 0 }));
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 40, clientY: 40 }));
    update();

    expect(group(corner).querySelector(".nol-tab-group-header .nol-tab-group-actions")?.classList.contains("nol-drop-line-before")).toBe(true);
    expect(drag.hoveredGroup()).toBeNull();
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(layout.layout().group(corner)?.tabs).toEqual([LayoutFixture.files, LayoutFixture.search]);
  });

  it("gives the keyboard focus to a tab dropped in another group and to a tab reordered in its own", async () => {
    await renderAsync();
    const drag = TestBed.inject(TabDragService);
    const dropAsync = async (dragged: Tab, under: HTMLElement): Promise<string | null> => {
      const bounds = under.getBoundingClientRect();
      vi.spyOn(document, "elementFromPoint").mockReturnValue(under);
      drag.begin(dragged, new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 0, clientY: 0 }));
      document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: bounds.right - 1, clientY: bounds.top + 1 }));
      update();
      document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      update();
      await fixture.whenStable();
      return document.activeElement?.getAttribute("data-tab-key") ?? null;
    };

    const reordered = await dropAsync(LayoutFixture.plan, tab(0, 1));
    const reorderedTabs = layout.layout().documents.tabs;
    const moved = await dropAsync(LayoutFixture.search, tab(0, 0));

    expect([reordered, reorderedTabs]).toEqual([LayoutFixture.plan.key, [LayoutFixture.todo, LayoutFixture.plan]]);
    expect([moved, layout.layout().groupOf(LayoutFixture.search)?.isDocuments]).toEqual([LayoutFixture.search.key, true]);
  });

  it("opens the active tab's menu from the panel actions and a tab's menu from the keyboard", async () => {
    await renderAsync(prepared, 80);
    const actions = DomFixture.oneOf(group(0), ".nol-tab-group-menu", HTMLButtonElement);
    expect(actions.getAttribute("aria-label")).toBe("Panel actions");
    await TooltipFixture.expectTooltipAsync(actions, "Panel actions");
    actions.click();
    update();
    await fixture.whenStable();
    const menu = document.querySelector<HTMLElement>(".cdk-overlay-container nol-menu[data-place='desktop.tab']");
    expect(menu).not.toBeNull();
    expect(menu?.getBoundingClientRect().right).toBeCloseTo(actions.getBoundingClientRect().right, 0);
    expect(menu?.getBoundingClientRect().top).toBeGreaterThanOrEqual(actions.getBoundingClientRect().bottom);
    actions.click();
    update();
    await fixture.whenStable();
    expect(document.querySelector(".cdk-overlay-container nol-menu[data-place='desktop.tab']")).toBeNull();

    const key = new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true, cancelable: true });
    tab(0, 0).dispatchEvent(key);
    update();
    await fixture.whenStable();
    const opened = document.querySelector<HTMLElement>(".cdk-overlay-container nol-menu[data-place='desktop.tab']");

    expect(key.defaultPrevented).toBe(true);
    expect(opened?.getBoundingClientRect().top).toBeGreaterThanOrEqual(tab(0, 0).getBoundingClientRect().bottom);
    expect(opened?.getBoundingClientRect().left).toBeCloseTo(tab(0, 0).getBoundingClientRect().left, 0);
    expect(document.activeElement?.textContent).toContain("Split");
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
    update();
    await fixture.whenStable();
    expect(document.querySelector(".cdk-overlay-container nol-menu[data-place='desktop.tab']")).toBeNull();
    expect(document.activeElement).toBe(tab(0, 0));
  });

  it("moves a view's tab to the documents from its menu's Move to and focuses it there", async () => {
    await renderAsync();
    const search = tabs(1).find(t => t.getAttribute("data-tab-key") === LayoutFixture.search.key);

    search?.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true, cancelable: true }));
    update();
    await fixture.whenStable();
    const moveTo = document.querySelector<HTMLButtonElement>(".cdk-overlay-container nol-menu[data-place='desktop.tab'] button[data-submenu='desktop.tabMoveTo']");
    const icon = moveTo?.querySelector(".nol-menu-item-icon")?.textContent;
    moveTo?.click();
    update();
    await fixture.whenStable();
    const destinations = [...document.querySelectorAll<HTMLButtonElement>(".cdk-overlay-container nol-menu[data-place='desktop.tabMoveTo'] button[nol-menu-item]")];
    destinations.at(-1)?.click();
    update();
    await fixture.whenStable();

    expect(icon).toBe("drive_file_move");
    expect(destinations.map(t => t.querySelector(".nol-menu-item-label")?.textContent)).toEqual([LayoutFixture.changes.name, "Documents"]);
    expect(layout.layout().groupOf(LayoutFixture.search)?.isDocuments).toBe(true);
    expect(document.activeElement?.getAttribute("data-tab-key")).toBe(LayoutFixture.search.key);
  });

  it("moves between tabs with the arrow keys, Home and End, and leaves an arrow with Ctrl, Cmd or Option to the commands", async () => {
    await renderAsync(prepared.openDocument(LayoutFixture.settings));
    const press = (key: string, modifiers: KeyboardEventInit = {}): KeyboardEvent => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...modifiers });
      tab(0, 0).dispatchEvent(event);
      update();
      return event;
    };

    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(layout.layout().documents.active).toEqual(LayoutFixture.plan);
    press("ArrowLeft");
    expect(layout.layout().documents.active).toEqual(LayoutFixture.settings);
    expect(document.activeElement).toBe(tab(0, 2));
    press("Home");
    expect(layout.layout().documents.active).toEqual(LayoutFixture.plan);
    press("End");
    expect(layout.layout().documents.active).toEqual(LayoutFixture.settings);
    expect(press("a").defaultPrevented).toBe(false);
    expect([{ ctrlKey: true }, { metaKey: true, altKey: true }, { altKey: true }].map(t => press("ArrowRight", t).defaultPrevented)).toEqual([false, false, false]);
    expect(layout.layout().documents.active).toEqual(LayoutFixture.settings);
  });

  it("scrolls the active tab into view and offers the overflow list, listing every tab, whose chosen tab scrolls into view whole and takes the focus", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();

    const scroller = find(group(0), ".nol-tab-group-scroller");
    await vi.waitFor(() => expect(scroller.scrollLeft).toBeCloseTo(scroller.scrollWidth - scroller.clientWidth, 0));
    const surroundings = surroundingsOf(scroller);
    expect(group(1).querySelector(".nol-tab-group-overflow")).toBeNull();
    const overflow = DomFixture.oneOf(group(0), ".nol-tab-group-overflow", HTMLButtonElement);
    expect(overflow.getAttribute("aria-label")).toBe("Show all tabs");
    await TooltipFixture.expectTooltipAsync(overflow, "Show all tabs");
    TestBed.inject(TabLabelService).setLook(DomFixture.present(many[1]), DocumentLook.none.updated({ tooltip: "Garden, Notes" }));
    overflow.click();
    update();
    await fixture.whenStable();
    const choices = [...document.querySelectorAll<HTMLButtonElement>(".cdk-overlay-container .nol-tab-group-overflow-tab")];
    await TooltipFixture.expectTooltipAsync(DomFixture.present(choices[1]), "Garden, Notes");
    const list = document.querySelector<HTMLElement>(".cdk-overlay-container .nol-tab-group-overflow-menu");
    expect(choices.map(t => t.querySelector(".nol-menu-item-label")?.textContent)).toEqual(many.map(t => t.instance));
    expect(choices.map(t => t.getAttribute("aria-current"))).toEqual(many.map((_, index) => index === many.length - 1 ? "true" : null));
    expect([...list?.querySelectorAll(":scope > button, :scope > nol-menu-separator") ?? []].slice(0, 4)
      .map(t => ["nol-tab-group-overflow-actions", "nol-tab-group-overflow-close-all"].find(c => t.classList.contains(c)) ?? t.tagName))
      .toEqual(["nol-tab-group-overflow-actions", "NOL-MENU-SEPARATOR", "nol-tab-group-overflow-close-all", "NOL-MENU-SEPARATOR"]);

    choices[0]?.click();
    update();
    await fixture.whenStable();

    expect(layout.layout().documents.active).toEqual(many[0]);
    await vi.waitFor(() => expect([document.activeElement === tab(0, 0), scroller.scrollLeft, isWhole(tab(0, 0))]).toEqual([true, 0, true]));
    expect(surroundingsOf(scroller)).toBe(surroundings);
  });

  it("moves along every tab with the arrow keys, Home and End, scrolling the tab reached into view whole and focusing it", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    const scroller = find(group(0), ".nol-tab-group-scroller");
    const range = scroller.scrollWidth - scroller.clientWidth;
    const pressAsync = async (key: string): Promise<void> => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      update();
      await fixture.whenStable();
    };

    tab(0, 11).focus();
    expect([range > 0, document.activeElement === tab(0, 11)]).toEqual([true, true]);
    const surroundings = surroundingsOf(scroller);
    for (const [key, index, scroll] of [["ArrowLeft", 10, null], ["ArrowLeft", 9, null], ["Home", 0, 0], ["End", 11, range], ["ArrowRight", 0, 0]] as const) {
      await pressAsync(key);
      expect(layout.layout().documents.active).toEqual(many[index]);
      await vi.waitFor(() => expect([document.activeElement === tab(0, index), isWhole(tab(0, index))]).toEqual([true, true]));
      if (!Object.isNull(scroll))
        expect(scroller.scrollLeft).toBeCloseTo(scroll, 0);
      expect(surroundingsOf(scroller), key).toBe(surroundings);
    }
  });

  it("caps the overflow list at 20 rows, each a menu item and the row gap tall, with the menu's padding and border", async () => {
    const many = Array.from({ length: 30 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    group(0).querySelector<HTMLButtonElement>(".nol-tab-group-overflow")?.click();
    update();
    await fixture.whenStable();
    const list = DomFixture.one(document, ".cdk-overlay-container .nol-tab-group-overflow-menu");
    list.style.setProperty("--nol-menu-item-height", "0.25rem");
    const heightOf = (value: string): number => {
      const probe = document.createElement("div");
      probe.style.height = value;
      list.append(probe);
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    };
    const style = getComputedStyle(list);
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const row = heightOf("var(--nol-menu-item-height)") + heightOf("var(--nol-row-gap)");
    const frame = 2 * (Number.parseFloat(style.paddingTop) + Number.parseFloat(style.borderTopWidth));

    expect(heightOf("var(--nol-row-gap)") / rem).toBeCloseTo(0.125, 3);
    expect(20 * row + frame).toBeLessThan(innerHeight * 0.6);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(Math.abs(list.getBoundingClientRect().height - (20 * row + frame)) / rem).toBeLessThan(0.01);
  });

  it("leaves an overflowing row where the person scrolled it when a background tab closes by its close button, with the focus outside the row or on the active tab", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    const scroller = find(group(0), ".nol-tab-group-scroller");
    const closeFirstAsync = async (): Promise<number> => {
      scroller.scrollLeft = 0;
      tab(0, 0).querySelector<HTMLElement>(".nol-tab-close")?.click();
      update();
      await fixture.whenStable();
      update();
      return scroller.scrollLeft;
    };

    const outside = await closeFirstAsync();
    tabs(0).at(-1)?.focus();
    const inside = await closeFirstAsync();

    expect([outside, inside, tabs(0).length]).toEqual([0, 0, 10]);
    expect(document.activeElement).toBe(tabs(0).at(-1));
  });

  it("pins the actions at the strip's end and gives the tabs their width, so a tab is never wider than the room before them", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    const scroller = group(0).querySelector<HTMLElement>(".nol-tab-group-scroller") ?? host;
    const actions = group(0).querySelector<HTMLElement>(".nol-tab-group-actions") ?? host;

    expect(getComputedStyle(actions).position).toBe("sticky");
    expect(scroller.style.getPropertyValue("--nol-tab-group-actions-width")).toBe(`${actions.getBoundingClientRect().width}px`);
  });

  it("restores its maximized dock on an Escape from inside that nothing there handled, and keeps it maximized on one a view handled, with a modifier or while composing", async () => {
    await renderAsync();
    const body = (): HTMLElement => DomFixture.oneOf(group(1), ".nol-tab-group-body", HTMLElement);
    const press = (init: KeyboardEventInit): boolean => {
      const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init });
      body().dispatchEvent(event);
      update();
      return event.defaultPrevented;
    };
    const handle = (event: KeyboardEvent): void => event.preventDefault();
    layout.toggleMaximized(DockSide.Left);
    update();

    body().addEventListener("keydown", handle);
    const handled = [press({}), layout.layout().maximizedSide];
    body().removeEventListener("keydown", handle);
    const kept = [press({ shiftKey: true }), press({ ctrlKey: true }), press({ isComposing: true }), layout.layout().maximizedSide];
    const restored = [press({}), layout.layout().maximizedSide];
    const after = [press({}), layout.layout().maximizedSide];

    expect([handled, kept, restored, after]).toEqual([[true, DockSide.Left], [false, false, false, DockSide.Left], [true, null], [false, null]]);
  });

  it("folds the maximize button into the overflow list of a narrow dock, whose item maximizes the dock", async () => {
    await renderAsync(prepared.resizeDock(DockSide.Left, 10));
    update();
    await vi.waitFor(() => expect(group(1).querySelector(".nol-tab-group-overflow")).not.toBeNull());
    update();
    await fixture.whenStable();
    expect(group(1).querySelector(".nol-tab-group-maximize")).toBeNull();
    DomFixture.oneOf(group(1), ".nol-tab-group-overflow", HTMLButtonElement).click();
    update();
    await fixture.whenStable();
    const item = document.querySelector<HTMLButtonElement>(".cdk-overlay-container .nol-tab-group-overflow-maximize");
    expect([item?.querySelector(".nol-menu-item-label")?.textContent, item?.querySelector(".nol-menu-item-icon")?.textContent?.trim()]).toEqual(["Maximize the left dock", "crop_square"]);

    item?.click();
    update();
    await fixture.whenStable();

    expect(layout.layout().maximizedSide).toBe(DockSide.Left);
  });

  it("closes every tab of the group from the overflow list's Close all", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    group(0).querySelector<HTMLButtonElement>(".nol-tab-group-overflow")?.click();
    update();
    await fixture.whenStable();
    const closeAll = document.querySelector<HTMLButtonElement>(".cdk-overlay-container .nol-tab-group-overflow-close-all");
    expect(closeAll?.querySelector(".nol-menu-item-label")?.textContent).toBe("Close all");

    closeAll?.click();
    update();
    await fixture.whenStable();

    expect(layout.layout().documents.tabs).toEqual([]);
    expect(document.querySelector(".cdk-overlay-container nol-menu")).toBeNull();
  });

  it("moves focus to the current group's active tab when the overflow list's Close all closes the group", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    const split = prepared.splitGroup(LayoutFixture.todo, prepared.documents.id, PanelEdge.Right);
    await renderAsync(many.reduce((current, t) => current.openDocument(t, false, LayoutFixture.todo), split), 60);
    update();
    await fixture.whenStable();
    update();
    const closing = layout.layout().groupOf(LayoutFixture.todo)?.id ?? -1;
    tab(closing, 0).focus();
    group(closing).querySelector<HTMLButtonElement>(".nol-tab-group-overflow")?.click();
    update();
    await fixture.whenStable();

    document.querySelector<HTMLButtonElement>(".cdk-overlay-container .nol-tab-group-overflow-close-all")?.click();
    update();
    await fixture.whenStable();

    expect(layout.layout().group(closing)).toBeNull();
    expect(document.activeElement?.getAttribute("data-tab-key")).toBe(LayoutFixture.plan.key);
    expect(layout.currentGroup().active?.key).toBe(LayoutFixture.plan.key);
  });

  it("gives the page of the current group's active tab the element it last focused when the overflow list's Close all closes the group", async () => {
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    const split = prepared.splitGroup(LayoutFixture.todo, prepared.documents.id, PanelEdge.Right);
    await renderAsync(many.reduce((current, t) => current.openDocument(t, false, LayoutFixture.todo), split), 60);
    update();
    await fixture.whenStable();
    update();
    const plan = PageFocusFixture.note(LayoutFixture.plan);
    try {
      const closing = layout.layout().groupOf(LayoutFixture.todo)?.id ?? -1;
      tab(closing, 0).focus();
      group(closing).querySelector<HTMLButtonElement>(".nol-tab-group-overflow")?.click();
      update();
      await fixture.whenStable();

      document.querySelector<HTMLButtonElement>(".cdk-overlay-container .nol-tab-group-overflow-close-all")?.click();
      update();
      await fixture.whenStable();

      expect(document.activeElement).toBe(plan.field);
    }
    finally {
      plan.remove();
    }
  });

  it("reports that its tabs overflow, opens its overflow list on request with the first row focused, and stops reporting once gone", async () => {
    const strips = TestBed.inject(TabStripService);
    const many = Array.from({ length: 12 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    await fixture.whenStable();
    update();
    expect([strips.isOverflowing(0), strips.isOverflowing(1)]).toEqual([true, false]);

    strips.showList(0);
    update();
    await fixture.whenStable();

    expect(document.querySelector(".cdk-overlay-container .nol-tab-group-overflow-menu")).not.toBeNull();
    expect(document.activeElement?.classList.contains("nol-tab-group-overflow-actions")).toBe(true);
    expect(strips.takeListRequest(0)).toBe(false);
    fixture.destroy();
    expect(strips.isOverflowing(0)).toBe(false);
  });

  it("drops the overflow list, the scroll and the thumb once the group is wide enough", async () => {
    const many = Array.from({ length: 6 }, (_, index) => new DocumentTab("notes.note", `note ${index}`));
    await renderAsync(many.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)), 60);
    update();
    expect(group(0).querySelector(".nol-tab-group-overflow")).not.toBeNull();
    await vi.waitFor(() => expect(find(group(0), ".nol-tab-group-thumb").hidden).toBe(false));

    layout.setViewport(240, 60);
    update();
    await fixture.whenStable();
    update();

    expect(group(0).querySelector(".nol-tab-group-overflow")).toBeNull();
    await vi.waitFor(() => expect(find(group(0), ".nol-tab-group-thumb").hidden).toBe(true));
    const scroller = find(group(0), ".nol-tab-group-scroller");
    expect([tabs(0).length, scroller.scrollWidth <= scroller.clientWidth, scroller.scrollLeft]).toEqual([many.length, true, 0]);
    expect(tabs(0).filter(t => !isWhole(t))).toEqual([]);
  });

  describe("accent edge", () => {
    const transparent = "rgba(0, 0, 0, 0)";

    function groupOfTodo(): number {
      return layout.layout().groupOf(LayoutFixture.todo)?.id ?? Number.NaN;
    }

    function showEdge(tab: Tab, sides: readonly AccentEdgeSide[], reach: AccentEdgeReach = AccentEdgeReach.Card): () => void {
      layout.activate(LayoutFixture.todo);
      const release = TestBed.inject(AccentEdgeService).show(tab, sides, reach);
      update();
      return release;
    }

    function colorOf(value: string): string {
      const probe = document.createElement("span");
      probe.style.setProperty("forced-color-adjust", "none");
      probe.style.color = value;
      group(groupOfTodo()).append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }

    function edgeLook(): readonly (number | string)[] {
      const edge = find(group(groupOfTodo()), ":scope > .nol-tab-group-accent");
      const card = find(group(groupOfTodo()), ":scope > .nol-tab-group-card");
      const box = edge.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      const style = getComputedStyle(edge);
      const cardStyle = getComputedStyle(card);
      return [box.left - cardBox.left, box.top - cardBox.top, box.right - cardBox.right, box.bottom - cardBox.bottom,
        style.borderTopLeftRadius === cardStyle.borderTopLeftRadius && style.borderBottomRightRadius === cardStyle.borderBottomRightRadius ? "card corners" : style.borderTopLeftRadius,
        style.borderTopWidth === cardStyle.borderTopWidth && style.borderLeftWidth === cardStyle.borderLeftWidth ? "card width" : style.borderTopWidth,
        style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor, style.pointerEvents, style.zIndex, cardStyle.isolation];
    }

    for (const theme of AppearanceFixture.themes)
      for (const mode of AppearanceFixture.modes)
        it(`draws the edge a tab asks for over the card's border, with its box, corners and width, in the accent colour on the asked sides only, and takes it away when released, with the ${theme.id} theme in ${mode} mode`, async () => {
          AppearanceFixture.apply(theme, mode);
          try {
            await renderAsync();
            const release = showEdge(LayoutFixture.todo, [AccentEdgeSide.Top, AccentEdgeSide.Start]);
            const accent = colorOf("var(--nol-accent)");

            expect(accent).not.toBe(transparent);
            expect(edgeLook()).toEqual([0, 0, 0, 0, "card corners", "card width", accent, transparent, transparent, accent, "none", "1", "isolate"]);
            release();
            update();
            expect(group(groupOfTodo()).querySelector(".nol-tab-group-accent")).toBeNull();
          }
          finally {
            AppearanceFixture.reset();
          }
        });

    function lengthOf(value: string): string {
      const probe = document.createElement("span");
      probe.style.borderTopLeftRadius = value;
      group(groupOfTodo()).append(probe);
      const length = getComputedStyle(probe).borderTopLeftRadius;
      probe.remove();
      return length;
    }

    function contentEdgeLook(): readonly (number | string)[] {
      const edge = find(group(groupOfTodo()), ":scope > .nol-tab-group-accent");
      const card = find(group(groupOfTodo()), ":scope > .nol-tab-group-card");
      const body = find(card, ".nol-tab-group-body");
      const box = edge.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      const bodyBox = body.getBoundingClientRect();
      const style = getComputedStyle(edge);
      const cardStyle = getComputedStyle(card);
      return [box.left - cardBox.left, box.top - bodyBox.top, box.right - cardBox.right, box.bottom - cardBox.bottom,
        style.borderTopLeftRadius, style.borderTopRightRadius,
        style.borderBottomLeftRadius === cardStyle.borderBottomLeftRadius && style.borderBottomRightRadius === cardStyle.borderBottomRightRadius ? "card corners" : style.borderBottomLeftRadius,
        style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor];
    }

    for (const theme of AppearanceFixture.themes)
      for (const mode of AppearanceFixture.modes)
        it(`starts the sides at the content's top below the tab row, with its top corners rounded at the small radius, when the tab asks for the content's reach, with the ${theme.id} theme in ${mode} mode`, async () => {
          AppearanceFixture.apply(theme, mode);
          try {
            await renderAsync();
            showEdge(LayoutFixture.todo, [AccentEdgeSide.Top, AccentEdgeSide.End, AccentEdgeSide.Bottom, AccentEdgeSide.Start], AccentEdgeReach.Content);
            const accent = colorOf("var(--nol-accent)");
            const card = find(group(groupOfTodo()), ":scope > .nol-tab-group-card");
            const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
            const tabRow = (find(card, ".nol-tab-group-body").getBoundingClientRect().top - card.getBoundingClientRect().top) / rem;

            const small = lengthOf("var(--nol-radius-small)");

            expect(tabRow).toBeGreaterThan(1);
            expect(Number.parseFloat(small)).toBeGreaterThan(0);
            expect(contentEdgeLook()).toEqual([0, 0, 0, 0, small, small, "card corners", accent, accent, accent, accent]);
          }
          finally {
            AppearanceFixture.reset();
          }
        });

    for (const theme of AppearanceFixture.themes)
      for (const mode of AppearanceFixture.modes)
        it(`carries the start and end sides around the content's rounded top corners and clips the top between them, with no top side, with the ${theme.id} theme in ${mode} mode`, async () => {
          AppearanceFixture.apply(theme, mode);
          try {
            await renderAsync();
            showEdge(LayoutFixture.todo, [AccentEdgeSide.Start, AccentEdgeSide.End, AccentEdgeSide.Bottom], AccentEdgeReach.Content);
            const accent = colorOf("var(--nol-accent)");
            const small = lengthOf("var(--nol-radius-small)");

            expect(Number.parseFloat(small)).toBeGreaterThan(0);
            expect(contentEdgeLook()).toEqual([0, 0, 0, 0, small, small, "card corners", accent, accent, accent, accent]);
            expect(getComputedStyle(find(group(groupOfTodo()), ":scope > .nol-tab-group-accent")).clipPath).not.toBe("none");
          }
          finally {
            AppearanceFixture.reset();
          }
        });

    for (const theme of AppearanceFixture.themes)
      for (const mode of AppearanceFixture.modes)
        it(`paints each side up its corner's whole curve to the content's top, a small radius in from the side, and nothing past it, with the ${theme.id} theme in ${mode} mode`, async () => {
          AppearanceFixture.apply(theme, mode);
          try {
            await renderAsync();
            showEdge(LayoutFixture.todo, [AccentEdgeSide.Start, AccentEdgeSide.End, AccentEdgeSide.Bottom], AccentEdgeReach.Content);
            const edge = find(group(groupOfTodo()), ":scope > .nol-tab-group-accent");
            const box = edge.getBoundingClientRect();
            const radius = Number.parseFloat(lengthOf("var(--nol-radius-small)"));
            const pixels = await PaintedPixelsFixture.captureAsync(edge);
            const side = pixels.at(0.5, box.height / 2);
            const clear = pixels.at(box.width / 2, 0.5);
            const isPainted = (x: number, y: number): boolean =>
              PaintedPixelsFixture.distance(pixels.at(x, y), side) < PaintedPixelsFixture.distance(pixels.at(x, y), clear);

            expect(PaintedPixelsFixture.distance(side, clear)).toBeGreaterThan(32);
            expect([isPainted(radius - 0.5, 0.5), isPainted(box.width - radius + 0.5, 0.5)]).toEqual([true, true]);
            expect([isPainted(radius + 1.5, 0.5), isPainted(box.width - radius - 1.5, 0.5)]).toEqual([false, false]);
            expect([isPainted(0.5, radius + 0.5), isPainted(box.width - 0.5, radius + 0.5)]).toEqual([true, true]);
          }
          finally {
            AppearanceFixture.reset();
          }
        });

    it("cuts off the top corner of a side it doesn't draw, so only the drawn side's curve shows", async () => {
      await renderAsync();
      showEdge(LayoutFixture.todo, [AccentEdgeSide.Start, AccentEdgeSide.Bottom], AccentEdgeReach.Content);
      const edge = find(group(groupOfTodo()), ":scope > .nol-tab-group-accent");
      const box = edge.getBoundingClientRect();
      const radius = Number.parseFloat(lengthOf("var(--nol-radius-small)"));
      const pixels = await PaintedPixelsFixture.captureAsync(edge);
      const side = pixels.at(0.5, box.height / 2);
      const clear = pixels.at(box.width / 2, 0.5);
      const isPainted = (x: number, y: number): boolean =>
        PaintedPixelsFixture.distance(pixels.at(x, y), side) < PaintedPixelsFixture.distance(pixels.at(x, y), clear);

      expect([isPainted(radius - 0.5, 0.5), isPainted(box.width - radius + 0.5, 0.5), isPainted(box.width - 0.5, radius + 0.5)]).toEqual([true, false, false]);
    });

    it("goes back to the card's top and its rounded corners when a later ask for the tab names the card's reach", async () => {
      await renderAsync();
      showEdge(LayoutFixture.todo, [AccentEdgeSide.Start], AccentEdgeReach.Content);
      expect(contentEdgeLook()[1]).toBe(0);
      showEdge(LayoutFixture.todo, [AccentEdgeSide.Start]);

      expect(edgeLook().slice(0, 5)).toEqual([0, 0, 0, 0, "card corners"]);
      expect(find(group(groupOfTodo()), ":scope > .nol-tab-group-accent").hasAttribute("data-accent-reach")).toBe(false);
    });

    for (const theme of AppearanceFixture.themes)
      it(`draws the edge in the system's highlight colour under forced colors, with the ${theme.id} theme`, async () => {
        AppearanceFixture.apply(theme);
        await emulateForcedColorsAsync("active");
        try {
          await renderAsync();
          showEdge(LayoutFixture.todo, [AccentEdgeSide.End, AccentEdgeSide.Bottom]);
          const highlight = colorOf("Highlight");

          expect(edgeLook()).toEqual([0, 0, 0, 0, "card corners", "card width", transparent, highlight, highlight, transparent, "none", "1", "isolate"]);
        }
        finally {
          await emulateForcedColorsAsync("none");
          AppearanceFixture.reset();
        }
      });

    const sideCases: readonly SideCase[] = [
      new SideCase("the top side", [AccentEdgeSide.Top], [true, false, false, false]),
      new SideCase("the end side", [AccentEdgeSide.End], [false, true, false, false]),
      new SideCase("the bottom side", [AccentEdgeSide.Bottom], [false, false, true, false]),
      new SideCase("the start side", [AccentEdgeSide.Start], [false, false, false, true]),
      new SideCase("all four sides", [AccentEdgeSide.Top, AccentEdgeSide.End, AccentEdgeSide.Bottom, AccentEdgeSide.Start], [true, true, true, true])
    ];

    for (const sideCase of sideCases)
      it(`draws ${sideCase.name} alone in the accent colour, over the card's border in a layer above the card's content`, async () => {
        await renderAsync();
        showEdge(LayoutFixture.todo, sideCase.sides);
        const accent = colorOf("var(--nol-accent)");

        expect(edgeLook()).toEqual([0, 0, 0, 0, "card corners", "card width", ...sideCase.drawn.map(t => t ? accent : transparent), "none", "1", "isolate"]);
      });

    it("puts the Start side at the right and the End side at the left in a right-to-left window", async () => {
      document.documentElement.setAttribute("dir", "rtl");
      await renderAsync();
      showEdge(LayoutFixture.todo, [AccentEdgeSide.Start]);
      const accent = colorOf("var(--nol-accent)");

      expect(edgeLook().slice(6, 10)).toEqual([transparent, accent, transparent, transparent]);
    });

    it("draws no edge on a group whose shown tab didn't ask, nor on another group", async () => {
      await renderAsync();
      showEdge(LayoutFixture.plan, [AccentEdgeSide.Top]);

      expect(host.querySelectorAll(".nol-tab-group-accent").length).toBe(0);
      showEdge(LayoutFixture.todo, [AccentEdgeSide.Top]);
      expect([...host.querySelectorAll("nol-tab-group")].map(t => t.querySelectorAll(":scope > .nol-tab-group-accent").length))
        .toEqual([...host.querySelectorAll("nol-tab-group")].map(t => t === group(groupOfTodo()) ? 1 : 0));
    });
  });
});
