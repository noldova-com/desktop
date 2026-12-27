/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";
import type { Rectangle } from "electron";

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { SystemMouse } from "./fixtures/system-mouse.ts";
import { WindowLayerFixture } from "./fixtures/window-layer.fixture.ts";

const readBoundsAsync = async (mainProcess: MainProcessFixture): Promise<Rectangle | undefined> =>
  await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds());

const findEmptyPartAsync = async (window: Page): Promise<IPoint> => {
  const parts: (IPoint | null)[] = [];
  await expect.poll(async () => {
    parts.push(await window.evaluate(() => {
      const row = document.querySelector("nol-window-row");
      if (row === null)
        return null;
      const { left, right, top, height } = row.getBoundingClientRect();
      const { paddingLeft, paddingRight } = getComputedStyle(row);
      const [start, end] = [left + Number.parseFloat(paddingLeft), right - Number.parseFloat(paddingRight)];
      const y = Math.round(top + height / 2);
      const isEmpty = (x: number): boolean => {
        for (let element = document.elementFromPoint(x, y); element !== row; element = element.parentElement)
          if (element === null || getComputedStyle(element).getPropertyValue("app-region") === "no-drag")
            return false;
        return true;
      };
      for (let x = Math.round(end) - 12; x > start + 12; x -= 4)
        if ([-12, -6, 0, 6, 12].every(t => isEmpty(x + t)))
          return { x, y };
      return null;
    }));
    return parts.at(-1);
  }, { message: "The title row should have a part that drags the window." }).not.toBeNull();
  return parts.at(-1) ?? { x: 0, y: 0 };
};

test.describe("a press on the title row's empty part", () => {
  test.use({ mainProcessWindowPlacement: true });

  const menu = "nol-menu";

  test("closes an open right-click menu and an open popover, sent with the system's own mouse, since one sent to the page would never meet the drag region", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mouse = new SystemMouse(mainProcess);
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    await expect(tab).toBeVisible();
    const at = await findEmptyPartAsync(window);

    await tab.click({ button: "right" });
    await expect(window.locator(menu)).toHaveCount(1);
    await mouse.pressAsync(at);
    await expect(window.locator(menu)).toHaveCount(0);

    await window.locator("button.nol-notifications-item").click();
    await expect(window.locator(".nol-notifications-popover")).toBeVisible();
    await mouse.pressAsync(at);
    await expect(window.locator(".nol-notifications-popover")).toHaveCount(0);
  });

  test("closes a menu that stands in the layer above a native view", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const layer = new WindowLayerFixture(mainProcess);
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    await expect(tab).toBeVisible();
    const at = await findEmptyPartAsync(window);
    await layer.coverAsync({ x: 60, y: 140, width: 500, height: 300 });
    await expect(async () => {
      await tab.click({ button: "right" });
      expect(await layer.readRowsAsync(menu)).toHaveLength(1);
    }).toPass({ timeout: 20000 });

    await new SystemMouse(mainProcess).pressAsync(at);

    await expect.poll(() => layer.readRowsAsync(menu)).toEqual([]);
  });

  test("still drags the window and maximizes it with a double-click once the menu has closed", async ({ mainProcess }) => {
    test.skip(process.platform === "linux", "The tests' Linux screen has no window manager, which would move the window.");
    const window = mainProcess.window;
    const mouse = new SystemMouse(mainProcess);
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    await expect(tab).toBeVisible();
    const at = await findEmptyPartAsync(window);
    await tab.click({ button: "right" });
    await expect(window.locator(menu)).toHaveCount(1);
    await mouse.pressAsync(at);
    await expect(window.locator(menu)).toHaveCount(0);
    const before = await readBoundsAsync(mainProcess);

    await mouse.dragAsync(at, { x: 40, y: 30 });

    await expect.poll(async () => {
      const after = await readBoundsAsync(mainProcess);
      return [after?.x !== before?.x, after?.y !== before?.y, after?.width === before?.width];
    }).toEqual([true, true, true]);
    const moved = await readBoundsAsync(mainProcess);

    await mouse.pressTwiceAsync(at);

    await expect.poll(async () => ((await readBoundsAsync(mainProcess))?.width ?? 0) > (moved?.width ?? 0)).toBe(true);
  });
});
