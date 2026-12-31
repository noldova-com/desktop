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

import { SettingEntry, SettingsSnapshot } from "@noldova/desktop.protocol";
import { AppearanceService, DefaultTheme, ModePreference, ThemeMode, Typography } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { WindowComponent } from "../../../../src/app/components/window/window.component";
import { ContentPadding } from "../../../../src/app/enums/content-padding";
import { DockSide } from "../../../../src/app/enums/dock-side";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { ContributionMatch } from "../../../../src/app/models/contribution-match";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../../src/app/models/layout/view-type";
import { ShellViews } from "../../../../src/app/models/shell-views";
import { AutoHideService } from "../../../../src/app/services/auto-hide.service";
import { CommandService } from "../../../../src/app/services/command.service";
import { DockSlideService } from "../../../../src/app/services/dock-slide.service";
import type { LayoutService } from "../../../../src/app/services/layout.service";
import { OpenPanesService } from "../../../../src/app/services/open-panes.service";
import { SettingsService } from "../../../../src/app/services/settings.service";
import { TabRenameService } from "../../../../src/app/services/tab-rename.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { Resources } from "../../../../src/resources";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { MediaFeature } from "../../../fixtures/media-feature";
import { MediaFixture } from "../../../fixtures/media.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../../fixtures/settings.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<input />"
})
class TestPageComponent {
}

