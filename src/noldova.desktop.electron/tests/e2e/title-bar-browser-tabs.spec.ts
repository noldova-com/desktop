/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Locator, Page } from "@playwright/test";
import type { Size } from "electron";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { test as mouseTest } from "./fixtures/system-mouse-test.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

interface IBrowserTabsGeometry {
  readonly rem: number;
  readonly tabWidths: readonly number[];
  readonly tabRegions: readonly string[];
  readonly rowEndRegions: readonly string[];
  readonly dragRegion: string;
  readonly lastTabEnd: number;
  readonly rowEndStart: number;
  readonly dragStart: number;
  readonly dragWidth: number;
  readonly tabsEnd: number;
  readonly isSearchShown: boolean;
  readonly panelActions: number;
  readonly contentEnd: number;
  readonly controlsStart: number;
}

interface ISplitRowGeometry {
  readonly tabStart: number;
  readonly tabEnd: number;
  readonly newTabStart: number;
  readonly rowEnd: number;
  readonly pageStart: number;
  readonly pageEnd: number;
  readonly panelTab: string | null;
  readonly emptyRegion: string;
}

const SMALL_SCREEN_WINDOW: Size = { width: 921, height: 648 };
const FIRST_NOTE: string = "document/notes.note/1";
const SECOND_NOTE: string = "document/notes.note/2";

async function readAsync(window: Page): Promise<IBrowserTabsGeometry> {
  await expect(window.locator("nol-window-row .nol-window-row-tabs nol-tab[data-tab-key=\"document/notes.note/1\"]")).toBeAttached();
  await expect(window.locator("nol-window-row .nol-window-row-tabs .nol-tab-group-row-end")).toBeVisible();
  await window.evaluate(async () => {
    await document.fonts.ready;
  });
  const reads: IBrowserTabsGeometry[] = [];
  await expect.poll(async () => {
    reads.push(await measureAsync(window));
    return reads.length > 1 && JSON.stringify(reads.at(-1)) === JSON.stringify(reads.at(-2));
  }, { message: "The window row's boxes should be the same in two reads in a row, once its fonts have loaded." }).toBe(true);
  const settled = reads.at(-1);
  if (Object.isUndefined(settled))
    throw new Error("The window row was never read.");
  return settled;
}

function measureAsync(window: Page): Promise<IBrowserTabsGeometry> {
  return window.evaluate(() => {
    const row = document.querySelector<HTMLElement>("nol-window-row");
    if (row === null)
      throw new Error("Nothing matches nol-window-row.");
    const one = (selector: string): DOMRect => {
      const element = row.querySelector(selector);
      if (element === null)
        throw new Error(`Nothing matches ${selector} in the window row.`);
      return element.getBoundingClientRect();
    };
    const regionAt = (x: number, y: number): string => {
      let element = document.elementFromPoint(x, y);
      while (element !== null && ["", "none"].includes(getComputedStyle(element).getPropertyValue("app-region")))
        element = element.parentElement;
      return element === null ? "none" : getComputedStyle(element).getPropertyValue("app-region");
    };
    const centre = (box: DOMRect): string => regionAt(box.left + box.width / 2, box.top + box.height / 2);
    const shown = (elements: Iterable<Element>): DOMRect[] => [...elements].map(t => t.getBoundingClientRect()).filter(t => t.width > 0 && t.height > 0);
    const tabs = shown(row.querySelectorAll(".nol-window-row-tabs nol-tab"));
    const rowEnd = one(".nol-window-row-tabs .nol-tab-group-row-end");
    const drag = one(".nol-window-row-middle");
    const overlay = navigator.windowControlsOverlay;
    const area = overlay?.visible === true ? overlay.getTitlebarAreaRect() : null;
    const drawn = shown(row.querySelectorAll("nol-window-controls"))[0];
    const ownContent = shown(row.children).filter(t => drawn === undefined || t.left < drawn.left);
    return {
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      tabWidths: tabs.map(t => Math.round(t.width * 10) / 10),
      tabRegions: tabs.map(t => centre(t)),
      rowEndRegions: shown(row.querySelectorAll(".nol-window-row-tabs .nol-tab-group-row-end button")).map(t => centre(t)),
      dragRegion: centre(drag),
      lastTabEnd: tabs.at(-1)?.right ?? Number.NaN,
      rowEndStart: rowEnd.left,
      dragStart: drag.left,
      dragWidth: drag.width,
      tabsEnd: one(".nol-window-row-tabs").right,
      isSearchShown: shown(row.querySelectorAll(".nol-window-row-search")).length > 0,
      panelActions: row.querySelectorAll(".nol-window-row-tabs .nol-tab-group-menu").length,
      contentEnd: Math.max(...ownContent.map(t => t.right)),
      controlsStart: area?.right ?? drawn?.left ?? innerWidth
    };
  });
}

