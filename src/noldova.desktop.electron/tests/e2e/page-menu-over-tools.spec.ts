/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Locator } from "@playwright/test";

import { ElementNotVisibleException } from "./exceptions/element-not-visible.exception.ts";
import { DeveloperToolsFixture } from "./fixtures/developer-tools.fixture.ts";
import { expect } from "./fixtures/main-process-test.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { SystemFocusFixture } from "./fixtures/system-focus.fixture.ts";
import { test } from "./fixtures/system-mouse-test.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";
import { WindowLayerFixture } from "./fixtures/window-layer.fixture.ts";

test.describe("menus over docked developer tools", () => {
  test.use({ mainProcessWindowPlacement: true });

  const menu = "nol-menu";
  const label = ".nol-place-menu .nol-menu-item-label";

  async function findPointAsync(target: Locator, x?: number, y?: number): Promise<IPoint> {
    const box = await target.boundingBox();
    if (Object.isNull(box))
      throw new ElementNotVisibleException();
    return { x: Math.round(box.x + (x ?? box.width / 2)), y: Math.round(box.y + (y ?? box.height / 2)) };
  }

  for (const dock of ["Bottom", "Right", "Left"])
    test(`with the tools at the ${dock.toLowerCase()}, a menu of the page or the window stays until the person closes it, and each row of the page's menu works`, async ({ mainProcess, systemMouse }) => {
      test.setTimeout(180000);
      await mainProcess.useWindowAsync(1100, 740);
      const window = mainProcess.window;
      const layer = new WindowLayerFixture(mainProcess);
      const tools = new DeveloperToolsFixture(mainProcess);
      const page = window.locator("webview").first();
      const area = window.locator(".nol-web-view-tools");
      await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the inspecting page");
      await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "min-height: 15rem"));
      await menus.openPageAsync("/fields", "Fields");
      const field = "document.getElementById(\"plain\")";
      const copyAsync = (text: string): Promise<void> => mainProcess.application.evaluate(({ clipboard }, copied) => clipboard.writeText(copied), text);
      const readClipboardAsync = (): Promise<string> => mainProcess.application.evaluate(({ clipboard }) => clipboard.readText());
      const showAsync = async (at: IPoint): Promise<void> => {
        await systemMouse.pressSecondaryAsync(at);
        await layer.waitForKeyboardAsync();
      };
      const expectClosedAsync = async (): Promise<void> => {
        await expect.poll(() => layer.readRowsAsync(menu)).toEqual([]);
        await expect.poll(async () => (await layer.readViewsAsync()).filter(t => t === "layer shown true")).toEqual([]);
      };
      const typeAsync = async (key: string, expected: string): Promise<void> => {
        await expect.poll(() => menus.readAsync(`document.hasFocus() && document.activeElement === ${field}`)).toBe(true);
        await window.keyboard.press(key);
        await expect.poll(() => menus.readAsync(`${field}.value`)).toBe(expected);
      };
      const chooseAsync = async (row: string, x: number, y: number): Promise<void> => {
        await showAsync(await findPointAsync(page, x, y));
        expect(await layer.readRowsAsync(label)).toContain(row);
        await systemMouse.pressAsync(await layer.findRowAsync(label, row));
        await expectClosedAsync();
      };

      expect(await tools.dockAsync(await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty, dock)).toBe(true);
      await tools.waitUntilOpenAsync();
      await expect.poll(async () => {
        const place = await area.locator(":scope > :last-child").boundingBox();
        const box = await tools.readBoxAsync();
        return !Object.isNull(place) && !Object.isNull(box) && box.isShown && Math.max(Math.abs(box.x - place.x), Math.abs(box.y - place.y)) < 1;
      }).toBe(true);
      await SystemFocusFixture.useAsync(window);

      await menus.readAsync(`${field}.focus(); ${field}.select()`);
      await copyAsync("seeds");
      await chooseAsync("Paste", 20, 12);
      await typeAsync("x", "seedsx");
      await menus.readAsync(`${field}.select()`);
      await showAsync(await findPointAsync(page, 20, 12));
      await layer.pressAsync("Escape");
      await expectClosedAsync();
      await typeAsync("y", "y");
      await menus.readAsync(`${field}.value = "seeds"`);
      await menus.readAsync(`${field}.setSelectionRange(0, 0)`);
      await chooseAsync("Select all", 20, 12);
      await expect.poll(() => menus.readAsync(`${field}.selectionEnd - ${field}.selectionStart`)).toBe(5);
      await copyAsync("none");
      await chooseAsync("Copy", 20, 12);
      await expect.poll(readClipboardAsync).toBe("seeds");
      await copyAsync("none");
      await chooseAsync("Cut", 20, 12);
      await expect.poll(async () => [await readClipboardAsync(), await menus.readAsync(`${field}.value`)]).toEqual(["seeds", String.empty]);
      await chooseAsync("Copy page address", 20, 80);
      await expect.poll(readClipboardAsync).toBe(`${menus.origin}/fields`);
      await chooseAsync("Inspect", 20, 12);
      await expect.poll(() => tools.readSelectionAsync()).toContain("plain");

      await showAsync(await findPointAsync(page, 20, 80));
      expect(await layer.readRowsAsync(menu)).toHaveLength(1);
      await systemMouse.pressAsync(await findPointAsync(area));
      await expectClosedAsync();

      await showAsync(await findPointAsync(page, 20, 80));
      await layer.leaveWindowAsync();
      await expectClosedAsync();

      await showAsync(await findPointAsync(window.locator("nol-tab[data-tab-key=\"view/notes.list\"]")));
      await layer.pressAsync("Right");
      await expect.poll(() => layer.readWholeAsync(menu)).toEqual([true, true]);
      await layer.pressAsync("Escape");
      await layer.pressAsync("Escape");
      await expectClosedAsync();
      await mainProcess.checkpointAsync(`page-menu-over-tools-${dock.toLowerCase()}`);
    });
});
