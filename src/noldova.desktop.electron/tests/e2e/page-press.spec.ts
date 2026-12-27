/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator, Page } from "@playwright/test";

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

const openPopoverAsync = async (window: Page): Promise<Locator> => {
  await window.locator("button.nol-notifications-item").click();
  return window.locator(".nol-notifications-popover");
};

const openTabMenuAsync = async (window: Page): Promise<Locator> => {
  await window.locator("nol-tab[data-tab-key=\"view/notes.list\"]").click({ button: "right" });
  return window.locator("nol-menu");
};

test.describe("a press in a web page", () => {
  test("closes an open popover and an open menu of the window, and reaches the page, which has the focus then", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await menus.readAsync("globalThis.presses = 0; addEventListener('mousedown', t => { globalThis.presses += Number(t.isTrusted); }, true); true");
    let presses = 0;

    for (const openAsync of [openPopoverAsync, openTabMenuAsync]) {
      const pane = await openAsync(window);
      await expect(pane).toBeVisible();

      await menus.clickAsync(110, 10, "left");

      await expect(pane).toHaveCount(0);
      presses += 1;
      await expect.poll(() => menus.readAsync("globalThis.presses")).toBe(presses);
      await expect.poll(() => menus.readFocusAsync()).toBe(`${menus.origin}/menus`);
      await expect.poll(() => window.evaluate(() => document.activeElement?.tagName)).toBe("WEBVIEW");
    }
  });

  test("closes nothing when it is an agent's", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await menus.readAsync("globalThis.presses = 0; addEventListener('mousedown', () => { globalThis.presses += 1; }, true); true");
    const popover = await openPopoverAsync(window);
    await expect(popover).toBeVisible();

    await PageBridgeFixture.payloadAsync(window, "pages.click", { view: 0, x: 110, y: 10 });

    await expect.poll(() => menus.readAsync("globalThis.presses")).toBe(1);
    await expect(popover).toBeVisible();
    await mainProcess.checkpointAsync("popover-over-page");
    await menus.clickAsync(110, 10, "left");
    await expect(popover).toHaveCount(0);
  });
});