function check(geometry: IBrowserTabsGeometry): void {
  const near = (actual: number, expected: number): void => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(0.5);

  expect(geometry.tabWidths.length).toBeGreaterThan(0);
  for (const width of geometry.tabWidths) {
    near(width, geometry.tabWidths[0] ?? Number.NaN);
    expect(width).toBeLessThanOrEqual(16 * geometry.rem + 0.5);
    expect(width).toBeGreaterThanOrEqual(4.5 * geometry.rem - 0.5);
  }
  near(geometry.rowEndStart, geometry.lastTabEnd);
  expect(geometry.tabRegions).toEqual(Array<string>(geometry.tabRegions.length).fill("no-drag"));
  expect(geometry.rowEndRegions.length).toBeGreaterThan(0);
  expect(geometry.rowEndRegions).toEqual(Array<string>(geometry.rowEndRegions.length).fill("no-drag"));
  expect(geometry.dragRegion).toBe("drag");
  expect(geometry.dragStart).toBeGreaterThanOrEqual(geometry.tabsEnd - 0.5);
  expect(geometry.dragWidth).toBeGreaterThanOrEqual(6 * geometry.rem - 0.5);
  expect([geometry.isSearchShown, geometry.panelActions]).toEqual([false, 0]);
  expect(geometry.contentEnd).toBeLessThanOrEqual(geometry.controlsStart + 0.5);
}

async function reopenAsync(mainProcess: MainProcessFixture, size: Size): Promise<void> {
  await test.step(`reopen the window at ${size.width} × ${size.height}, the size a 1024 × 768 screen opens it at`, async () => {
    await mainProcess.application.evaluate(({ BrowserWindow, screen }, bounds) => {
      const area = screen.getPrimaryDisplay().workArea;
      BrowserWindow.getAllWindows()[0]?.setBounds({ x: area.x, y: area.y, ...bounds });
    }, size);
    await expect.poll(() => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds())
      .then(t => [t?.width, t?.height])).toEqual([size.width, size.height]);
    await mainProcess.restartAsync();
  });
}

async function widenTitleBarAsync(mainProcess: MainProcessFixture): Promise<void> {
  const width = await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentSize()[0] ?? 0);
  await mainProcess.window.evaluate(real => {
    const overlay = navigator.windowControlsOverlay;
    const area = overlay?.visible === true ? overlay.getTitlebarAreaRect() : null;
    if (area !== null)
      document.querySelector<HTMLElement>("nol-window-row")?.style.setProperty("padding-right", `${real - area.right}px`);
  }, width);
}

function tabRow(window: Page, key: string): Locator {
  return window.locator("nol-window-row .nol-tab-group-tabs").filter({ has: TabDragFixture.tab(window, key) });
}

async function pageOfAsync(window: Page, key: string): Promise<Locator> {
  return window.locator(`nol-tab-group[data-group="${await tabRow(window, key).getAttribute("data-drop-group")}"]`);
}

async function splitAsync(window: Page): Promise<void> {
  await expect(TabDragFixture.tab(window, FIRST_NOTE)).toBeVisible();
  await expect(TabDragFixture.tab(window, SECOND_NOTE)).toBeVisible();
  const page = await pageOfAsync(window, FIRST_NOTE);
  await TabDragFixture.startAsync(window, SECOND_NOTE);
  await TabDragFixture.moveOverAsync(window, page.locator("[role=tabpanel]"));
  await TabDragFixture.moveOverAsync(window, window.locator("nol-docking-plate [data-direction=Right]"));
  await window.mouse.up();
  await expect.poll(() => TabDragFixture.tabKeysOf(tabRow(window, SECOND_NOTE))).toEqual([SECOND_NOTE]);
}

