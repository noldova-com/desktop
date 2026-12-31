/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import "@noldova/context.core";

import { expect } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { test } from "./fixtures/system-mouse-test.fixture.ts";
import { TitleRowFixture } from "./fixtures/title-row.fixture.ts";
import { WindowLayerFixture } from "./fixtures/window-layer.fixture.ts";

const readBoundsAsync = async (mainProcess: MainProcessFixture): Promise<Rectangle | undefined> =>
  await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds());

test.describe("a press on the title row's empty part", () => {
  test.use({ mainProcessWindowPlacement: true });

  const menu = "nol-menu";

  test("closes an open right-click menu and an open popover, sent with the system's own mouse, since one sent to the page would never meet the drag region", async ({ mainProcess, systemMouse }) => {
    const window = mainProcess.window;
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    await expect(tab).toBeVisible();
    const at = await TitleRowFixture.findEmptyPartAsync(window);

    await tab.click({ button: "right" });
    await expect(window.locator(menu)).toHaveCount(1);
    await systemMouse.pressAsync(at);
    await expect(window.locator(menu)).toHaveCount(0);

    await window.locator("button.nol-notifications-item").click();
    await expect(window.locator(".nol-notifications-popover")).toBeVisible();
    await systemMouse.pressAsync(at);
    await expect(window.locator(".nol-notifications-popover")).toHaveCount(0);
    await mainProcess.checkpointAsync("title-row-pressed");
  });

  test("closes a menu that stands in the layer above a native view", async ({ mainProcess, systemMouse }) => {
    const window = mainProcess.window;
    const layer = new WindowLayerFixture(mainProcess);
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    await expect(tab).toBeVisible();
    const at = await TitleRowFixture.findEmptyPartAsync(window);
    await layer.coverAsync({ x: 60, y: 140, width: 500, height: 300 });
    await expect(async () => {
      await tab.click({ button: "right" });
      expect(await layer.readRowsAsync(menu)).toHaveLength(1);
    }).toPass({ timeout: 20000 });

    await systemMouse.pressAsync(at);

    await expect.poll(() => layer.readRowsAsync(menu)).toEqual([]);
  });

  for (const [width, height, name] of [[921, 648, "as small as a 1024 × 768 screen opens it"], [640, 480, "of the least size"]] as const)
    test(`still closes a menu, and still has a part to press, in a window ${name}`, async ({ mainProcess, systemMouse }) => {
      const window = mainProcess.window;
      await mainProcess.useWindowAsync(width, height);
      const tab = window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]");
      await expect(tab).toBeVisible();
      const at = await TitleRowFixture.findEmptyPartAsync(window);

      await tab.click({ button: "right" });
      await expect(window.locator(menu)).toHaveCount(1);
      await systemMouse.pressAsync(at);

      await expect(window.locator(menu)).toHaveCount(0);
      await mainProcess.checkpointAsync(`title-row-window-${width}`);
    });

  test.describe("with nothing open any more", () => {
    test.skip(process.platform === "linux", "The tests' Linux screen has no window manager, which would move the window.");

    let at: IPoint;

    test.beforeEach(async ({ mainProcess, systemMouse }) => {
      const window = mainProcess.window;
      const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
      await expect(tab).toBeVisible();
      at = await TitleRowFixture.findEmptyPartAsync(window);
      await tab.click({ button: "right" });
      await expect(window.locator(menu)).toHaveCount(1);
      await systemMouse.pressAsync(at);
      await expect(window.locator(menu)).toHaveCount(0);
    });

    test("drags the window again", async ({ mainProcess, systemMouse }) => {
      const before = await readBoundsAsync(mainProcess);

      await systemMouse.dragAsync(at, { x: 40, y: 30 });

      await expect.poll(async () => {
        const after = await readBoundsAsync(mainProcess);
        return [after?.x !== before?.x, after?.y !== before?.y, after?.width === before?.width];
      }).toEqual([true, true, true]);
    });

    test("does with a double-click what the system is set to do, minimizing the window or making it larger", async ({ mainProcess, systemMouse }) => {
      const before = await readBoundsAsync(mainProcess);
      const isMinimizing = await mainProcess.application.evaluate(({ systemPreferences }) =>
        process.platform === "darwin" && systemPreferences.getUserDefault("AppleActionOnDoubleClick", "string") === "Minimize");

      await systemMouse.pressTwiceAsync(at);

      await expect.poll(async () => {
        const isMinimized = await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isMinimized());
        return [isMinimized, ((await readBoundsAsync(mainProcess))?.width ?? 0) > (before?.width ?? 0)];
      }).toEqual([isMinimizing, !isMinimizing]);
    });
  });
});
