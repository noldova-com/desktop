/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

const isMac = process.platform === "darwin";

class CloseFocus {
  public static note(window: Page, id: number): Locator {
    return window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
  }

  public static field(window: Page, id: number, name: string): Locator {
    return window.locator(`[data-tab-content="document/notes.note/${id}"]`).getByRole("textbox", { name });
  }

  public static async reachAsync(window: Page, field: Locator, key: string): Promise<void> {
    await expect(async () => {
      await window.keyboard.press(key);
      await expect(field).toBeFocused({ timeout: 1_000 });
    }).toPass();
  }

  public static whereAsync(window: Page): Promise<string> {
    return window.evaluate(() => {
      const active = document.activeElement;
      const region = active?.closest("nol-window-row, nol-toolbar-band, nol-dock, nol-tab-group, nol-status-bar") ?? null;
      if (active === null || region === null)
        return `outside ${active?.tagName.toLowerCase() ?? "none"}`;
      const side = region.getAttribute("data-side");
      return `${region.tagName.toLowerCase()}${side === null ? "" : ` ${side}`}`;
    });
  }
}

test("Ctrl+W puts the focus on the first control of the page of the tab that becomes active when that page never had it", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await CloseFocus.reachAsync(window, CloseFocus.field(window, 2, "Tag"), "F6");

  await window.keyboard.press("ControlOrMeta+KeyW");

  await expect(CloseFocus.note(window, 2)).toHaveCount(0);
  await expect(CloseFocus.field(window, 1, "Tag")).toBeFocused();
});

test("Ctrl+W puts the focus back where the page of the tab that becomes active last had it, and, once no tab is left, in the region Ctrl+F6 reaches next past the empty group", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await CloseFocus.reachAsync(window, CloseFocus.field(window, 2, "Tag"), "F6");
  await window.keyboard.press(isMac ? "Meta+Alt+ArrowLeft" : "Control+PageUp");
  await expect(CloseFocus.note(window, 1)).toBeFocused();
  await CloseFocus.reachAsync(window, CloseFocus.field(window, 1, "Tag"), "Tab");
  await window.keyboard.press("Tab");
  await expect(CloseFocus.field(window, 1, "Summary")).toBeFocused();
  await window.keyboard.press(isMac ? "Meta+Alt+ArrowRight" : "Control+PageDown");
  await expect(CloseFocus.field(window, 2, "Tag")).toBeFocused();

  await window.keyboard.press("ControlOrMeta+KeyW");
  await expect(CloseFocus.note(window, 2)).toHaveCount(0);
  await expect(CloseFocus.field(window, 1, "Summary")).toBeFocused();
  await window.keyboard.press("ControlOrMeta+KeyW");

  await expect(window.locator("nol-tab[data-tab-key^='document/']")).toHaveCount(0);
  await expect.poll(() => CloseFocus.whereAsync(window)).toBe("nol-status-bar");
});