async function readRowAsync(window: Page, key: string): Promise<ISplitRowGeometry> {
  const page = await pageOfAsync(window, key);
  const pageBox = await page.boundingBox();
  const panelTab = await page.locator("[role=tabpanel]")
    .evaluate(t => document.getElementById(t.getAttribute("aria-labelledby") ?? "")?.getAttribute("data-tab-key") ?? null);
  const row = await tabRow(window, key).evaluate(t => {
    const boxes = [...t.querySelectorAll("nol-tab")].map(tab => tab.getBoundingClientRect());
    const box = t.getBoundingClientRect();
    const newTab = t.querySelector(".nol-tab-group-row-end")?.getBoundingClientRect();
    const actions = t.querySelector(".nol-tab-group-actions")?.getBoundingClientRect();
    let element = document.elementFromPoint(((newTab?.right ?? Number.NaN) + (actions?.left ?? Number.NaN)) / 2, box.top + box.height / 2);
    while (element !== null && ["", "none"].includes(getComputedStyle(element).getPropertyValue("app-region")))
      element = element.parentElement;
    return {
      tabStart: boxes.at(0)?.left ?? Number.NaN,
      tabEnd: boxes.at(-1)?.right ?? Number.NaN,
      newTabStart: newTab?.left ?? Number.NaN,
      rowEnd: box.right,
      emptyRegion: element === null ? "none" : getComputedStyle(element).getPropertyValue("app-region")
    };
  });
  return { ...row, pageStart: pageBox?.x ?? Number.NaN, pageEnd: (pageBox?.x ?? Number.NaN) + (pageBox?.width ?? Number.NaN), panelTab };
}

