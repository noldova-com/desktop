/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Page } from "@playwright/test";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { ContrastFixture } from "./fixtures/contrast.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { MediaFixture } from "./fixtures/media.fixture.ts";
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";

const notes = "view/notes.list";
const outline = "view/notes.outline";
const clock = "view/clock.face";
const firstNote = "document/notes.note/1";
const secondNote = "document/notes.note/2";
const withoutClock = "without-clock";

async function listItemAsync(window: Page, week: number): Promise<void> {
  await window.locator(".nol-notes-list-item", { hasText: new RegExp(`^Meeting notes, week ${week}$`) }).click();
}

async function describePlacesAsync(window: Page): Promise<readonly unknown[]> {
  return window.locator("nol-tab-group").evaluateAll(groups => groups.map(group => [
    group.getAttribute("data-side"),
    [...group.querySelectorAll("nol-tab")].map(t => t.getAttribute("data-tab-key")),
    group.getBoundingClientRect().toJSON()
  ]));
}

async function closeMenusAsync(window: Page): Promise<void> {
  await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(0);
}

async function describeGroupsAsync(window: Page): Promise<readonly (readonly [string | null, readonly string[]])[]> {
  return window.locator("nol-tab-group").evaluateAll(groups => groups.map(group => [
    group.getAttribute("data-side"),
    [...group.querySelectorAll("nol-tab")].map(t => t.getAttribute("data-tab-key") ?? "")
  ] as const));
}

