/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Page } from "@playwright/test";
import type { Size } from "electron";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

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

const SMALL_SCREEN_WINDOW: Size = { width: 921, height: 648 };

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

test.describe("the browser-style document tabs in the window row", () => {
  test.use({ mainProcessVariant: BuildVariantFixture.browserTabs, mainProcessDataFiles: { "modules/notes/tab-row": String.empty } });

  test("draws equal tabs with the new-tab button after the last, no search field and no Panel actions, and keeps a 6rem drag region before the window's controls @smoke",
    async ({ mainProcess }) => {
      check(await readAsync(mainProcess.window));
      await mainProcess.checkpointAsync("title-bar-browser-tabs");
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
