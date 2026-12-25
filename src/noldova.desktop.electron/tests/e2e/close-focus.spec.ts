/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";

class CloseFocus {
  public static field(window: Page, id: number, name: string): Locator {
    return window.locator(`[data-tab-content="document/notes.note/${id}"]`).getByRole("textbox", { name });
  }

  public static async reachNoteAsync(window: Page): Promise<void> {
    const focused = window.locator(":focus");
    await window.keyboard.press("F6");
    await expect.poll(() => CloseFocus.whereAsync(window)).toBe("nol-window-row");
    await window.keyboard.press("F6");
    await expect(focused).toHaveAccessibleName("New note");
    await window.keyboard.press("F6");
    await expect(focused).toHaveAccessibleName(/^Meeting notes, week/);
    await window.keyboard.press("F6");
    await expect(focused).toHaveAccessibleName("Step up");
    await window.keyboard.press("F6");
    await expect(ShellKeysFixture.tag(window, 2)).toBeFocused();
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
  await CloseFocus.reachNoteAsync(window);

  await window.keyboard.press("ControlOrMeta+KeyW");

  await expect(ShellKeysFixture.note(window, 2)).toHaveCount(0);
  await expect(ShellKeysFixture.tag(window, 1)).toBeFocused();
});

test("Ctrl+W puts the focus back where the page of the tab that becomes active last had it, and, once no tab is left, in the region Ctrl+F6 reaches next past the empty group", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await CloseFocus.reachNoteAsync(window);
  await window.keyboard.press(ShellKeysFixture.isMac ? "Meta+Alt+ArrowLeft" : "Control+PageUp");
  await expect(ShellKeysFixture.note(window, 1)).toBeFocused();
  await window.keyboard.press("Tab");
  await expect(window.locator(":focus")).toHaveAccessibleName("Panel actions");
  await window.keyboard.press("Tab");
  await expect(ShellKeysFixture.tag(window, 1)).toBeFocused();
  await window.keyboard.press("Tab");
  await expect(CloseFocus.field(window, 1, "Summary")).toBeFocused();
  await window.keyboard.press(ShellKeysFixture.isMac ? "Meta+Alt+ArrowRight" : "Control+PageDown");
  await expect(ShellKeysFixture.tag(window, 2)).toBeFocused();

  await window.keyboard.press("ControlOrMeta+KeyW");
  await expect(ShellKeysFixture.note(window, 2)).toHaveCount(0);
  await expect(CloseFocus.field(window, 1, "Summary")).toBeFocused();
  await window.keyboard.press("ControlOrMeta+KeyW");

  await expect(window.locator("nol-tab[data-tab-key^='document/']")).toHaveCount(0);
  await expect.poll(() => CloseFocus.whereAsync(window)).toBe("nol-status-bar");
  await mainProcess.checkpointAsync("close-focus-no-tab-left");
});
