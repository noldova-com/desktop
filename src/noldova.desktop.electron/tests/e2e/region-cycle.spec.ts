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
      const name = active.hasAttribute("data-region-start") ? "start" : active.getAttribute("aria-label") ?? active.getAttribute("data-tab-key") ?? (active.textContent ?? "").trim();
      return `${region.tagName.toLowerCase()}${side === null ? "" : ` ${side}`}: ${active.tagName.toLowerCase()} ${name}`;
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
  const right = "nol-tab-group Right: button Step up";
  const page = "nol-tab-group: input Tag";
  const status = "nol-status-bar: button timerNo ticks";
  const row = process.platform === "darwin" ? "nol-window-row: button Hide the left dock" : "nol-window-row: button File";
  const band = "nol-toolbar-band: button New note";
  const back = "nol-tab-group Left: button start";

  expect([forward, isBack, backward]).toEqual([
    [right, page, status, row, band, back],
    true,
    [band, row, status, page, right, back]
  ]);
  await mainProcess.checkpointAsync("region-cycle-back-at-start");
});