test.describe("the browser-style document tabs in the window row", () => {
  test.use({ mainProcessVariant: BuildVariantFixture.browserTabs, mainProcessDataFiles: { "modules/notes/tab-row": String.empty } });

  test("shows the second key wait over a page without a status bar and keeps the second key out of the field", async ({ mainProcess }, testInfo) => {
    const window = mainProcess.window;
    const hint = window.locator(".nol-shortcut-hint");
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await window.locator("[data-fixture-content=notes-list]").click();
    await window.keyboard.press("ControlOrMeta+KeyB");
    await window.keyboard.press("ControlOrMeta+Alt+KeyB");
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeHidden();
    await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "position: absolute; inset: 0"));
    await expect(window.locator("nol-status-bar")).toHaveCount(0);
    await PageBridgeFixture.evaluateAsync(window, t => t.request("desktop.setSetting", { name: "desktop.keyBindings", value: { "notes.newNote": "Mod+E D" } }));
    await menus.clickAsync(220, 12, "left");
    await expect.poll(() => menus.readAsync("document.activeElement?.id")).toBe("field");
    await menus.readAsync("document.addEventListener('keydown', event => document.body.dataset.lastCode = event.code)");
    const pressAsync = (key: string): Promise<void> => mainProcess.application.evaluate(({ webContents }, [url, keyCode]) => {
      const page = webContents.getAllWebContents().find(t => t.getURL() === url);
      if (page === undefined)
        throw new Error("The page is missing.");
      for (const type of ["keyDown", "keyUp"] as const)
        page.sendInputEvent({ type, keyCode, modifiers: keyCode === "E" ? [process.platform === "darwin" ? "meta" : "control"] : [] });
    }, [menus.origin + "/menus", key] as const);
    const page = window.locator("webview").first();
    const before = await page.boundingBox();
    await pressAsync("E");
    await expect(hint).toHaveText(process.platform === "darwin" ? "⌘E, …" : "Ctrl+E, …");
    await expect(hint).toBeVisible();
    expect(await page.boundingBox()).toEqual(before);
    const box = await hint.boundingBox();
    if (before === null || box === null)
      throw new Error("The page and the shortcut hint must both be visible.");
    const overlap = (start: number, size: number, other: number, length: number): number =>
      Math.min(start + size, other + length) - Math.max(start, other);
    expect(overlap(before.x, before.width, box.x, box.width)).toBeGreaterThan(0);
    expect(overlap(before.y, before.height, box.y, box.height)).toBeGreaterThan(0);
    await testInfo.attach("waiting-over-page", { body: await window.screenshot(), contentType: "image/png" });
    await pressAsync("X");
    await expect(hint).toBeHidden();
    expect(await menus.readAsync("document.getElementById('field').value")).toBe("size");
    expect(await menus.readAsync("document.body.dataset.lastCode ?? null")).toBeNull();
    await pressAsync("X");
    await expect.poll(() => menus.readAsync("document.body.dataset.lastCode")).toBe("KeyX");
  });

  test("draws equal tabs with the new-tab button after the last, no search field and no Panel actions, and keeps a 6rem drag region before the window's controls @smoke",
    async ({ mainProcess }) => {
      check(await readAsync(mainProcess.window));
      await mainProcess.checkpointAsync("title-bar-browser-tabs");
    });

  test("keeps both pages' tabs above their own page while the gap is dragged, names each page by its tab and leaves the row's empty parts to drag by @smoke",
    async ({ mainProcess }) => {
      const window = mainProcess.window;
      await widenTitleBarAsync(mainProcess);
      await splitAsync(window);
      const sash = window.getByRole("separator", { name: "Resize the pane on the left" });
      const grip = await TabDragFixture.centerOfAsync(sash);
      const offsets: number[] = [];
      const ends: boolean[] = [];

      const before = await readRowAsync(window, SECOND_NOTE);
      await window.mouse.move(grip.x, grip.y);
      await window.mouse.down();
      for (const distance of [-60, 80, 20]) {
        await window.mouse.move(grip.x + distance, grip.y, { steps: 4 });
        const [first, second] = [await readRowAsync(window, FIRST_NOTE), await readRowAsync(window, SECOND_NOTE)];
        offsets.push(second.tabStart - second.pageStart);
        ends.push(first.rowEnd <= first.pageEnd + 0.5);
      }
      await window.mouse.up();
      const after = await readRowAsync(window, SECOND_NOTE);
      await mainProcess.checkpointAsync("title-bar-browser-tabs-split");

      expect(after.pageStart).toBeGreaterThan(before.pageStart + 10);
      for (const offset of offsets)
        expect(offset).toBeCloseTo(before.tabStart - before.pageStart, 0);
      expect(Math.abs(before.tabStart - before.pageStart)).toBeLessThanOrEqual(4);
      expect(ends).toEqual([true, true, true]);
      expect(after.newTabStart).toBeCloseTo(after.tabEnd, 0);
      expect([before.panelTab, (await readRowAsync(window, FIRST_NOTE)).panelTab]).toEqual([SECOND_NOTE, FIRST_NOTE]);
      expect([before.emptyRegion, after.emptyRegion]).toEqual(["drag", "drag"]);
    });

  test("moves a tab into the other page's row and to the empty part beside its tabs, and visits both pages with the region keys", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await widenTitleBarAsync(mainProcess);
    await splitAsync(window);
    const whereAsync = (): Promise<string | null> => window.evaluate(() => {
      const region = document.activeElement?.closest("nol-window-row, nol-toolbar-band, nol-dock, nol-tab-group") ?? null;
      return region === null ? null : region.getAttribute("data-group") ?? region.tagName.toLowerCase();
    });
    const groups = await Promise.all([FIRST_NOTE, SECOND_NOTE].map(t => tabRow(window, t).getAttribute("data-drop-group")));
    await TabDragFixture.tab(window, FIRST_NOTE).focus();
    const visited: Record<string, (string | null)[]> = { "ControlOrMeta+F6": [], "ControlOrMeta+Shift+F6": [] };
    for (const [key, places] of Object.entries(visited))
      for (let count = 0; count < 12 && (places.length < 2 || places.at(-1) !== places[0]); count++) {
        await window.keyboard.press(key);
        places.push(await whereAsync());
      }
    const forward = visited["ControlOrMeta+F6"]?.slice(1) ?? [];

    await TabDragFixture.startAsync(window, FIRST_NOTE);
    const second = TabDragFixture.tab(window, SECOND_NOTE);
    await TabDragFixture.moveOverAsync(window, second, -0.4 * await second.evaluate(t => t.getBoundingClientRect().width));
    await window.mouse.up();
    await expect.poll(() => TabDragFixture.tabKeysOf(tabRow(window, SECOND_NOTE))).toEqual([FIRST_NOTE, SECOND_NOTE]);
    await splitAsync(window);
    const end = await readRowAsync(window, FIRST_NOTE);
    await TabDragFixture.startAsync(window, SECOND_NOTE);
    await window.mouse.move(end.newTabStart + 60, (await TabDragFixture.centerOfAsync(TabDragFixture.tab(window, FIRST_NOTE))).y, { steps: 6 });
    await window.mouse.up();

    await expect.poll(() => TabDragFixture.tabKeysOf(tabRow(window, FIRST_NOTE))).toEqual([FIRST_NOTE, SECOND_NOTE]);
    expect(forward.filter(t => groups.includes(t))).toEqual(groups);
    expect(forward).toContain("nol-window-row");
    expect(visited["ControlOrMeta+Shift+F6"]?.slice(1).toReversed().filter(t => groups.includes(t))).toEqual(groups);
  });

  test("keeps the card of a new group open when its name takes so much room that the row scrolls by itself, and gives the group the typed name", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const tabs = window.locator("nol-window-row nol-tab");
    const row = window.locator("nol-window-row .nol-tab-group-scroller");
    await expect(tabs).toHaveCount(2);
    await widenTitleBarAsync(mainProcess);
    let width = 640;
    await mainProcess.useViewportAsync(width, 480);
    for (let count = 3; count <= 10; count++) {
      await window.locator("nol-window-row .nol-tab-group-row-end").getByRole("button", { name: "New tab" }).click();
      await expect(tabs).toHaveCount(count);
    }
    await expect.poll(() => row.evaluate(t => t.scrollLeft)).toBeGreaterThan(0);
    const missingAsync = (): Promise<number> => row.evaluate(async t => {
      for (let frame = 0; frame < 3; frame++)
        await new Promise(resolve => {
          requestAnimationFrame(resolve);
        });
      return t.scrollWidth - t.clientWidth;
    });
    for (let missing = await missingAsync(); missing > 0; missing = await missingAsync()) {
      width += missing + 2;
      expect(width).toBeLessThan(2000);
      await mainProcess.useViewportAsync(width, 480);
    }
    expect(await row.evaluate(t => t.scrollLeft)).toBe(0);

    await tabs.last().click({ button: "right" });
    await window.getByRole("menuitem", { name: "Add to group" }).click();
    await window.getByRole("menuitem", { name: "New group" }).click();
    const field = window.locator(".nol-tab-set-card .nol-tab-set-field");
    await expect(field).toBeFocused();
    await expect.poll(() => row.evaluate(t => t.scrollLeft)).toBeGreaterThan(0);
    await window.keyboard.type("Trip");
    await expect(field).toHaveValue("Trip");
    await mainProcess.checkpointAsync("title-bar-browser-tabs-new-group");
    await window.keyboard.press("Enter");

    await expect(field).toHaveCount(0);
    await expect(window.locator("nol-window-row .nol-tab-set-name")).toHaveText("Trip");
  });

  test("keeps the equal tabs, the new-tab button after them and the 6rem drag region in a window a small screen opens", async ({ mainProcess }) => {
    await reopenAsync(mainProcess, SMALL_SCREEN_WINDOW);

    check(await readAsync(mainProcess.window));
  });

  test("leaves out the row's own buttons and the status bar, and shows the bell in the row only until its notifications are read and the focus is elsewhere, or once the View menu opens its list", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const bell = window.locator("nol-window-row button.nol-notifications-item");
    await expect(bell.locator(".nol-notifications-count")).toHaveText("3");
    await expect(window.locator(".nol-window-row-left-dock, .nol-window-row-back, .nol-window-row-forward, .nol-window-row-settings")).toHaveCount(0);
    await expect(window.locator("nol-status-bar")).toHaveCount(0);

    await bell.click();
    await expect(window.locator(".nol-notifications-popover .nol-notifications-row")).toHaveCount(3);
    await expect(bell.locator(".nol-notifications-count")).toHaveCount(0);
    await window.keyboard.press("Escape");
    await expect(window.locator(".nol-notifications-popover")).toHaveCount(0);
    await expect(bell).toBeFocused();
    await window.locator("[data-fixture-content=notes-list]").click();

    await expect(bell).toHaveCount(0);
    check(await readAsync(window));

    if (process.platform === "darwin")
      await mainProcess.application.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("desktop.view/desktop.notifications/0")?.click());
    else {
      await window.locator("nol-menu-bar").getByRole("menuitem", { name: "View" }).click();
      await window.locator(".cdk-overlay-container nol-menu.nol-place-menu").last().getByRole("menuitem", { name: "Notifications" }).click();
    }

    await expect(window.locator(".nol-notifications-popover .nol-notifications-row")).toHaveCount(3);
    await expect(window.locator(".nol-notifications-popover").getByRole("checkbox", { name: "Do not disturb" })).toBeVisible();
    await expect(bell).toHaveCount(1);
  });

  test.describe("with a document that says what shows while none is open", () => {
    test.use({ mainProcessDataFiles: { "modules/notes/tab-row": String.empty, "modules/notes/no-document": String.empty } });

    test("keeps the new-tab button in the row after the last tab closed, shows the document's own content with the focus in it, and opens a tab from the button", async ({ mainProcess }) => {
      const window = mainProcess.window;
      const tabs = window.locator("nol-window-row nol-tab");
      const content = window.locator("nol-placeholder-content");
      const button = window.locator("nol-window-row .nol-tab-group-row-end").getByRole("button", { name: "New tab" });
      await expect(tabs).toHaveCount(2);
      await expect(content).toHaveCount(0);

      for (const id of [2, 1]) {
        const tab = window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
        await tab.focus();
        await window.keyboard.press("ControlOrMeta+KeyW");
        await expect(tab).toHaveCount(0);
      }

      await expect(content.getByRole("button", { name: "New note" })).toBeFocused();
      await expect(button).toBeVisible();
      await mainProcess.checkpointAsync("title-bar-browser-tabs-none");
      await button.click();
      await expect(tabs).toHaveCount(1);
      await expect(content).toHaveCount(0);
    });
  });

  test("still opens Settings by its key without the row's button", async ({ mainProcess }) => {
    await mainProcess.window.locator("[data-fixture-content=notes-list]").click();

    await mainProcess.window.keyboard.press("ControlOrMeta+Comma");

    await expect(mainProcess.window.locator("nol-settings")).toBeVisible();
  });
});

