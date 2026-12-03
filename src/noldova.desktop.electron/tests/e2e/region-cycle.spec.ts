/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

class RegionCycle {
  public static whereAsync(window: Page): Promise<string> {
    return window.evaluate(() => {
      const active = document.activeElement;
      const region = active?.closest("nol-window-row, nol-toolbar-band, nol-dock, nol-tab-group, nol-status-bar") ?? null;
      if (active === null || region === null)
        return `outside ${active?.tagName ?? "none"}`;
      const side = region.getAttribute("data-side");
      return `${region.tagName.toLowerCase()}${side === null ? "" : ` ${side}`}${active.hasAttribute("data-region-start") ? " start" : ""}`;
    });
  }

  public static async pressAsync(window: Page, keys: string, count: number): Promise<string[]> {
    const seen: string[] = [];
    for (let i = 0; i < count; i++) {
      await window.keyboard.press(keys);
      seen.push(await RegionCycle.whereAsync(window));
    }
    return seen;
  }
}

test("Ctrl+F6 from a control in a document's page visits every region, passing over the docks' sashes, and brings the focus back to that control; Ctrl+Shift+F6 goes the other way", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  const start = window.locator(".nol-notes-list-item").nth(1);
  await start.evaluate(t => t.setAttribute("data-region-start", ""));
  await start.focus();

  const forward = await RegionCycle.pressAsync(window, "ControlOrMeta+F6", 6);
  const isBack = await start.evaluate(t => t === document.activeElement);
  const backward = await RegionCycle.pressAsync(window, "ControlOrMeta+Shift+F6", 6);

  expect([forward, isBack, backward]).toEqual([
    ["nol-tab-group Right", "nol-tab-group", "nol-status-bar", "nol-window-row", "nol-toolbar-band", "nol-tab-group Left start"],
    true,
    ["nol-toolbar-band", "nol-window-row", "nol-status-bar", "nol-tab-group", "nol-tab-group Right", "nol-tab-group Left start"]
  ]);
});