test.describe("docking", () => {
  test.beforeEach(async ({ mainProcess }) => {
    await expect(TabDragFixture.tab(mainProcess.window, notes)).toBeVisible();
    await expect(TabDragFixture.tab(mainProcess.window, secondNote)).toBeVisible();
  });

  test("dragging a view's tab onto a group's center adds it to that group @smoke", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await TabDragFixture.dragOntoPlateAsync(window, notes, clock, "Center");

    await expect(window.locator("nol-docking-plate [data-direction=Center]")).toHaveClass(/nol-docking-guide-chosen/);
    await expect(window.locator(".nol-docking-preview")).toBeVisible();
    await expect(window.locator(".nol-drag-label")).toContainText("Moving Notes");
    await window.mouse.up();

    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, clock))).toEqual([clock, notes]);
    await expect(window.locator("nol-docking-guide, .nol-docking-preview, .nol-drag-label")).toHaveCount(0);
    await mainProcess.checkpointAsync("dropped-on-a-group-center");
  });

  for (const [direction, axis] of [["Left", "x"], ["Right", "x"], ["Top", "y"], ["Bottom", "y"]] as const) {
    test(`the ${direction.toLowerCase()} arrow splits the group and places the tab on that side`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const before = await window.locator("nol-tab-group").count();
      await TabDragFixture.dragOntoPlateAsync(window, outline, clock, direction);
      await window.mouse.up();

      await expect(window.locator("nol-tab-group")).toHaveCount(before + 1);
      const moved = await TabDragFixture.groupOf(window, outline).boundingBox();
      const stayed = await TabDragFixture.groupOf(window, clock).boundingBox();
      expect((moved?.[axis] ?? 0) < (stayed?.[axis] ?? 0)).toBe(direction === "Left" || direction === "Top");
      await expect(window.locator("nol-split-sash")).toHaveCount(1);
    });
  }

  test("a side guide docks the tab along that whole side, centered in its landing area @smoke", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await TabDragFixture.startAsync(window, notes);
    await TabDragFixture.moveOverAsync(window, window.locator("[data-drop-side=Bottom][data-drop-span=Between]"));

    const preview = await TabDragFixture.centerOfAsync(window.locator(".nol-docking-preview"));
    const guide = await TabDragFixture.centerOfAsync(window.locator("[data-drop-side=Bottom][data-drop-span=Between]"));
    expect(Math.abs(preview.x - guide.x)).toBeLessThan(1);
    expect(Math.abs(preview.y - guide.y)).toBeLessThan(1);
    await window.mouse.up();

    await expect(window.locator("nol-tab-group[data-side=Bottom]")).toHaveCount(1);
    await expect(window.locator("nol-tab-group[data-side=Bottom] nol-tab")).toHaveAttribute("data-tab-key", notes);
  });

  test("the outer bottom guide docks the tab along the whole bottom, under the side docks, and the inner one between them", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const outer = window.locator(".nol-docking-outer");
    const inner = window.locator("[data-drop-side=Bottom][data-drop-span=Between]");
    const rectOf = (selector: string): Promise<{ left: number; right: number; top: number; bottom: number }> =>
      window.locator(selector).first().evaluate(t => {
        const box = t.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      });
    await TabDragFixture.startAsync(window, notes);
    await TabDragFixture.moveOverAsync(window, outer);

    await expect(outer).toHaveClass(/nol-docking-guide-chosen/);
    const workspace = await rectOf("nol-workspace");
    const preview = await rectOf(".nol-docking-preview");
    const guide = await rectOf(".nol-docking-outer");
    const innerGuide = await rectOf("[data-drop-side=Bottom][data-drop-span=Between]");
    expect(preview.right - preview.left).toBeGreaterThan(workspace.right - workspace.left - 20);
    expect(Math.abs((guide.left + guide.right) / 2 - (workspace.left + workspace.right) / 2)).toBeLessThan(1);
    expect(innerGuide.bottom).toBeLessThan(guide.top);
    await mainProcess.checkpointAsync("outer-bottom-guide-preview");
    await window.mouse.up();

    await expect.poll(() => rectOf("nol-tab-group[data-side=Bottom]").then(t => t.right - t.left)).toBeGreaterThan(workspace.right - workspace.left - 20);
    expect((await rectOf("nol-tab-group[data-side=Left]")).bottom).toBeLessThan((await rectOf("nol-tab-group[data-side=Bottom]")).top);

    await TabDragFixture.startAsync(window, clock);
    await TabDragFixture.moveOverAsync(window, inner);
    await expect(inner).toHaveClass(/nol-docking-guide-chosen/);
    await mainProcess.checkpointAsync("inner-bottom-guide-preview");
    await window.mouse.up();

    await expect.poll(async () => (await rectOf("nol-tab-group[data-side=Bottom]")).left).toBeGreaterThanOrEqual((await rectOf("nol-tab-group[data-side=Left]")).right);
    expect((await rectOf("nol-tab-group[data-side=Left]")).bottom).toBeGreaterThan((await rectOf("nol-tab-group[data-side=Bottom]")).top);
  });

  test("dropping away from every target or pressing Escape changes nothing", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const before = await describeGroupsAsync(window);

    await TabDragFixture.startAsync(window, notes);
    await TabDragFixture.moveOverAsync(window, window.locator("nol-status-bar"));
    await window.mouse.up();
    await TabDragFixture.startAsync(window, notes);
    await TabDragFixture.moveOverAsync(window, window.locator("[data-drop-side=Right]"));
    await window.keyboard.press("Escape");
    await expect(window.locator("nol-docking-guide")).toHaveCount(0);
    await window.mouse.up();

    expect(await describeGroupsAsync(window)).toEqual(before);
    await expect(window.locator(".nol-docking-preview, nol-docking-guide, .nol-drag-label")).toHaveCount(0);
  });

  test("a document's tab shows no dock guides and reorders within its group", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await TabDragFixture.startAsync(window, firstNote);
    await TabDragFixture.moveOverAsync(window, TabDragFixture.tab(window, secondNote), 30);

    await expect(window.locator(".nol-docking-side")).toHaveCount(0);
    await expect(window.locator(".nol-drag-label")).toContainText("Moving Note 1");
    await window.mouse.up();

    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, firstNote))).toEqual([secondNote, firstNote]);
  });

  test("a dock's sash resizes it by pointer and keyboard and reports its size", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const sash = window.getByRole("separator", { name: "Resize the left dock" });
    const dock = TabDragFixture.groupOf(window, notes);
    const width = (await dock.boundingBox())?.width ?? 0;
    const grip = await TabDragFixture.centerOfAsync(sash);

    await window.mouse.move(grip.x, grip.y);
    await window.mouse.down();
    await window.mouse.move(grip.x + 80, grip.y, { steps: 8 });
    await window.mouse.up();
    await expect.poll(async () => Math.round((await dock.boundingBox())?.width ?? 0)).toBe(Math.round(width + 80));

    await sash.focus();
    await window.keyboard.press("ArrowLeft");
    await expect.poll(async () => Math.round((await dock.boundingBox())?.width ?? 0)).toBe(Math.round(width + 72));
    await expect(sash).toHaveAttribute("aria-valuenow", String(Math.round(width + 72)));
  });

  test("a sash in use shows a bar as wide as its gap and as long as itself in the sash color, in light and in dark, and shows none otherwise", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const sash = window.getByRole("separator", { name: "Resize the left dock" });
    const bar = sash.locator(".nol-sash-bar");
    const colorOf = (variable: string): Promise<string> => window.evaluate(name => {
      const probe = document.createElement("div");
      probe.style.backgroundColor = `var(${name})`;
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    }, variable);

    for (const scheme of ["light", "dark"] as const) {
      await MediaFixture.emulateAsync(window, { colorScheme: scheme });
      await expect.poll(() => window.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(scheme);
      await expect(bar).toHaveCSS("opacity", "0");
      const grip = await TabDragFixture.centerOfAsync(sash);

      await window.mouse.move(grip.x, grip.y);
      await window.mouse.down();
      await window.mouse.move(grip.x + 24, grip.y, { steps: 4 });
      await expect(bar).toHaveCSS("opacity", "1");

      const outer = await sash.boundingBox();
      const inner = await bar.boundingBox();
      expect(inner).toEqual(outer);
      expect(inner?.width).toBe(4);
      await expect(bar).toHaveCSS("background-color", await colorOf("--nol-sash-active"));
      expect(await colorOf("--nol-sash-active")).toBe(await colorOf("--nol-accent"));
      await mainProcess.checkpointAsync(`sash-in-use-${scheme}`);
      await window.mouse.up();
      await window.mouse.move(grip.x + 600, grip.y + 300);
      await expect(bar).toHaveCSS("opacity", "0");
    }

    await sash.focus();
    await expect(bar).toHaveCSS("opacity", "1");
    await sash.blur();
    await expect(bar).toHaveCSS("opacity", "0");
    await expect(bar).toHaveCSS("transition-duration", "0.15s");
    await MediaFixture.emulateAsync(window, { reducedMotion: "reduce" });
    await expect(bar).toHaveCSS("transition-duration", "0s");
  });

  test("the tab menu docks a view and reorders a document from the keyboard", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await TabDragFixture.tab(window, notes).focus();
    await window.keyboard.press("Shift+F10");
    await window.getByRole("menuitem", { name: "Dock", exact: true }).click();
    await window.getByRole("menuitem", { name: "Dock at the bottom" }).click();
    await closeMenusAsync(window);

    await expect(window.locator("nol-tab-group[data-side=Bottom] nol-tab")).toHaveAttribute("data-tab-key", notes);
    await expect(TabDragFixture.tab(window, notes)).toBeFocused();

    await TabDragFixture.tab(window, firstNote).focus();
    await window.keyboard.press("Shift+F10");
    await window.getByRole("menuitem", { name: "Move right" }).click();
    await closeMenusAsync(window);
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, firstNote))).toEqual([secondNote, firstNote]);
    await expect(TabDragFixture.tab(window, firstNote)).toBeFocused();

    await window.keyboard.press("Home");
    await expect(TabDragFixture.tab(window, secondNote)).toBeFocused();
    await expect(TabDragFixture.tab(window, secondNote)).toHaveAttribute("aria-selected", "true");
  });

  test("a module hides the dock that holds its view where the person docked it, and shows the view there again with the focus inside it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const runAsync = async (text: string, command: string): Promise<void> => {
      await CommandSearchFixture.searchAsync(window, text);
      await window.locator(`.nol-search-pane [data-item="desktop.commands/${command}"]`).click();
      await expect(window.locator(".nol-search-pane")).toHaveCount(0);
    };
    const bottomsAsync = (): Promise<readonly number[]> => window.evaluate(([notesKey, documentKey]) => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      return [notesKey, documentKey].map(t => (document.querySelector(`nol-tab[data-tab-key="${t}"]`)?.closest("nol-tab-group")?.getBoundingClientRect().bottom ?? 0) / rem);
    }, [notes, firstNote]);
    await TabDragFixture.tab(window, clock).focus();
    await window.keyboard.press("Shift+F10");
    await window.getByRole("menuitem", { name: "Dock", exact: true }).click();
    await window.getByRole("menuitem", { name: "Dock at the bottom" }).click();
    await closeMenusAsync(window);
    await expect(window.locator("nol-tab-group[data-side=Bottom] nol-tab")).toHaveAttribute("data-tab-key", clock);
    await TabDragFixture.tab(window, firstNote).click();
    const docked = await bottomsAsync();

    await runAsync("Hide the clock face", "clock.hideFace");
    await expect(TabDragFixture.tab(window, clock)).toBeHidden();
    const hidden = await bottomsAsync();
    await runAsync("Show the clock face", "clock.showFace");

    await expect(window.locator("nol-tab-group[data-side=Bottom] nol-tab")).toHaveAttribute("data-tab-key", clock);
    await expect(window.locator(`[data-tab-content="${clock}"] [data-fixture-content=clock-step-up]`)).toBeFocused();
    expect(hidden.every((t, i) => t > (docked[i] ?? Infinity))).toBe(true);
    await expect.poll(() => bottomsAsync()).toEqual(docked);
  });

  test("the bottom dock spans the window under the side docks, or stays between them when chosen through its commands, and keeps that choice", async ({ mainProcess }) => {
    const sideRects = (): Promise<Readonly<Record<string, { left: number; right: number; top: number; bottom: number }>>> => mainProcess.window.locator("nol-tab-group[data-side]")
      .evaluateAll(groups => Object.fromEntries(groups.map(group => {
        const box = group.getBoundingClientRect();
        return [group.getAttribute("data-side") ?? "", { left: Math.round(box.left), right: Math.round(box.right), top: Math.round(box.top), bottom: Math.round(box.bottom) }];
      })));
    const spansWindow = async (): Promise<boolean> => {
      const rects = await sideRects();
      return [rects["Left"], rects["Bottom"]].every(t => !Object.isUndefined(t))
        && (rects["Bottom"]?.left ?? 0) <= (rects["Left"]?.left ?? 0) && (rects["Left"]?.bottom ?? 0) < (rects["Bottom"]?.top ?? 0);
    };
    const staysBetween = async (): Promise<boolean> => {
      const rects = await sideRects();
      return (rects["Bottom"]?.left ?? 0) >= (rects["Left"]?.right ?? Infinity) && (rects["Left"]?.bottom ?? 0) > (rects["Bottom"]?.top ?? Infinity);
    };
    const chooseAsync = async (command: string): Promise<void> => {
      await CommandSearchFixture.searchAsync(mainProcess.window, "bottom dock");
      await mainProcess.window.locator(`.nol-search-pane [data-item="desktop.commands/${command}"]`).click();
      await expect(mainProcess.window.locator(".nol-search-pane")).toHaveCount(0);
    };
    await TabDragFixture.tab(mainProcess.window, notes).focus();
    await mainProcess.window.keyboard.press("Shift+F10");
    await mainProcess.window.getByRole("menuitem", { name: "Dock", exact: true }).click();
    await mainProcess.window.getByRole("menuitem", { name: "Dock at the bottom" }).click();
    await closeMenusAsync(mainProcess.window);

    await expect.poll(spansWindow).toBe(true);
    await mainProcess.checkpointAsync("bottom-dock-across-the-window");
    await chooseAsync("desktop.spanBottomDock");
    await expect.poll(spansWindow).toBe(true);
    await chooseAsync("desktop.fitBottomDockBetween");
    await expect.poll(staysBetween).toBe(true);
    await mainProcess.checkpointAsync("bottom-dock-between-the-side-docks");

    await mainProcess.reopenAsync();

    await expect(TabDragFixture.tab(mainProcess.window, notes)).toBeVisible();
    await expect.poll(staysBetween).toBe(true);
    await chooseAsync("desktop.spanBottomDock");
    await expect.poll(spansWindow).toBe(true);
  });

  test("the tab menu closes the tabs to the right, the others and all of a group, and splits a view off", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await listItemAsync(window, 1);
    await window.locator("nol-tab[data-tab-key='document/notes.note/week-1']").dblclick();
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, firstNote))).toEqual([firstNote, secondNote, "document/notes.note/week-1"]);

    await TabDragFixture.tab(window, secondNote).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Close to the right" }).click();
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, firstNote))).toEqual([firstNote, secondNote]);
    await TabDragFixture.tab(window, firstNote).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Close others" }).click();
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, firstNote))).toEqual([firstNote]);
    await TabDragFixture.tab(window, firstNote).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Close all" }).click();
    await expect(window.locator("nol-tab[data-tab-key^='document/']")).toHaveCount(0);

    await TabDragFixture.tab(window, outline).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Split", exact: true }).click();
    await window.getByRole("menuitem", { name: "Split down" }).click();
    await closeMenusAsync(window);
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, outline))).toEqual([outline]);
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, notes))).toEqual([notes]);
    await expect(TabDragFixture.tab(window, outline)).toBeFocused();
  });

  test("Reset the layout, run from command search, returns the views to their default places", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const initial = await describeGroupsAsync(window);
    await TabDragFixture.dragOntoPlateAsync(window, notes, clock, "Bottom");
    await window.mouse.up();
    await expect.poll(() => describeGroupsAsync(window)).not.toEqual(initial);

    await TabDragFixture.tab(window, notes).click();
    await CommandSearchFixture.searchAsync(window, "Reset the layout");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/desktop.resetLayout");
    await window.keyboard.press("Enter");

    await expect.poll(() => describeGroupsAsync(window)).toEqual(initial);
  });

  for (const reopen of [true, false])
    test(`the layout, its splits and sizes return ${reopen ? "after reopening on the running runtime" : "after a restart that stops the runtime"} @smoke`, async ({ mainProcess }) => {
      await TabDragFixture.dragOntoPlateAsync(mainProcess.window, outline, notes, "Bottom");
      await mainProcess.window.mouse.up();
      await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(mainProcess.window, outline))).toEqual([outline]);
      await expect(TabDragFixture.tab(mainProcess.window, outline)).toBeFocused();
      const sash = mainProcess.window.getByRole("separator", { name: "Resize the right dock" });
      const size = Number(await sash.getAttribute("aria-valuenow"));
      await sash.focus();
      await mainProcess.window.keyboard.press("ArrowLeft");
      await expect(sash).toHaveAttribute("aria-valuenow", String(size + 8));
      await expect(mainProcess.window.locator("nol-split-sash")).toHaveCount(1);
      const before = await describePlacesAsync(mainProcess.window);

      await (reopen ? mainProcess.reopenAsync() : mainProcess.restartAsync());

      await expect(TabDragFixture.tab(mainProcess.window, outline)).toBeVisible();
      await expect.poll(() => describePlacesAsync(mainProcess.window)).toEqual(before);
    });

  test("a dock emptied by closing its tabs shows the panel closed there last again after a restart, by its button or its key, wherever it was docked", async ({ mainProcess }) => {
    await TabDragFixture.startAsync(mainProcess.window, outline);
    await TabDragFixture.moveOverAsync(mainProcess.window, mainProcess.window.locator("[data-drop-side=Bottom][data-drop-span=Between]"));
    await mainProcess.window.mouse.up();
    await expect(mainProcess.window.locator("nol-tab-group[data-side=Bottom] nol-tab")).toHaveAttribute("data-tab-key", outline);
    for (const key of [notes, outline, clock]) {
      await TabDragFixture.tab(mainProcess.window, key).focus();
      await mainProcess.window.keyboard.press("ControlOrMeta+KeyW");
      await expect(TabDragFixture.tab(mainProcess.window, key)).toHaveCount(0);
    }

    await mainProcess.restartAsync();
    const window = mainProcess.window;
    await expect(TabDragFixture.tab(window, firstNote)).toBeVisible();
    await expect(window.locator("nol-tab-group:not([data-side])")).toHaveCount(1);
    const button = window.locator(".nol-window-row-left-dock");
    await expect(button).toHaveAccessibleName("Show the left dock");
    await button.click();
    await expect(window.locator("nol-tab-group[data-side=Left] nol-tab")).toHaveAttribute("data-tab-key", notes);
    await window.keyboard.press(ShellKeysFixture.bottom.key);
    await expect(window.locator("nol-tab-group[data-side=Bottom] nol-tab")).toHaveAttribute("data-tab-key", outline);
    await window.keyboard.press(ShellKeysFixture.right.key);
    await expect(window.locator("nol-tab-group[data-side=Right] nol-tab")).toHaveAttribute("data-tab-key", clock);
    await expect(button).toHaveAccessibleName("Hide the left dock");
    await mainProcess.checkpointAsync("emptied-docks-shown-again");
  });

  test("a view whose module is absent keeps its place and returns there with its module", async ({ mainProcess }) => {
    await TabDragFixture.startAsync(mainProcess.window, clock);
    await TabDragFixture.moveOverAsync(mainProcess.window, mainProcess.window.locator("[data-drop-side=Bottom][data-drop-span=Between]"));
    await mainProcess.window.mouse.up();
    await expect(mainProcess.window.locator("nol-tab-group[data-side=Bottom]")).toHaveCount(1);
    const before = await describePlacesAsync(mainProcess.window);

    await mainProcess.restartAsync(() => BuildVariantFixture.swapInAsync(withoutClock));
    await expect(TabDragFixture.tab(mainProcess.window, notes)).toBeVisible();
    await expect(TabDragFixture.tab(mainProcess.window, clock)).toHaveCount(0);
    await expect(mainProcess.window.locator("nol-tab-group[data-side=Bottom]")).toHaveCount(0);

    await mainProcess.restartAsync(() => BuildVariantFixture.restoreAsync());
    await expect(TabDragFixture.tab(mainProcess.window, clock)).toBeVisible();
    await expect.poll(() => describePlacesAsync(mainProcess.window)).toEqual(before);
  });

  test("tabs, guides, the plate, the preview and sashes follow the component table", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await TabDragFixture.dragOntoPlateAsync(window, notes, clock, "Center");
    const measured = await window.evaluate(() => {
      const element = (selector: string): Element => {
        const found = document.querySelector(selector);
        if (found === null)
          throw new Error(`No ${selector} element.`);
        return found;
      };
      const style = (selector: string): CSSStyleDeclaration => getComputedStyle(element(selector));
      const box = (selector: string): DOMRect => element(selector).getBoundingClientRect();
      const probe = document.createElement("div");
      probe.style.borderTop = "1px solid var(--nol-accent)";
      probe.style.backgroundColor = "var(--nol-selected)";
      document.body.append(probe);
      const surfaces = [getComputedStyle(probe).borderTopColor, getComputedStyle(probe).backgroundColor];
      probe.remove();
      const unselected = element("nol-tab:not(.nol-tab-selected)");
      const card = unselected.closest("nol-panel-card");
      return {
        guide: [box("[data-drop-side=Left]").width, box("[data-drop-side=Left]").height, style("[data-drop-side=Left]").borderTopLeftRadius],
        plate: [style("nol-docking-plate").rowGap, style("nol-docking-plate").borderTopLeftRadius],
        preview: [style(".nol-docking-preview").borderTopWidth, style(".nol-docking-preview").borderTopLeftRadius],
        previewColors: [style(".nol-docking-preview").borderTopColor, style(".nol-docking-preview").backgroundColor],
        surfaces,
        tabHeight: unselected.getBoundingClientRect().height,
        tabColors: [getComputedStyle(unselected).color, card === null ? "" : getComputedStyle(card).backgroundColor],
        sash: box("nol-dock nol-sash").width
      };
    });
    await window.keyboard.press("Escape");
    await window.mouse.up();

    expect(measured.guide).toEqual([40, 40, "4px"]);
    expect(measured.plate).toEqual(["2px", "6px"]);
    expect(measured.preview).toEqual(["1px", "8px"]);
    expect(measured.previewColors).toEqual(measured.surfaces);
    expect(measured.tabHeight).toBeGreaterThanOrEqual(32);
    expect(ContrastFixture.measureContrast(measured.tabColors[0] ?? String.empty, measured.tabColors[1] ?? String.empty)).toBeGreaterThanOrEqual(ContrastFixture.MINIMUM_TEXT_CONTRAST);
    expect(measured.sash).toBe(4);
  });
});