describe("A dock with Auto-hide", () => {
  const { tabsSide } = SettingsFixture;
  const files = new ViewTab("files.tree");
  const search = new ViewTab("files.search");
  const terminal = new ViewTab("terminal.shell");
  const views = new Map([[DockSide.Left, files], [DockSide.Right, search], [DockSide.Bottom, terminal]]);
  const sides = [DockSide.Left, DockSide.Right, DockSide.Bottom];
  const registry = new ViewRegistry([new ViewType("desktop.tabs", DockSide.Left, false), new ViewType("files.tree", DockSide.Left, false), new ViewType("files.search", DockSide.Right, false),
    new ViewType("terminal.shell", DockSide.Bottom, false)], ["notes.note", "browser.page"], new Map(), new Set(["notes.note"]), new Map(), new Set(), new Set(), [], new Set(), new Set(["browser.page"]));
  let bridge: PreloadBridgeFixture;
  let fixture: ComponentFixture<WindowComponent>;
  let layout: LayoutService;
  let root: HTMLElement;
  let errors: unknown[];

  beforeEach(() => {
    errors = [];
  });

  afterEach(async () => {
    vi.useRealTimers();
    await MediaFixture.emulateAsync([]);
    AppearanceFixture.reset();
    PreloadBridgeFixture.remove();
    document.querySelector(".cdk-overlay-container")?.replaceChildren();
    expect(errors).toEqual([]);
  });

  function note(index: number): DocumentTab {
    return new DocumentTab("notes.note", `note ${index}`);
  }

  function notes(count: number): Layout {
    return Array.from({ length: count }, (_, index) => note(index)).reduce((current, t) => current.openDocument(t), Layout.createDefault(registry));
  }

  function closed(...hidden: readonly DockSide[]): Layout {
    const opened = [...views].reduce((current, [side, view]) => current.openView(view, registry, true, side), notes(1));
    return hidden.reduce((current, t) => current.toggleDock(t).toggleAutoHide(t), opened);
  }

  function listed(count: number, side: DockSide = DockSide.Left): Layout {
    return notes(count).openView(ShellViews.tabsTab, registry, true, side).resizeDock(side, 20).toggleDock(side).toggleAutoHide(side);
  }

  async function renderAsync(initial: Layout, tabStyle: string = "panel", mode: ThemeMode = ThemeMode.Light): Promise<void> {
    bridge = PreloadBridgeFixture.install("win32");
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([tabsSide], [new SettingEntry(tabsSide.name, "Panel", true)]).toJson() });
    const parts = new WindowPartHostFixture();
    parts.contributions.set(ShellViews.tabsTab.key, new ContributionMatch(ShellViews.tabs.loadComponent, null, ContentPadding.None));
    for (const tab of initial.groups.flatMap(t => t.tabs).filter(t => !t.equals(ShellViews.tabsTab)))
      parts.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.None));
    TestBed.configureTestingModule({
      providers: [
        { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle, panelActions: tabStyle === "panel", leftDock: false, navigation: false } },
        { provide: BuildTokens.statusBar, useValue: false },
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        { provide: WindowPartHostService, useValue: parts }
      ]
    });
    AppearanceFixture.apply(DefaultTheme.theme, mode);
    const appearance = TestBed.inject(AppearanceService);
    appearance.setTheme(DefaultTheme.theme);
    appearance.setModePreference(mode === ThemeMode.Light ? ModePreference.Light : ModePreference.Dark);
    appearance.setTypography(new Typography());
    await TestBed.inject(SettingsService).loadAsync();
    layout = await LayoutServiceFixture.prepareAsync(registry, initial);
    fixture = TestBed.createComponent(WindowComponent);
    root = DomFixture.host(fixture);
    root.style.width = "1200px";
    root.style.height = "700px";
    await settleAsync();
  }

  async function drawAsync(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  }

  function slides(): Animation[] {
    return DomFixture.all(root, "[data-over]").flatMap(t => [t, ...t.children]).flatMap(t => t.getAnimations()).filter(t => !(t instanceof CSSTransition));
  }

  async function settleAsync(): Promise<void> {
    for (let round = 0; round < 4; round++) {
      await drawAsync();
      for (const slide of slides())
        slide.finish();
    }
  }

  function groupSelector(side: DockSide): string {
    return `nol-tab-group[data-side="${side}"]`;
  }

  function icon(side: DockSide): HTMLElement {
    return DomFixture.one(root, `nol-dock[data-side="${side}"] .nol-dock-strip-view`);
  }

  async function clickAsync(element: HTMLElement): Promise<void> {
    press(element);
    element.click();
    await settleAsync();
  }

  function press(element: Element): void {
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
  }

  function isOpen(side: DockSide): boolean {
    return DomFixture.maybe(root, `${groupSelector(side)}[data-over]`) !== null;
  }

  function documentsBox(): string {
    return JSON.stringify([".nol-dock-strip", `nol-tab-group:not([data-side])`].map(t => DomFixture.all(root, t).map(u => u.getBoundingClientRect())));
  }

  function topAt(box: DOMRect): Element | null {
    return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  }

  function pointer(type: string, element: Element, buttons: number = 0, pointerType: string = "mouse"): void {
    element.dispatchEvent(new PointerEvent(type, { bubbles: type === "pointermove" || type === "pointerdown", buttons, pointerType }));
  }

  function linesOf(target: HTMLElement): readonly string[] {
    const style = getComputedStyle(target);
    return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
  }

  function tabBoxes(): DOMRect[] {
    return DomFixture.all(root, "nol-tab-list nol-tab").map(t => t.getBoundingClientRect());
  }

  function advance(milliseconds: number): void {
    vi.advanceTimersByTime(milliseconds);
  }

  function useTimers(): void {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  }

  it.each(sides)("opens over the documents from its strip and closes on a second click, changing no other place or size: %s", async side => {
    await renderAsync(closed(...sides));
    const before = documentsBox();
    const strip = DomFixture.one(root, `nol-dock[data-side="${side}"] .nol-dock-strip`).getBoundingClientRect();
    const documents = DomFixture.one(root, "nol-tab-group:not([data-side])").getBoundingClientRect();
    await clickAsync(icon(side));
    const opened = DomFixture.one(root, groupSelector(side)).getBoundingClientRect();
    const during = documentsBox();
    const over = topAt(opened)?.closest(groupSelector(side));
    const isFocused = document.activeElement?.closest(groupSelector(side));
    await clickAsync(icon(side));

    expect([during, documentsBox()]).toEqual([before, before]);
    expect([over, isFocused].map(t => t?.matches(groupSelector(side)))).toEqual([true, true]);
    expect(isOpen(side)).toBe(false);
    expect(opened.left < documents.right && opened.right > documents.left && opened.top < documents.bottom && opened.bottom > documents.top).toBe(true);
    if (side === DockSide.Left)
      expect(opened.left).toBeGreaterThanOrEqual(strip.right);
    else if (side === DockSide.Right)
      expect(opened.right).toBeLessThanOrEqual(strip.left);
    else
      expect(opened.bottom).toBeLessThanOrEqual(strip.top);
  });

  it("closes on a press or the focus outside, on a press in a web page, and on Escape, and stays for a press inside or in a menu", async () => {
    await renderAsync(closed(DockSide.Left));
    const documents = DomFixture.one(root, "nol-tab-group:not([data-side])");
    const openAsync = async (): Promise<void> => {
      await clickAsync(icon(DockSide.Left));
      expect(isOpen(DockSide.Left)).toBe(true);
    };
    const readAsync = async (act: () => void): Promise<boolean> => {
      await openAsync();
      act();
      await settleAsync();
      const read = isOpen(DockSide.Left);
      if (read)
        await clickAsync(icon(DockSide.Left));
      return read;
    };
    const overlay = document.body.appendChild(document.createElement("div"));
    overlay.className = "cdk-overlay-container";
    const inside = (): Element => DomFixture.one(root, `${groupSelector(DockSide.Left)} input`);
    const key = (init: KeyboardEventInit): void => {
      inside().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    };

    const read = [
      await readAsync(() => press(documents)),
      await readAsync(() => {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
        DomFixture.one(documents, "input").focus();
      }),
      await readAsync(() => TestBed.inject(OpenPanesService).noteOutsidePress(documents)),
      await readAsync(() => key({ key: "Escape" })),
      await readAsync(() => key({ key: "Escape", shiftKey: true })),
      await readAsync(() => press(inside())),
      await readAsync(() => press(overlay)),
      await readAsync(() => window.document.dispatchEvent(new PointerEvent("pointerdown")))
    ];
    documents.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    overlay.remove();

    expect(read).toEqual([false, false, false, false, true, true, true, true]);
  });

  it("stays when the app moves the focus before the person did anything, and closes once they did", async () => {
    await renderAsync(closed(DockSide.Left));
    layout.openView(files);
    await settleAsync();
    DomFixture.one(root, "nol-tab-group:not([data-side]) input").focus();
    await settleAsync();
    const before = isOpen(DockSide.Left);
    DomFixture.one(root, `${groupSelector(DockSide.Left)} input`).focus();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    DomFixture.one(root, "nol-tab-group:not([data-side]) input").focus();
    await settleAsync();

    expect([before, isOpen(DockSide.Left)]).toEqual([true, false]);
  });

  it("gives the focus back to where it was when it closes", async () => {
    await renderAsync(closed(DockSide.Left));
    const field = DomFixture.one(root, "nol-tab-group:not([data-side]) input");
    field.focus();
    await TestBed.inject(CommandService).runAsync(Resources.toggleDockCommands[DockSide.Left]);
    await settleAsync();
    const entered = document.activeElement?.closest(groupSelector(DockSide.Left));
    await TestBed.inject(CommandService).runAsync(Resources.toggleDockCommands[DockSide.Left]);
    await settleAsync();

    expect(entered?.matches(groupSelector(DockSide.Left))).toBe(true);
    expect([isOpen(DockSide.Left), document.activeElement]).toEqual([false, field]);
  });

  it("slides its parts out and in, stays open when it is opened again on its way in, and takes no press on its way", async () => {
    await renderAsync(closed(DockSide.Left));
    icon(DockSide.Left).click();
    await drawAsync();
    const opening = slides().length;
    await settleAsync();
    icon(DockSide.Left).click();
    await drawAsync();
    const leaving = [slides().length, isOpen(DockSide.Left), DomFixture.one(root, groupSelector(DockSide.Left)).inert];
    icon(DockSide.Left).click();
    await settleAsync();

    expect([opening, leaving]).toEqual([2, [2, true, true]]);
    expect([isOpen(DockSide.Left), DomFixture.one(root, groupSelector(DockSide.Left)).inert]).toEqual([true, false]);
  });

  it("stays open when one of its views is shown while it slides in", async () => {
    await renderAsync(closed(DockSide.Left));
    await clickAsync(icon(DockSide.Left));
    icon(DockSide.Left).click();
    await drawAsync();
    const isLeaving = DomFixture.one(root, groupSelector(DockSide.Left)).inert;
    layout.activate(files);
    await settleAsync();

    expect([isLeaving, isOpen(DockSide.Left), DomFixture.one(root, groupSelector(DockSide.Left)).inert]).toEqual([true, true, false]);
  });

  it("closes alone when another one is opened, whose slide goes on, and only at the end of its own slide", async () => {
    await renderAsync(closed(DockSide.Left, DockSide.Right));
    await clickAsync(icon(DockSide.Left));
    TestBed.inject(AutoHideService).finish(DockSide.Left);
    await drawAsync();
    const isKept = isOpen(DockSide.Left);
    press(icon(DockSide.Right));
    icon(DockSide.Right).click();
    await drawAsync();
    const both = [DockSide.Left, DockSide.Right].map(isOpen);
    const slide = DomFixture.one(root, `${groupSelector(DockSide.Right)}[data-over]`).children[0]?.getAnimations()[0];
    for (const leaving of DomFixture.all(root, `[data-over="${DockSide.Left}"]`).flatMap(t => [t, ...t.children]).flatMap(t => t.getAnimations()))
      leaving.finish();
    await drawAsync();
    await drawAsync();
    const after = [isOpen(DockSide.Left), isOpen(DockSide.Right), slide?.playState];
    await settleAsync();

    expect([isKept, both, after]).toEqual([true, [true, true], [false, true, "running"]]);
    expect(isOpen(DockSide.Right)).toBe(true);
  });

  it("stays open as an ordinary dock when Auto-hide is turned off while it slides in, and takes presses once it is on again", async () => {
    await renderAsync(closed(DockSide.Left));
    await clickAsync(icon(DockSide.Left));
    icon(DockSide.Left).click();
    await drawAsync();
    const autoHide = TestBed.inject(AutoHideService);
    const isLeaving = autoHide.leaving() === DockSide.Left;
    layout.toggleAutoHide(DockSide.Left);
    autoHide.finish(DockSide.Left);
    await settleAsync();
    const docked = [isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).isExpanded];
    layout.toggleAutoHide(DockSide.Left);
    await settleAsync();

    expect([isLeaving, docked]).toEqual([true, [false, true]]);
    expect([isOpen(DockSide.Left), DomFixture.one(root, groupSelector(DockSide.Left)).inert]).toEqual([true, false]);
  });

  it("forgets that it was sliding in once Auto-hide is turned off", async () => {
    await renderAsync(closed(DockSide.Left));
    await clickAsync(icon(DockSide.Left));
    icon(DockSide.Left).click();
    await drawAsync();
    layout.toggleAutoHide(DockSide.Left);
    await settleAsync();

    expect(TestBed.inject(AutoHideService).leaving()).toBeNull();
  });

  it("reports a failure at the end of its slide", async () => {
    await renderAsync(closed(DockSide.Left));
    const failure = new Error("The dock could not close.");
    const slide = TestBed.inject(DockSlideService);
    slide.follow(DockSide.Right, true, false, () => undefined);
    slide.follow(DockSide.Right, true, true, () => {
      throw failure;
    });

    await vi.waitFor(() => expect(errors.splice(0)).toEqual([failure]));
  });

  it.each(sides)("comes from its own edge: %s", async side => {
    await renderAsync(closed(...sides));
    icon(side).click();
    await drawAsync();
    const frames = slides().map(t => t.effect).filter(t => t instanceof KeyframeEffect).map(t => String(t.getKeyframes()[0]?.["transform"]));
    const expected = { [DockSide.Left]: /^translate\(-\d.*px, 0px\)$/, [DockSide.Right]: /^translate\([1-9].*px, 0px\)$/, [DockSide.Bottom]: /^translate\(0px, [1-9].*px\)$/ };

    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames)
      expect(frame).toMatch(expected[side]);
  });

  it.each(sides)("moves finished layers alone, so nothing is painted in its way or at its end: %s", async side => {
    await renderAsync(closed(...sides));
    icon(side).click();
    await drawAsync();
    const moved = slides().map(t => t.effect).filter(t => t instanceof KeyframeEffect);
    const changed = new Set(moved.flatMap(t => t.getKeyframes()).flatMap(t => Object.keys(t)));
    await settleAsync();

    expect([...changed].sort()).toEqual(["composite", "computedOffset", "easing", "offset", "transform"]);
    expect(moved.map(t => t.target instanceof Element && getComputedStyle(t.target).willChange)).toEqual(moved.map(() => "transform"));
  });

  it.each([DockSide.Left, DockSide.Right])("uncovers the browser's tabs from their strip without moving them: %s", async side => {
    await renderAsync(listed(3, side), "browser");
    const strip = DomFixture.one(root, `nol-dock[data-side="${side}"] .nol-dock-strip`).getBoundingClientRect();
    layout.toggleDock(side);
    await drawAsync();
    const read = (time: number): readonly number[] => {
      for (const slide of slides()) {
        slide.pause();
        slide.currentTime = time;
      }
      const [ground, group] = [".nol-dock-over-ground", `${groupSelector(side)}[data-over]`].map(t => DomFixture.one(root, t).getBoundingClientRect());
      const row = DomFixture.one(root, `${groupSelector(side)} nol-tab-list nol-tab`).getBoundingClientRect();
      return [ground, group].map(t => side === DockSide.Left ? t?.right ?? 0 : t?.left ?? 0).concat(row.left);
    };
    const [start, middle] = [read(0), read(Resources.dockSlideDuration / 2)];
    await settleAsync();
    const end = read(0);

    const edge = side === DockSide.Left ? strip.right : strip.left;
    const outward = side === DockSide.Left ? 1 : -1;
    expect(start.slice(0, 2)).toEqual([expect.closeTo(edge, 0), expect.closeTo(edge, 0)]);
    expect([start[2], middle[2]]).toEqual([expect.closeTo(end[2] ?? 0, 1), expect.closeTo(end[2] ?? 0, 1)]);
    expect(((middle[0] ?? 0) - (start[0] ?? 0)) * outward).toBeGreaterThan(20);
    expect(((end[0] ?? 0) - (middle[0] ?? 0)) * outward).toBeGreaterThan(5);
    expect(middle[1]).toBeCloseTo(middle[0] ?? 0, 0);
  });

  it("opens and closes at once for a person who asks for less motion", async () => {
    await MediaFixture.emulateAsync([new MediaFeature("prefers-reduced-motion", "reduce")]);
    await renderAsync(closed(DockSide.Left));
    icon(DockSide.Left).click();
    await drawAsync();
    const opened = [slides().length, isOpen(DockSide.Left)];
    icon(DockSide.Left).click();
    await drawAsync();
    await drawAsync();

    expect([opened, isOpen(DockSide.Left)]).toEqual([[0, true], false]);
  });

  it("keeps the size its edge is dragged to, moves nothing else, and opens with it again", async () => {
    await renderAsync(closed(DockSide.Left));
    const before = documentsBox();
    await clickAsync(icon(DockSide.Left));
    const width = DomFixture.one(root, groupSelector(DockSide.Left)).getBoundingClientRect().width;
    const sash = DomFixture.one(root, "nol-sash[data-over]");
    for (let index = 0; index < 4; index++)
      sash.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    await settleAsync();
    const wider = DomFixture.one(root, groupSelector(DockSide.Left)).getBoundingClientRect().width;
    const during = documentsBox();
    await clickAsync(icon(DockSide.Left));
    await clickAsync(icon(DockSide.Left));

    AppearanceFixture.expectPixels(wider, width + AppearanceFixture.toPixels(2));
    expect(during).toBe(before);
    AppearanceFixture.expectPixels(DomFixture.one(root, groupSelector(DockSide.Left)).getBoundingClientRect().width, wider);
  });

  it("is turned on and off for one dock by its command, off leaving an ordinary dock at its size", async () => {
    await renderAsync(closed());
    const commands = TestBed.inject(CommandService);
    const target = { tab: files.key };
    const plan = { tab: note(0).key };
    const runAsync = async (): Promise<readonly boolean[]> => {
      await commands.runAsync(Resources.autoHideDockCommand, target);
      await settleAsync();
      return sides.map(t => layout.layout().dock(t).isAutoHide);
    };
    const width = DomFixture.one(root, groupSelector(DockSide.Left)).getBoundingClientRect().width;
    const on = [await runAsync(), isOpen(DockSide.Left)];
    const off = [await runAsync(), isOpen(DockSide.Left)];

    expect([on, off]).toEqual([[[true, false, false], true], [[false, false, false], false]]);
    expect([target, plan].map(t => [commands.isEnabled(Resources.autoHideDockCommand, t), commands.isApplicable(Resources.autoHideDockCommand, t)])).toEqual([[true, true], [false, false]]);
    await commands.runAsync(Resources.autoHideDockCommand, plan);
    expect(sides.map(t => layout.layout().dock(t).isAutoHide)).toEqual([false, false, false]);
    AppearanceFixture.expectPixels(DomFixture.one(root, groupSelector(DockSide.Left)).getBoundingClientRect().width, width);
  });

  it("opens the browser's tabs over their strip when the pointer rests there, each tab exactly where its image is, and closes when the pointer leaves", async () => {
    await renderAsync(listed(4), "browser");
    const strip = DomFixture.one(root, ".nol-dock-strip");
    const before = tabBoxes();
    const place = documentsBox();
    useTimers();
    pointer("pointermove", strip);
    advance(Resources.autoHideRestDelay - 1);
    await settleAsync();
    const early = isOpen(DockSide.Left);
    advance(1);
    await settleAsync();
    const group = DomFixture.one(root, groupSelector(DockSide.Left));
    const opened = group.getBoundingClientRect();
    const rows = DomFixture.all(root, `${groupSelector(DockSide.Left)} nol-tab-list nol-tab`).map(t => t.getBoundingClientRect());
    pointer("pointerleave", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect(early).toBe(false);
    expect(rows.map((t, index) => t.top + t.height / 2 - (before[index]?.top ?? 0) - (before[index]?.height ?? 0) / 2)).toEqual(before.map(() => expect.closeTo(0, 1)));
    expect(rows.every((t, index) => t.width > (before[index]?.width ?? Infinity))).toBe(true);
    expect(opened.left).toBeLessThanOrEqual(strip.getBoundingClientRect().left);
    expect(opened.top).toBeGreaterThanOrEqual(DomFixture.one(root, "nol-window-row").getBoundingClientRect().bottom - 0.5);
    expect([isOpen(DockSide.Left), documentsBox()]).toEqual([false, place]);
  });

  for (const mode of [ThemeMode.Light, ThemeMode.Dark])
    for (const side of [DockSide.Left, DockSide.Right])
      for (const isAutoHide of [false, true])
        it(`keeps the page that draws the window's row at the window's top and right beside the browser's tabs at ${side}, with no line and no gap, with Auto-hide ${isAutoHide ? "on" : "off"}, in ${mode} mode`, async () => {
          const opened = notes(1).openDocument(new DocumentTab("browser.page", "1")).openView(ShellViews.tabsTab, registry, true, side).resizeDock(side, 20);
          await renderAsync(isAutoHide ? opened.toggleDock(side).toggleAutoHide(side) : opened, "browser", mode);
          const page = DomFixture.one(root, "nol-tab-group:not([data-side]) .nol-tab-group-card");
          const held = DomFixture.one(root, isAutoHide ? ".nol-dock-strip" : `${groupSelector(side)} .nol-tab-group-card`);
          const [around, shown, dock] = [root.getBoundingClientRect(), page.getBoundingClientRect(), held.getBoundingClientRect()];
          const isLeft = side === DockSide.Left;

          expect(Math.abs(shown.top - around.top)).toBeLessThan(0.05);
          expect(Math.abs(isLeft ? shown.left - dock.right : dock.left - shown.right)).toBeLessThan(0.05);
          expect(Math.abs(isLeft ? dock.left - around.left : dock.right - around.right)).toBeLessThan(0.05);
          expect([held, page].flatMap(linesOf)).toEqual(Array.from({ length: 8 }, () => "0px"));
          expect([held, page].map(t => getComputedStyle(t).backgroundColor)).toEqual(["window", "panel"].map(t => AppearanceFixture.readColor(DefaultTheme.theme, mode, t)));
          if (!isAutoHide)
            return;
          const place = documentsBox();
          layout.openView(ShellViews.tabsTab);
          await settleAsync();
          const over = DomFixture.one(root, `${groupSelector(side)}[data-over]`).getBoundingClientRect();
          expect(documentsBox()).toBe(place);
          expect(Math.abs(isLeft ? over.left - around.left : over.right - around.right)).toBeLessThan(0.05);
          expect(over.top - around.top).toBeGreaterThanOrEqual(DomFixture.one(root, "nol-window-row").getBoundingClientRect().height - 0.5);
          expect(linesOf(DomFixture.one(root, `${groupSelector(side)} .nol-tab-group-card`))).toEqual(["0px", "0px", "0px", "0px"]);
        });

  it("doesn't open for a finger, a held button, a press on a tab's image, a pointer that left, or a dock without Auto-hide", async () => {
    await renderAsync(listed(2), "browser");
    const strip = DomFixture.one(root, ".nol-dock-strip");
    useTimers();
    const readAsync = async (act: () => void): Promise<boolean> => {
      act();
      advance(Resources.autoHideRestDelay);
      await settleAsync();
      pointer("pointerleave", strip);
      return isOpen(DockSide.Left);
    };

    const read = [
      await readAsync(() => pointer("pointermove", strip, 0, "touch")),
      await readAsync(() => pointer("pointermove", strip, 1)),
      await readAsync(() => {
        pointer("pointermove", strip);
        pointer("pointerdown", strip);
        pointer("pointermove", strip);
      }),
      await readAsync(() => {
        pointer("pointermove", strip);
        pointer("pointerleave", strip);
      })
    ];
    layout.toggleAutoHide(DockSide.Left);
    layout.toggleDock(DockSide.Left);
    await settleAsync();
    const plain = await readAsync(() => pointer("pointermove", DomFixture.one(root, ".nol-dock-strip")));

    expect([...read, plain]).toEqual([false, false, false, false, false]);
  });

  it("opens at rest again once the panel a press in the strip opened is folded, though the pointer never left the strip", async () => {
    await renderAsync(listed(2), "browser");
    const strip = DomFixture.one(root, ".nol-dock-strip");
    pointer("pointerdown", strip);
    icon(DockSide.Left).click();
    await settleAsync();
    const opened = isOpen(DockSide.Left);
    layout.hideDock(DockSide.Left);
    await settleAsync();
    const folded = isOpen(DockSide.Left);
    useTimers();
    pointer("pointermove", DomFixture.one(root, ".nol-dock-strip"));
    advance(Resources.autoHideRestDelay);
    await settleAsync();

    expect([opened, folded, isOpen(DockSide.Left)]).toEqual([true, false, true]);
  });

  it("stays while a tab is renamed or the pointer comes back, and closes after", async () => {
    await renderAsync(listed(2), "browser");
    useTimers();
    pointer("pointermove", DomFixture.one(root, ".nol-dock-strip"));
    advance(Resources.autoHideRestDelay);
    await settleAsync();
    const group = DomFixture.one(root, groupSelector(DockSide.Left));
    pointer("pointerleave", group);
    pointer("pointerenter", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const back = isOpen(DockSide.Left);
    const renames = TestBed.inject(TabRenameService);
    renames.onRenamed("notes.note", () => undefined);
    renames.begin(note(0));
    pointer("pointerleave", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const renaming = isOpen(DockSide.Left);
    renames.cancel();
    await settleAsync();

    expect([back, renaming, isOpen(DockSide.Left)]).toEqual([true, true, false]);
  });

  it("doesn't open at rest while a tab is renamed or once Auto-hide is turned off before its time", async () => {
    await renderAsync(listed(2), "browser");
    const open = vi.spyOn(layout, "openView");
    useTimers();
    const renames = TestBed.inject(TabRenameService);
    renames.onRenamed("notes.note", () => undefined);
    renames.begin(note(0));
    pointer("pointermove", DomFixture.one(root, ".nol-dock-strip"));
    advance(Resources.autoHideRestDelay);
    renames.cancel();
    pointer("pointermove", DomFixture.one(root, ".nol-dock-strip"));
    layout.toggleAutoHide(DockSide.Left);
    advance(Resources.autoHideRestDelay);

    expect(open).not.toHaveBeenCalled();
  });

  it("stays while the pointer goes over the edge between its two parts, and closes when it leaves from there", async () => {
    const both = listed(2).openView(files, registry, false, DockSide.Left);
    await renderAsync(both.splitGroup(files, DomFixture.present(both.groupOf(files)).id, PanelEdge.Bottom), "browser");
    const group = await pointAsync();
    const edge = DomFixture.one(root, `nol-split-sash[data-over="${DockSide.Left}"]`);
    pointer("pointerleave", group);
    pointer("pointerenter", edge);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const isKept = isOpen(DockSide.Left);
    pointer("pointerleave", edge);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect([isKept, isOpen(DockSide.Left)]).toEqual([true, false]);
  });

  async function pointAsync(): Promise<HTMLElement> {
    useTimers();
    pointer("pointermove", DomFixture.one(root, ".nol-dock-strip"));
    advance(Resources.autoHideRestDelay);
    await settleAsync();
    const group = DomFixture.one(root, groupSelector(DockSide.Left));
    pointer("pointerenter", group);
    return group;
  }

  function closeOf(index: number): HTMLElement {
    return DomFixture.one(DomFixture.present(DomFixture.all(root, `${groupSelector(DockSide.Left)} nol-tab-list nol-tab`)[index]), "button");
  }

  it("stays while tabs are closed one after the other in it, the selected one too, also when a page takes the focus, and closes when the pointer leaves, with the focus back on the page", async () => {
    await renderAsync(listed(4), "browser");
    const group = await pointAsync();
    const open: boolean[] = [];
    for (const index of [0, 2, 0]) {
      closeOf(index).focus();
      await clickAsync(closeOf(index));
      open.push(isOpen(DockSide.Left));
    }
    const isFocusInside = group.contains(document.activeElement);
    const page = DomFixture.one(root, "nol-tab-group:not([data-side]) .nol-tab-group-body");
    page.tabIndex = -1;
    page.focus();
    await settleAsync();
    open.push(isOpen(DockSide.Left));
    pointer("pointerleave", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect([...open, isFocusInside]).toEqual([true, true, true, true, true]);
    expect([isOpen(DockSide.Left), layout.layout().documents.tabs.length, group.contains(document.activeElement)]).toEqual([false, 1, false]);
  });

  it.each(["Escape", "a press outside"])("closes on %s while the pointer is on it and a page has the focus", async how => {
    await renderAsync(listed(3), "browser");
    await pointAsync();
    const page = DomFixture.one(root, "nol-tab-group:not([data-side]) .nol-tab-group-body");
    page.tabIndex = -1;
    page.focus();
    await settleAsync();
    const before = isOpen(DockSide.Left);
    if (how === "Escape")
      page.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    else
      press(page);
    await settleAsync();

    expect([before, isOpen(DockSide.Left)]).toEqual([true, false]);
  });

  it("keeps the rows where they are while tabs are closed at the end of a scrolled list, and gives up the room they left once the pointer is away", async () => {
    await renderAsync(listed(40), "browser");
    const group = await pointAsync();
    const list = DomFixture.one(group, "nol-tab-list");
    list.scrollTop = list.scrollHeight;
    await settleAsync();
    const tops = (): readonly number[] => DomFixture.all(list, "nol-tab").map(t => Math.round(t.getBoundingClientRect().top));
    const before = tops();
    const places: (readonly number[])[] = [];
    for (const index of [38, 37, 36]) {
      await clickAsync(closeOf(index));
      places.push(tops());
    }
    pointer("pointerleave", group);
    await settleAsync();

    expect(list.scrollTop).toBeGreaterThan(0);
    expect(places).toEqual([39, 38, 37].map(t => before.slice(0, t)));
    expect(list.style.paddingBottom).toBe(String.empty);
  });

  it("closes the browser's tabs once one is chosen, and shows it", async () => {
    await renderAsync(listed(3), "browser");
    layout.openView(ShellViews.tabsTab);
    await settleAsync();
    const before = isOpen(DockSide.Left);
    DomFixture.one(root, `${groupSelector(DockSide.Left)} nol-tab-list nol-tab`).click();
    await settleAsync();

    expect([before, isOpen(DockSide.Left), layout.layout().documents.active?.key]).toEqual([true, false, note(0).key]);
  });
});