mouseTest.describe("the browser's tabs in a panel with Auto-hide", () => {
  mouseTest.use({ mainProcessVariant: BuildVariantFixture.browserTabs, mainProcessWindowPlacement: true });

  mouseTest("leaves the keyboard in the page's field when the pointer opens it, and takes it on a press on its strip's image", async ({ mainProcess, systemMouse }) => {
    const window = mainProcess.window;
    const over = window.locator("nol-tab-group[data-side=Left][data-over]");
    const strip = window.locator("nol-dock[data-side=Left] .nol-dock-strip");
    const page = window.locator("webview").first();
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const typeAsync = async (keyCode: string, length: number): Promise<void> => {
      expect(await menus.readFocusAsync()).toBe(`${menus.origin}/menus`);
      await mainProcess.application.evaluate(({ webContents }, key) => {
        const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        for (const type of ["keyDown", "char", "keyUp"] as const)
          first?.sendInputEvent({ type, keyCode: key });
      }, keyCode);
      await expect.poll(() => menus.readAsync("document.getElementById('field').value.length")).toBe(length);
    };
    await PageBridgeFixture.evaluateAsync(window, t => t.request("desktop.setSetting", { name: "desktop.tabsSide", value: "Panel" }));
    await expect(window.locator("nol-tab-group[data-side=Left] nol-tab-list nol-tab").first()).toBeVisible();
    await window.locator("nol-tab-group[data-side=Left]").getByRole("tab", { name: "Tabs", exact: true }).click({ button: "right" });
    await window.locator(".cdk-overlay-container").getByRole("menuitemcheckbox", { name: "Auto-hide" }).click();
    await expect(window.locator("nol-tab-group[data-side=Left]")).toHaveCount(0);
    const shown = await TabDragFixture.boxOfAsync(page);
    await systemMouse.moveAsync({ x: Math.round(shown.x + shown.width - 40), y: Math.round(shown.y + shown.height / 2) });
    await expect(window.locator(".nol-dock-outside")).toHaveCount(0);
    await systemMouse.pressAsync({ x: Math.round(shown.x + 240), y: Math.round(shown.y + 12) });
    await expect.poll(() => menus.readFocusAsync()).toBe(`${menus.origin}/menus`);
    await expect.poll(() => menus.readAsync("document.activeElement?.id")).toBe("field");
    await typeAsync("a", 5);

    const place = await TabDragFixture.boxOfAsync(strip);
    await systemMouse.moveAsync({ x: Math.round(place.x + place.width / 2), y: Math.round(place.y + place.height - 60) });
    await systemMouse.moveAsync({ x: Math.round(place.x + place.width / 2), y: Math.round(place.y + place.height - 64) });
    await expect(over).toHaveCount(1);
    await typeAsync("b", 6);

    await systemMouse.moveAsync({ x: Math.round(shown.x + shown.width - 40), y: Math.round(shown.y + shown.height / 2) });
    await expect(over).toHaveCount(0);
    await typeAsync("c", 7);

    await systemMouse.pressAsync(await TabDragFixture.centerOfAsync(strip.locator(".nol-dock-strip-view").first()));
    await expect(over).toHaveCount(1);
    await expect.poll(() => menus.readFocusAsync()).toBeNull();
  });
});
