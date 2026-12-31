/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Dialog } from "@angular/cdk/dialog";
import { Component, ErrorHandler } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { SettingEntry, SettingsSnapshot } from "@noldova/desktop.protocol";
import { AppearanceService, DefaultTheme, ModePreference, ThemeMode, Typography } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { WindowComponent } from "../../../../src/app/components/window/window.component";
import { ContentPadding } from "../../../../src/app/enums/content-padding";
import { DockGoal } from "../../../../src/app/enums/dock-goal";
import { DockSide } from "../../../../src/app/enums/dock-side";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { StatusBarSide } from "../../../../src/app/enums/status-bar-side";
import { TopBarSide } from "../../../../src/app/enums/top-bar-side";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { ContributionMatch } from "../../../../src/app/models/contribution-match";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import { SideDropTarget } from "../../../../src/app/models/layout/side-drop-target";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../../src/app/models/layout/view-type";
import { ShellViews } from "../../../../src/app/models/shell-views";
import { StatusBarItem } from "../../../../src/app/models/status-bar-item";
import { StatusBarItemContribution } from "../../../../src/app/models/status-bar-item-contribution";
import { StatusBarItemState } from "../../../../src/app/models/status-bar-item-state";
import { TopBarAction } from "../../../../src/app/models/top-bar-action";
import { TopBarActionContribution } from "../../../../src/app/models/top-bar-action-contribution";
import { TopBarActionState } from "../../../../src/app/models/top-bar-action-state";
import { AutoHideService } from "../../../../src/app/services/auto-hide.service";
import { BarItemsService } from "../../../../src/app/services/bar-items.service";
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
  const toggles: readonly (readonly [string, DockSide, string])[] = [
    ["its button in the window's row", DockSide.Left, ".nol-window-row-left-dock"],
    ["an action in the window's row that runs its toggle", DockSide.Right, "button[data-nol-item='notes.right']"],
    ["an item in the status bar that runs its toggle", DockSide.Bottom, "[data-nol-item='notes.bottom'] button"]
  ];
  let bridge: PreloadBridgeFixture;
  let fixture: ComponentFixture<WindowComponent>;
  let layout: LayoutService;
  let root: HTMLElement;
  let errors: unknown[];

  beforeEach(() => {
    errors = [];
    holdSlides();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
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

  async function renderAsync(initial: Layout, tabStyle: string = "panel", mode: ThemeMode = ThemeMode.Light, hasToggles: boolean = false): Promise<void> {
    bridge = PreloadBridgeFixture.install("win32");
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([tabsSide], [new SettingEntry(tabsSide.name, "Panel", true)]).toJson() });
    const parts = new WindowPartHostFixture();
    parts.contributions.set(ShellViews.tabsTab.key, new ContributionMatch(ShellViews.tabs.loadComponent, null, ContentPadding.None));
    for (const tab of initial.groups.flatMap(t => t.tabs).filter(t => !t.equals(ShellViews.tabsTab)))
      parts.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.None));
    TestBed.configureTestingModule({
      providers: [
        { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle, panelActions: tabStyle === "panel", leftDock: hasToggles, navigation: false } },
        { provide: BuildTokens.statusBar, useValue: hasToggles },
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

  function addToggles(): void {
    TestBed.inject(BarItemsService).set([
      new StatusBarItem(new StatusBarItemContribution("notes.bottom", StatusBarSide.Left, new StatusBarItemState("Bottom", { command: Resources.toggleDockCommands[DockSide.Bottom] })), () => undefined)
    ], [
      new TopBarAction(new TopBarActionContribution("notes.right", new TopBarActionState("keep", "Right", Resources.toggleDockCommands[DockSide.Right]), TopBarSide.Start), () => undefined)
    ]);
  }

  async function drawAsync(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  }

  function holdSlides(): void {
    const animate = Element.prototype.animate;
    vi.spyOn(Element.prototype, "animate").mockImplementation(function (this: Element, frames, options) {
      const animation = animate.call(this, frames, options);
      if (Object.isObject(options) && options.duration === Resources.dockSlideDuration)
        animation.pause();
      return animation;
    });
  }

  function slides(): Animation[] {
    return DomFixture.all(root, "[data-over]").flatMap(t => [t, ...t.children]).flatMap(t => t.getAnimations()).filter(t => !(t instanceof CSSTransition));
  }

  function moving(): Animation[] {
    return [...slides(), ...DomFixture.all(root, ".nol-tab-list-part").flatMap(t => t.getAnimations())];
  }

  async function settleAsync(): Promise<void> {
    for (let round = 0; round < 4; round++) {
      await drawAsync();
      for (const slide of moving())
        slide.finish();
    }
  }

  function extentOf(side: DockSide, part: DOMRect): number {
    const around = root.getBoundingClientRect();
    if (side === DockSide.Bottom)
      return around.bottom - part.top;
    return side === DockSide.Left ? part.right - around.left : around.right - part.left;
  }

  function readPlaces(side: DockSide): { readonly edge: number; readonly page: number; readonly row: number } {
    const row = DomFixture.maybe(root, `${groupSelector(side)} nol-tab-list nol-tab`)?.getBoundingClientRect();
    const page = DomFixture.one(root, "nol-tab-group:not([data-side])").getBoundingClientRect();
    const around = root.getBoundingClientRect();
    return {
      edge: extentOf(side, DomFixture.one(root, `.nol-dock-over[data-over="${side}"] .nol-dock-over-ground`).getBoundingClientRect()),
      page: side === DockSide.Bottom ? around.bottom - page.bottom : side === DockSide.Left ? page.left - around.left : around.right - page.right,
      row: row === undefined ? 0 : row.top + row.height / 2
    };
  }

  async function readPathAsync(side: DockSide, until: number = Resources.dockSlideDuration): Promise<ReturnType<typeof readPlaces>[]> {
    await drawAsync();
    const path: ReturnType<typeof readPlaces>[] = [];
    for (let time = 0; time < until; time += 15) {
      for (const slide of moving()) {
        slide.pause();
        slide.currentTime = time;
      }
      await drawAsync();
      await drawAsync();
      path.push(readPlaces(side));
    }
    return path;
  }

  function expectOneWay(values: readonly number[], direction: number): void {
    for (const [index, value] of values.entries())
      expect((value - (values[index - 1] ?? value)) * direction, values.join(" ")).toBeGreaterThan(-0.6);
  }

  function pointAt(element: Element, x: number, y: number): void {
    element.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y, pointerType: "mouse" }));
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

  function press(element: Element, pointerId: number = 1, button: number = 0): void {
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, pointerId, button }));
  }

  function release(element: Element, pointerId: number = 1): void {
    for (const type of ["pointerup", "click"])
      element.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId }));
  }

  async function openAndLeaveAsync(): Promise<HTMLElement> {
    await renderAsync(listed(4), "browser", ThemeMode.Light, true);
    useTimers();
    pointer("pointermove", DomFixture.one(root, ".nol-dock-strip"));
    advance(Resources.autoHideRestDelay);
    await settleAsync();
    pointer("pointerleave", DomFixture.one(root, groupSelector(DockSide.Left)));
    return DomFixture.one(root, ".nol-window-row-left-dock");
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

  for (const [name, side, selector] of toggles)
    for (const isHeld of [false, true])
      it(`closes once on a ${isHeld ? "held" : "quick"} press on ${name}, which takes the focus, and opens on the next one`, async () => {
        await renderAsync(closed(...sides), "panel", ThemeMode.Light, true);
        addToggles();
        await settleAsync();
        await clickAsync(icon(side));
        const button = DomFixture.one(root, selector);
        const pressAsync = async (): Promise<readonly boolean[]> => {
          press(button);
          button.focus();
          if (isHeld)
            await settleAsync();
          else
            await drawAsync();
          const during = [isOpen(side), TestBed.inject(AutoHideService).leaving().has(side)];
          button.click();
          await settleAsync();
          return [...during, isOpen(side)];
        };
        const first = await pressAsync();
        const label = DomFixture.one(root, ".nol-window-row-left-dock").getAttribute("aria-label");
        const second = await pressAsync();

        expect(first).toEqual([true, false, false]);
        expect(label).toBe("Show the left dock");
        expect(second).toEqual([false, false, true]);
      });

  for (const [name, side, selector] of toggles)
    for (const isAutoHide of [true, false])
      it(`does what ${name} said when the press began, whatever moves the dock meanwhile: ${isAutoHide ? "Auto-hide" : "docked"}`, async () => {
        await renderAsync(isAutoHide ? closed(...sides) : sides.reduce((current, t) => current.toggleAutoHide(t).toggleDock(t), closed(...sides)), "panel", ThemeMode.Light, true);
        addToggles();
        await settleAsync();
        const button = DomFixture.one(root, selector);
        const useKey = (): void => TestBed.inject(CommandService).run(Resources.toggleDockCommands[side]);
        const pressAgain = (): void => {
          press(button, 2);
          release(button, 2);
        };
        const read: unknown[] = [];
        for (const moves of [[], [useKey], [useKey, useKey], [pressAgain], [pressAgain, useKey]])
          for (const waitAsync of [drawAsync, settleAsync])
            for (const isShown of [false, true]) {
              const before = layout.isDockShown(side);
              press(button);
              for (const move of moves) {
                move();
                await waitAsync();
              }
              release(button);
              await settleAsync();
              read.push([before === isShown, layout.isDockShown(side) === !isShown]);
            }

        expect(read).toEqual(read.map(() => [true, true]));
      });

  it("closes on a press on another dock's button, which opens that dock", async () => {
    await renderAsync(closed(...sides), "panel", ThemeMode.Light, true);
    addToggles();
    await settleAsync();
    await clickAsync(icon(DockSide.Right));
    await clickAsync(DomFixture.one(root, ".nol-window-row-left-dock"));

    expect(sides.map(t => isOpen(t))).toEqual([true, false, false]);
  });

  for (const isSliding of [false, true])
    for (const isHeld of [false, true])
      it(`stays shut after a ${isHeld ? "long" : "quick"} press on its button that begins ${isSliding ? "while it slides in because the pointer left it" : "right after the pointer left it"}, and opens on the next one`, async () => {
        const button = await openAndLeaveAsync();
        if (isSliding)
          advance(Resources.autoHideLeaveDelay);
        await drawAsync();
        const label = button.getAttribute("aria-label");
        press(button);
        button.focus();
        if (isHeld) {
          advance(Resources.autoHideLeaveDelay);
          await settleAsync();
          button.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
          press(document.body, 2);
          release(document.body, 2);
        }
        const atRelease = isOpen(DockSide.Left);
        release(button);
        await settleAsync();
        advance(Resources.autoHideLeaveDelay);
        await settleAsync();
        const after = [isOpen(DockSide.Left), button.getAttribute("aria-label")];
        press(button);
        release(button);
        await settleAsync();

        expect([label, atRelease]).toEqual(["Hide the left dock", !isHeld]);
        expect(after).toEqual([false, "Show the left dock"]);
        expect(isOpen(DockSide.Left)).toBe(true);
      });

  it("stays shut after a second press on its button while it still says Hide", async () => {
    const button = await openAndLeaveAsync();
    for (let count = 0; count < 2; count++) {
      press(button);
      release(button);
      await drawAsync();
    }
    const isLeaving = TestBed.inject(AutoHideService).leaving().has(DockSide.Left);
    await settleAsync();

    expect([isLeaving, isOpen(DockSide.Left)]).toEqual([true, false]);
  });

  it("closes on its key while it slides in because the pointer left it, and stays on a second one", async () => {
    await openAndLeaveAsync();
    advance(Resources.autoHideLeaveDelay);
    await drawAsync();
    const autoHide = TestBed.inject(AutoHideService);
    autoHide.toggle(DockSide.Left);
    await drawAsync();
    const isLeaving = autoHide.leaving().has(DockSide.Left);
    autoHide.toggle(DockSide.Left);
    await settleAsync();

    expect([isLeaving, isOpen(DockSide.Left)]).toEqual([true, true]);
  });

  it("opens on its key while its button is held, and closes when that is released", async () => {
    const button = await openAndLeaveAsync();
    press(button);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const isShut = !isOpen(DockSide.Left);
    TestBed.inject(AutoHideService).toggle(DockSide.Left);
    await settleAsync();
    const isOpened = isOpen(DockSide.Left);
    release(button);
    await settleAsync();

    expect([isShut, isOpened, isOpen(DockSide.Left)]).toEqual([true, true, false]);
  });

  for (const when of ["before the pointer's leave counts", "while it slides in", "after a rename that held the leave"])
    it(`stays open after a press on its button that began at Show and ends ${when}, until the next leave`, async () => {
      const button = await openAndLeaveAsync();
      advance(Resources.autoHideLeaveDelay);
      await settleAsync();
      const isShut = !isOpen(DockSide.Left);
      press(button);
      TestBed.inject(AutoHideService).toggle(DockSide.Left);
      await settleAsync();
      const group = DomFixture.one(root, groupSelector(DockSide.Left));
      pointer("pointerenter", group);
      const renames = TestBed.inject(TabRenameService);
      renames.onRenamed("notes.note", () => undefined);
      if (when.startsWith("after"))
        renames.begin(note(0));
      pointer("pointerleave", group);
      if (!when.startsWith("before"))
        advance(Resources.autoHideLeaveDelay);
      await drawAsync();
      release(button);
      renames.cancel();
      await drawAsync();
      advance(Resources.autoHideLeaveDelay);
      await settleAsync();
      const isKept = isOpen(DockSide.Left);
      pointer("pointerleave", group);
      advance(Resources.autoHideLeaveDelay);
      await settleAsync();

      expect([isShut, isKept, isOpen(DockSide.Left)]).toEqual([true, true, false]);
    });

  it.each([["released elsewhere", 0, "pointerup"], ["cancelled", 0, "pointercancel"], ["made with another button", 2, null]] as const)("forgets a press on its button that was %s", async (_, pressed, end) => {
    const button = await openAndLeaveAsync();
    press(button, 1, pressed);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const isShut = !isOpen(DockSide.Left);
    if (end !== null)
      document.body.dispatchEvent(new PointerEvent(end, { bubbles: true, pointerId: 1 }));
    release(button);
    await settleAsync();

    expect([isShut, isOpen(DockSide.Left)]).toEqual([true, true]);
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

    expect([isKept, both, after]).toEqual([true, [true, true], [false, true, "paused"]]);
    expect(isOpen(DockSide.Right)).toBe(true);
  });

  it("stays open as an ordinary dock when Auto-hide is turned off while it slides in, and takes presses once it is on again", async () => {
    await renderAsync(closed(DockSide.Left));
    await clickAsync(icon(DockSide.Left));
    icon(DockSide.Left).click();
    await drawAsync();
    const autoHide = TestBed.inject(AutoHideService);
    const isLeaving = autoHide.leaving().has(DockSide.Left);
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

    expect(TestBed.inject(AutoHideService).leaving().size).toBe(0);
  });

  it("reports a failure at the end of its slide", async () => {
    await renderAsync(closed(DockSide.Left));
    const failure = new Error("The dock could not close.");
    const slide = TestBed.inject(DockSlideService);
    slide.follow(DockSide.Right, DockGoal.Open, () => undefined);
    slide.follow(DockSide.Right, DockGoal.Closed, () => {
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

    expect([on, off]).toEqual([[[true, false, false], false], [[false, false, false], false]]);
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
    const renamed = isOpen(DockSide.Left);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect([back, renaming, renamed, isOpen(DockSide.Left)]).toEqual([true, true, true, false]);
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

  function escape(element: Element): boolean {
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it("closes on a press outside while the pointer is on it and a page has the focus", async () => {
    await renderAsync(listed(3), "browser");
    await pointAsync();
    const before = isOpen(DockSide.Left);
    press(DomFixture.one(root, "nol-tab-group:not([data-side]) .nol-tab-group-body"));
    await settleAsync();

    expect([before, isOpen(DockSide.Left)]).toEqual([true, false]);
  });

  it("leaves Escape to a field outside it that kept the focus when the pointer opened it, and closes on one from inside or when the pointer leaves", async () => {
    await renderAsync(listed(3), "browser");
    const field = DomFixture.one(root, "nol-tab-group:not([data-side]) input");
    field.focus();
    const group = await pointAsync();
    const outside = escape(field);
    await settleAsync();
    const kept = [outside, isOpen(DockSide.Left), document.activeElement === field];
    pointer("pointerleave", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const left = isOpen(DockSide.Left);
    const again = await pointAsync();
    const inside = escape(DomFixture.one(again, "nol-tab"));
    await settleAsync();

    expect([kept, left]).toEqual([[false, true, true], false]);
    expect([inside, isOpen(DockSide.Left)]).toEqual([true, false]);
  });

  it.each([false, true])("closes when the pointer left it though Auto-hide is switched for another dock before that counted, held by a rename: %s", async isHeld => {
    await renderAsync(listed(2).openView(search, registry, true, DockSide.Right), "browser");
    const group = await pointAsync();
    const renames = TestBed.inject(TabRenameService);
    renames.onRenamed("notes.note", () => undefined);
    if (isHeld)
      renames.begin(note(0));
    pointer("pointerleave", group);
    if (isHeld)
      advance(Resources.autoHideLeaveDelay);
    TestBed.inject(AutoHideService).switch(DockSide.Right);
    await settleAsync();
    const before = isOpen(DockSide.Left);
    renames.cancel();
    await settleAsync();
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect([before, isOpen(DockSide.Left), layout.layout().dock(DockSide.Right).isAutoHide]).toEqual([true, false, true]);
  });

  it("doesn't close what is left at its side when the tabs moved to another open dock before the pointer's leave counted", async () => {
    await renderAsync(listed(2).openView(files, registry, false, DockSide.Left).openView(search, registry, true, DockSide.Right).toggleAutoHide(DockSide.Right), "browser");
    const group = await pointAsync();
    layout.openView(search);
    await settleAsync();
    layout.openView(ShellViews.tabsTab);
    await settleAsync();
    pointer("pointerenter", group);
    pointer("pointerleave", group);
    layout.place(ShellViews.tabsTab, new SideDropTarget(DockSide.Right));
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect([isOpen(DockSide.Left), layout.layout().sideOf(DomFixture.present(layout.layout().groupOf(ShellViews.tabsTab)).id)]).toEqual([true, DockSide.Right]);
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

  const styles = [["panel", DockSide.Left], ["panel", DockSide.Right], ["panel", DockSide.Bottom], ["browser", DockSide.Left], ["browser", DockSide.Right]] as const;

  function shownIn(style: string, side: DockSide): Layout {
    return style === "browser" ? listed(3, side).toggleAutoHide(side) : closed();
  }

  async function switchAsync(side: DockSide): Promise<void> {
    const target = { tab: DomFixture.present(layout.layout().dock(side).root?.groups[0]?.active).key };
    await TestBed.inject(CommandService).runAsync(Resources.autoHideDockCommand, target);
  }

  it.each(styles)("closes in one movement from where it stood when Auto-hide is turned on, with the page at its full size from the start: %s, %s", async (style, side) => {
    await renderAsync(shownIn(style, side), style);
    const group = DomFixture.one(root, groupSelector(side)).getBoundingClientRect();
    const [first] = tabBoxes();
    await switchAsync(side);
    const path = await readPathAsync(side);
    await settleAsync();
    const documents = DomFixture.one(root, "nol-tab-group:not([data-side])").getBoundingClientRect();
    const around = root.getBoundingClientRect();
    const page = side === DockSide.Bottom ? around.bottom - documents.bottom : side === DockSide.Left ? documents.left - around.left : around.right - documents.right;

    expect(path[0]?.edge).toBeCloseTo(extentOf(side, group), 0);
    expectOneWay(path.map(t => t.edge), -1);
    expect(path.at(-1)?.edge ?? Infinity).toBeLessThan(extentOf(side, group) / 4);
    expect(path.map(t => t.page)).toEqual(path.map(() => expect.closeTo(page, 0)));
    expect([isOpen(side), layout.layout().dock(side).isAutoHide, layout.turns().size]).toEqual([false, true, 0]);
    if (style === "panel")
      return;
    const icon = DomFixture.present(tabBoxes()[0]);
    const middle = DomFixture.present(first);
    const rows = path.map(t => t.row);
    expect(rows[0]).toBeCloseTo(middle.top + middle.height / 2, 0);
    expectOneWay(rows, Math.sign(icon.top + icon.height / 2 - (rows[0] ?? 0)));
    expect(Math.abs((rows.at(-1) ?? 0) - icon.top - icon.height / 2)).toBeLessThan(2);
  });

  it.each(styles)("opens in one movement and stays as a dock when Auto-hide is turned off from its strip, the page never past its edge: %s, %s", async (style, side) => {
    await renderAsync(style === "browser" ? listed(3, side) : closed(side), style);
    const [first] = tabBoxes();
    await switchAsync(side);
    const path = await readPathAsync(side);
    await settleAsync();
    const group = DomFixture.one(root, groupSelector(side)).getBoundingClientRect();
    const [row] = tabBoxes();

    expectOneWay(path.map(t => t.edge), 1);
    expectOneWay(path.map(t => t.page), 1);
    expect(path[0]?.edge ?? Infinity).toBeLessThan(extentOf(side, group) / 3);
    expect(Math.abs((path.at(-1)?.edge ?? 0) - extentOf(side, group))).toBeLessThan(12);
    const strip = Math.max(path[0]?.page ?? 0, 0);
    for (const { edge, page } of path)
      expect(page).toBeLessThan(Math.max(edge, strip) + 8);
    expect([isOpen(side), layout.layout().dock(side).isExpanded, layout.layout().dock(side).isAutoHide, layout.turns().size]).toEqual([false, true, false, 0]);
    if (style === "panel")
      return;
    const rows = path.map(t => t.row);
    expect(rows[0]).toBeCloseTo(DomFixture.present(first).top + DomFixture.present(first).height / 2, 0);
    expectOneWay(rows, Math.sign(DomFixture.present(row).top - DomFixture.present(first).top));
  });

  it.each(styles)("keeps its edge going one way and lets the page follow under it when Auto-hide is turned off while it is open: %s, %s", async (style, side) => {
    await renderAsync(style === "browser" ? listed(3, side) : closed(side), style);
    layout.openView(style === "browser" ? ShellViews.tabsTab : DomFixture.present(views.get(side)));
    await settleAsync();
    const before = readPlaces(side);
    const header = DomFixture.one(root, `${groupSelector(side)} .nol-tab-group-bar`).getBoundingClientRect().top;
    await switchAsync(side);
    const path = await readPathAsync(side);
    const start = DomFixture.one(root, `${groupSelector(side)} .nol-tab-group-bar`).getBoundingClientRect().top;
    await settleAsync();
    const group = DomFixture.one(root, groupSelector(side)).getBoundingClientRect();
    const after = DomFixture.one(root, `${groupSelector(side)} .nol-tab-group-bar`).getBoundingClientRect().top;

    expect(path[0]?.edge).toBeCloseTo(before.edge, 0);
    expect(path[0]?.row).toBeCloseTo(before.row, 0);
    expectOneWay(path.map(t => t.edge), Math.sign(extentOf(side, group) - before.edge));
    expect(path[0]?.page).toBeCloseTo(before.page, -1);
    expectOneWay(path.map(t => t.page), 1);
    expect(new Set(path.map(t => Math.round(t.page))).size).toBeGreaterThan(5);
    expect(Math.min(header, after) - 1 <= start && start <= Math.max(header, after) + 1).toBe(true);
    expect([isOpen(side), layout.layout().dock(side).isExpanded, layout.turns().size]).toEqual([false, true, 0]);
  });

  it.each(styles)("goes on from where it is when Auto-hide is turned on or off again in the middle of a movement: %s, %s", async (style, side) => {
    await renderAsync(shownIn(style, side), style);
    await switchAsync(side);
    const closing = await readPathAsync(side, 60);
    await switchAsync(side);
    const opening = await readPathAsync(side, 60);
    await switchAsync(side);
    const again = await readPathAsync(side);
    await settleAsync();

    expect(opening[0]?.edge).toBeCloseTo(closing.at(-1)?.edge ?? 0, 0);
    expectOneWay(opening.map(t => t.edge), 1);
    expect(again[0]?.edge).toBeCloseTo(opening.at(-1)?.edge ?? 0, 0);
    expectOneWay(again.map(t => t.edge), -1);
    expect([isOpen(side), layout.layout().dock(side).isAutoHide, layout.turns().size, TestBed.inject(AutoHideService).leaving().size]).toEqual([false, true, 0, 0]);
  });

  it.each(styles)("stays shut when Auto-hide is turned off and on again before it was drawn, and opens from its strip with a third switch: %s, %s", async (style, side) => {
    await renderAsync(style === "browser" ? listed(3, side) : closed(side), style);
    const autoHide = TestBed.inject(AutoHideService);
    autoHide.switch(side);
    autoHide.switch(side);
    await drawAsync();
    const first = [isOpen(side), slides().length, layout.layout().dock(side).isExpanded];
    await settleAsync();
    const settled = [isOpen(side), layout.layout().dock(side).isAutoHide, layout.turns().size, autoHide.leaving().size];
    for (let count = 0; count < 3; count++)
      autoHide.switch(side);
    const path = await readPathAsync(side);
    await settleAsync();

    expect([first, settled]).toEqual([[false, 0, false], [false, true, 0, 0]]);
    expect(path[0]?.edge ?? Infinity).toBeLessThan(extentOf(side, DomFixture.one(root, groupSelector(side)).getBoundingClientRect()) / 3);
    expectOneWay(path.map(t => t.edge), 1);
    expect([isOpen(side), layout.layout().dock(side).isExpanded, layout.layout().dock(side).isAutoHide]).toEqual([false, true, false]);
  });

  it.each(styles)("stays where it stands when Auto-hide is turned on and off again before it was drawn, and shuts from there with a third switch: %s, %s", async (style, side) => {
    await renderAsync(shownIn(style, side), style);
    const autoHide = TestBed.inject(AutoHideService);
    const boxes = (): string => JSON.stringify(DomFixture.all(root, "nol-tab-group").map(t => t.getBoundingClientRect()));
    const [before, edge] = [boxes(), extentOf(side, DomFixture.one(root, groupSelector(side)).getBoundingClientRect())];
    autoHide.switch(side);
    autoHide.switch(side);
    await drawAsync();
    const first = [boxes() === before, isOpen(side), slides().length, layout.turns().size, autoHide.leaving().size];
    await settleAsync();
    const settled = [boxes() === before, layout.layout().dock(side).isAutoHide];
    for (let count = 0; count < 3; count++)
      autoHide.switch(side);
    const path = await readPathAsync(side);
    await settleAsync();

    expect([first, settled]).toEqual([[true, false, 0, 0, 0], [true, false]]);
    expect(path[0]?.edge).toBeCloseTo(edge, 0);
    expectOneWay(path.map(t => t.edge), -1);
    expect([isOpen(side), layout.layout().dock(side).isAutoHide, layout.turns().size]).toEqual([false, true, 0]);
  });

  it.each(styles)("goes on with its movement when Auto-hide is switched twice in the middle of it before it was drawn: %s, %s", async (style, side) => {
    await renderAsync(shownIn(style, side), style);
    const autoHide = TestBed.inject(AutoHideService);
    const kept: unknown[] = [];
    for (const isOn of [true, false]) {
      await switchAsync(side);
      const before = (await readPathAsync(side, 60)).at(-1);
      autoHide.switch(side);
      autoHide.switch(side);
      fixture.detectChanges();
      const after = readPlaces(side);
      kept.push([Math.abs(after.edge - (before?.edge ?? 0)) < 1, Math.abs(after.page - (before?.page ?? 0)) < 1]);
      await settleAsync();
      kept.push([isOpen(side), layout.layout().dock(side).isExpanded, layout.layout().dock(side).isAutoHide === isOn, layout.turns().size, autoHide.leaving().size]);
    }

    expect(kept).toEqual([[true, true], [false, false, true, 0, 0], [true, true], [false, true, true, 0, 0]]);
  });

  it("slides a list without a tab in and out too", async () => {
    await renderAsync(listed(0), "browser");
    const states: unknown[] = [];
    for (const direction of [1, -1]) {
      await switchAsync(DockSide.Left);
      expectOneWay((await readPathAsync(DockSide.Left)).map(t => t.edge), direction);
      await settleAsync();
      states.push([tabBoxes().length, isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).isExpanded, layout.turns().size]);
    }

    expect(states).toEqual([[0, false, true, 0], [0, false, false, 0]]);
  });

  it("leaves nothing of a movement that is turned round before its tabs are there", async () => {
    await renderAsync(listed(3), "browser");
    const autoHide = TestBed.inject(AutoHideService);
    autoHide.switch(DockSide.Left);
    fixture.detectChanges();
    autoHide.switch(DockSide.Left);
    fixture.detectChanges();
    await settleAsync();

    expect([isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).isExpanded, layout.turns().size, moving().length]).toEqual([false, false, 0, 0]);
  });

  async function fitAsync(side: DockSide, isRoomy: boolean): Promise<void> {
    root.style.width = isRoomy || side === DockSide.Bottom ? "1200px" : "400px";
    root.style.height = isRoomy || side !== DockSide.Bottom ? "700px" : "200px";
    for (let frame = 0; frame < 4; frame++)
      await drawAsync();
    if (!isRoomy)
      expect(layout.geometry().closedSides.has(side) || !layout.layout().dock(side).isExpanded).toBe(true);
    await settleAsync();
  }

  it.each(sides)("ends shut when the window has no more room for it in the middle of its movement in, also once the room is back: %s", async side => {
    await renderAsync(notes(1).openView(DomFixture.present(views.get(side)), registry, true, side));
    await switchAsync(side);
    await readPathAsync(side, 60);
    await fitAsync(side, false);
    const narrow = [isOpen(side), layout.layout().dock(side).isExpanded, layout.turns().size, TestBed.inject(AutoHideService).leaving().size];
    await fitAsync(side, true);

    expect(narrow).toEqual([false, false, 0, 0]);
    expect([isOpen(side), layout.layout().dock(side).isExpanded, layout.layout().dock(side).isAutoHide]).toEqual([false, false, true]);
  });

  it.each(sides)("docks once the window has room again when that ran out in the middle of its movement out: %s", async side => {
    await renderAsync(notes(1).openView(DomFixture.present(views.get(side)), registry, true, side).toggleDock(side).toggleAutoHide(side));
    await switchAsync(side);
    await readPathAsync(side, 60);
    await fitAsync(side, false);
    const turns = layout.turns().size;
    await fitAsync(side, true);

    expect([turns, isOpen(side), layout.layout().dock(side).isExpanded, layout.layout().dock(side).isAutoHide]).toEqual([0, false, true, false]);
  });

  it.each(sides)("only remembers Auto-hide for a dock the window has no room for, and stays shut once it has: %s", async side => {
    await renderAsync(notes(1).openView(DomFixture.present(views.get(side)), registry, true, side));
    await fitAsync(side, false);
    const isClosed = layout.geometry().closedSides.has(side);
    TestBed.inject(AutoHideService).switch(side);
    await settleAsync();
    const narrow = [isOpen(side), layout.turns().size, slides().length];
    await fitAsync(side, true);

    expect([isClosed, narrow]).toEqual([true, [false, 0, 0]]);
    expect([isOpen(side), layout.layout().dock(side).isAutoHide, layout.layout().dock(side).isExpanded]).toEqual([false, true, false]);
  });

  it("goes on from where it is when Auto-hide is turned off while the pointer's panel opens or closes", async () => {
    await renderAsync(listed(3), "browser");
    layout.openView(ShellViews.tabsTab);
    const opening = await readPathAsync(DockSide.Left, 60);
    await switchAsync(DockSide.Left);
    const docking = await readPathAsync(DockSide.Left);
    await settleAsync();
    await switchAsync(DockSide.Left);
    await settleAsync();
    layout.openView(ShellViews.tabsTab);
    await settleAsync();
    icon(DockSide.Left);
    TestBed.inject(AutoHideService).toggle(DockSide.Left);
    const closing = await readPathAsync(DockSide.Left, 60);
    await switchAsync(DockSide.Left);
    const back = await readPathAsync(DockSide.Left);
    await settleAsync();

    expect(docking[0]?.edge).toBeCloseTo(opening.at(-1)?.edge ?? 0, 0);
    expectOneWay(docking.map(t => t.edge), 1);
    expect(back[0]?.edge).toBeCloseTo(closing.at(-1)?.edge ?? 0, 0);
    expectOneWay(back.map(t => t.edge), 1);
    expect([isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).isExpanded, TestBed.inject(AutoHideService).leaving().size]).toEqual([false, true, 0]);
  });

  it("stays open over the page when it is shown again while Auto-hide's switch closes it, and closes at once when its button is pressed while it docks", async () => {
    await renderAsync(shownIn("browser", DockSide.Left), "browser");
    await switchAsync(DockSide.Left);
    const closing = await readPathAsync(DockSide.Left, 60);
    TestBed.inject(AutoHideService).toggle(DockSide.Left);
    const back = await readPathAsync(DockSide.Left);
    await settleAsync();
    const kept = [isOpen(DockSide.Left), layout.turns().size];
    await switchAsync(DockSide.Left);
    await readPathAsync(DockSide.Left, 60);
    TestBed.inject(AutoHideService).toggle(DockSide.Left);
    await settleAsync();

    expect(back[0]?.edge).toBeCloseTo(closing.at(-1)?.edge ?? 0, 0);
    expectOneWay(back.map(t => t.edge), 1);
    expect(kept).toEqual([true, 0]);
    expect([isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).isExpanded, layout.turns().size]).toEqual([false, false, 0]);
  });

  it("switches at once for a person who asks for less motion", async () => {
    await MediaFixture.emulateAsync([new MediaFeature("prefers-reduced-motion", "reduce")]);
    await renderAsync(shownIn("browser", DockSide.Left), "browser");
    await switchAsync(DockSide.Left);
    await drawAsync();
    await drawAsync();
    const on = [moving().length, isOpen(DockSide.Left), layout.turns().size];
    await switchAsync(DockSide.Left);
    await drawAsync();
    await drawAsync();

    expect([on, [moving().length, isOpen(DockSide.Left), layout.turns().size]]).toEqual([[0, false, 0], [0, false, 0]]);
    expect(layout.layout().dock(DockSide.Left).isExpanded).toBe(true);
  });

  it("only remembers Auto-hide for a closed or maximized dock, and moves nothing", async () => {
    await renderAsync(closed().toggleDock(DockSide.Left).toggleMaximized(DockSide.Right));
    const states: unknown[] = [];
    for (const side of [DockSide.Left, DockSide.Right]) {
      await switchAsync(side);
      await drawAsync();
      states.push([layout.layout().dock(side).isAutoHide, isOpen(side), layout.turns().size, slides().length]);
    }

    expect(states).toEqual([[true, false, 0, 0], [true, false, 0, 0]]);
  });

  it("keeps the place of a scrolled list while Auto-hide is turned on and off", async () => {
    await renderAsync(listed(40).toggleAutoHide(DockSide.Left), "browser");
    const list = DomFixture.one(root, `${groupSelector(DockSide.Left)} nol-tab-list`);
    list.scrollTop = 200;
    await settleAsync();
    await switchAsync(DockSide.Left);
    await settleAsync();
    const folded = DomFixture.one(root, ".nol-dock-strip-tabs").scrollTop;
    await switchAsync(DockSide.Left);
    await settleAsync();

    expect([folded, DomFixture.one(root, `${groupSelector(DockSide.Left)} nol-tab-list`).scrollTop]).toEqual([expect.closeTo(200, 0), expect.closeTo(200, 0)]);
  });

  async function hidUnderPointerAsync(): Promise<{ readonly strip: () => Element; readonly restAsync: () => Promise<boolean> }> {
    await renderAsync(shownIn("browser", DockSide.Left), "browser");
    const box = DomFixture.one(root, groupSelector(DockSide.Left)).getBoundingClientRect();
    pointAt(DomFixture.one(root, `${groupSelector(DockSide.Left)} nol-tab-list`), box.left + box.width / 2, box.top + 60);
    await switchAsync(DockSide.Left);
    await settleAsync();
    useTimers();
    const strip = (): Element => DomFixture.one(root, ".nol-dock-strip");
    const restAsync = async (): Promise<boolean> => {
      const place = strip().getBoundingClientRect();
      pointAt(strip(), place.left + 5, place.top + 60);
      advance(Resources.autoHideRestDelay);
      await settleAsync();
      return isOpen(DockSide.Left);
    };
    return { strip, restAsync };
  }

  it("doesn't open again until the pointer has left the whole place where the panel stood, also over a page", async () => {
    const { strip, restAsync } = await hidUnderPointerAsync();
    const early = await restAsync();
    pointer("pointerleave", strip());
    const outside = DomFixture.one(root, ".nol-dock-outside");
    const beyond = outside.getBoundingClientRect();
    const documents = DomFixture.one(root, "nol-tab-group:not([data-side])").getBoundingClientRect();
    const over = document.elementFromPoint(beyond.left + 5, beyond.top + 100);
    pointAt(outside, beyond.left + 5, beyond.top + 100);
    await settleAsync();
    const rest = DomFixture.maybe(root, ".nol-dock-outside");

    expect(early).toBe(false);
    expect([over === outside, rest]).toEqual([true, null]);
    expect(beyond.left).toBeGreaterThan(documents.left + 100);
    expect(beyond.right).toBeCloseTo(documents.right, 0);
    expect(await restAsync()).toBe(true);
  });

  it("opens again at rest once the pointer left the window, and at once when a finger or no pointer switched it", async () => {
    const { restAsync } = await hidUnderPointerAsync();
    document.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
    await settleAsync();

    expect(DomFixture.maybe(root, ".nol-dock-outside")).toBeNull();
    expect(await restAsync()).toBe(true);
    TestBed.inject(AutoHideService).toggle(DockSide.Left);
    await settleAsync();
    document.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
    await switchAsync(DockSide.Left);
    await settleAsync();
    const group = DomFixture.one(root, groupSelector(DockSide.Left));
    const box = group.getBoundingClientRect();
    group.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: box.left + 50, clientY: box.top + 60, pointerType: "touch" }));
    await switchAsync(DockSide.Left);
    await settleAsync();

    expect(DomFixture.maybe(root, ".nol-dock-outside")).toBeNull();
    expect(await restAsync()).toBe(true);
  });

  it.each([[DockSide.Left, DockSide.Right], [DockSide.Right, DockSide.Bottom], [DockSide.Bottom, DockSide.Left]])("closes %s for good when %s is opened and everything outside is pressed before it is shut", async (first, second) => {
    await renderAsync(closed(...sides));
    const commands = TestBed.inject(CommandService);
    await commands.runAsync(Resources.toggleDockCommands[first]);
    await settleAsync();
    await commands.runAsync(Resources.toggleDockCommands[second]);
    await drawAsync();
    const leaving = [...TestBed.inject(AutoHideService).leaving()];
    press(DomFixture.one(root, "nol-tab-group:not([data-side])"));
    await drawAsync();
    const both = [first, second].map(t => TestBed.inject(AutoHideService).leaving().has(t) || !isOpen(t));
    await settleAsync();

    expect([leaving, both]).toEqual([[first], [true, true]]);
    expect(sides.map(isOpen)).toEqual([false, false, false]);
  });

  it.each([false, true])("closes a dock that is opened and closed again before it was drawn, and opens it for input after, with less motion: %s", async isStill => {
    if (isStill)
      await MediaFixture.emulateAsync([new MediaFeature("prefers-reduced-motion", "reduce")]);
    await renderAsync(closed(DockSide.Left));
    const autoHide = TestBed.inject(AutoHideService);
    autoHide.toggle(DockSide.Left);
    autoHide.toggle(DockSide.Left);
    await settleAsync();
    const shut = [isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).isExpanded];
    await clickAsync(icon(DockSide.Left));

    expect(shut).toEqual([false, false]);
    expect([isOpen(DockSide.Left), DomFixture.one(root, groupSelector(DockSide.Left)).inert]).toEqual([true, false]);
  });

  it.each([true, false])("stays under a dialog the pointer went into, and after it closes only while the pointer is on the panel: %s", async isBack => {
    await renderAsync(listed(2), "browser");
    const group = await pointAsync();
    const dialog = TestBed.inject(Dialog).open(TestPageComponent);
    pointer("pointerleave", group);
    advance(Resources.autoHideLeaveDelay * 3);
    await settleAsync();
    const under = isOpen(DockSide.Left);
    dialog.close();
    await settleAsync();
    if (isBack)
      pointer("pointerenter", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();

    expect([under, isOpen(DockSide.Left)]).toEqual([true, isBack]);
  });

  it.each([false, true])("doesn't close another view that took the tabs' place before the pointer's leave counted, held by a rename: %s", async isHeld => {
    await renderAsync(listed(2).openView(files, registry, false, DockSide.Left), "browser");
    layout.openView(ShellViews.tabsTab);
    await settleAsync();
    const group = await pointAsync();
    const renames = TestBed.inject(TabRenameService);
    renames.onRenamed("notes.note", () => undefined);
    if (isHeld)
      renames.begin(note(0));
    pointer("pointerleave", group);
    if (isHeld)
      advance(Resources.autoHideLeaveDelay);
    layout.activate(files);
    await settleAsync();
    renames.cancel();
    advance(Resources.autoHideLeaveDelay * 2);
    await settleAsync();

    expect([isOpen(DockSide.Left), layout.layout().dock(DockSide.Left).root?.groups[0]?.active?.key]).toEqual([true, files.key]);
  });

  it("leaves the keyboard where it is when the pointer opens it, and takes it when its image is pressed", async () => {
    await renderAsync(listed(2), "browser");
    const field = DomFixture.one(root, "nol-tab-group:not([data-side]) input");
    field.focus();
    const group = await pointAsync();
    const focused = document.activeElement;
    pointer("pointerleave", group);
    advance(Resources.autoHideLeaveDelay);
    await settleAsync();
    const after = document.activeElement;
    await clickAsync(icon(DockSide.Left));

    expect([focused, after]).toEqual([field, field]);
    expect(document.activeElement?.closest(groupSelector(DockSide.Left))).not.toBeNull();
  });
});
