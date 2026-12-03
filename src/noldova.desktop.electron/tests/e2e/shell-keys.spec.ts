/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator, Page } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

const isMac = process.platform === "darwin";

function note(window: Page, id: number): Locator {
  return window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
}

function tag(window: Page, id: number): Locator {
  return window.locator(`[data-tab-content="document/notes.note/${id}"]`).getByRole("textbox", { name: "Tag" });
}

function isCollapsedAsync(window: Page, side: string): Promise<boolean> {
  return window.locator(`nol-dock[data-side=${side}]`).evaluate(t => t.classList.contains("nol-dock-collapsed"));
}

test.describe("the shell's keys", () => {
  test("move between a group's tabs both ways and wrap, each tab back on the field its note last focused or on itself, close the tab, and show or hide each dock", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await note(window, 2).click();
    await expect(tag(window, 2)).toBeFocused();
    await note(window, 2).focus();
    await expect(note(window, 2)).toBeFocused();

    await window.keyboard.press("Control+Tab");
    await expect(note(window, 1)).toBeFocused();
    await expect(note(window, 1)).toHaveAttribute("aria-selected", "true");
    await window.keyboard.press(isMac ? "Meta+Alt+ArrowRight" : "Control+PageDown");
    await expect(tag(window, 2)).toBeFocused();
    await window.keyboard.press("Control+Shift+Tab");
    await expect(note(window, 1)).toBeFocused();
    await window.keyboard.press(isMac ? "Meta+Alt+ArrowLeft" : "Control+PageUp");
    await expect(tag(window, 2)).toBeFocused();
    await expect(note(window, 2)).toHaveAttribute("aria-selected", "true");

    await window.keyboard.press("ControlOrMeta+KeyW");
    await expect(note(window, 2)).toHaveCount(0);
    await expect(note(window, 1)).toBeFocused();

    for (const [key, side] of [["ControlOrMeta+KeyB", "Left"], ["ControlOrMeta+KeyJ", "Bottom"], ["ControlOrMeta+Alt+KeyB", "Right"]] as const) {
      const collapsed = await isCollapsedAsync(window, side);
      await window.keyboard.press(key);
      await expect.poll(() => isCollapsedAsync(window, side)).toBe(!collapsed);
      await window.keyboard.press(key);
      await expect.poll(() => isCollapsedAsync(window, side)).toBe(collapsed);
    }
    await mainProcess.checkpointAsync("shell-keys");
  });

  test("the tab menu and command search show the keys by the platform's convention", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await note(window, 2).click();
    await expect(tag(window, 2)).toBeFocused();
    await note(window, 2).focus();
    await expect(note(window, 2)).toBeFocused();

    await window.keyboard.press("Shift+F10");
    await expect(window.locator(".cdk-overlay-container button[data-command='desktop.closeTab'] .nol-menu-item-shortcut")).toHaveText(isMac ? "⌘W" : "Ctrl+W");
    await window.keyboard.press("Escape");
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(0);

    await CommandSearchFixture.searchAsync(window, "tab");
    const row = (name: string): Locator => window.locator(`.nol-search-pane [data-item="desktop.commands/${name}"] .nol-quick-input-key`);
    await expect(row("desktop.nextTab")).toHaveText(isMac ? "⌃⇥" : "Ctrl+Tab");
    await expect(row("desktop.previousTab")).toHaveText(isMac ? "⌃⇧⇥" : "Ctrl+Shift+Tab");
    await window.keyboard.press("Escape");
  });

  test("a dock hidden by its key while it holds the focus gives the focus back where it was before, with no strip button's tooltip over the page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const list = window.locator("nol-tab-group").filter({ has: window.locator("nol-tab[data-tab-key=\"view/notes.list\"]") });
    const isInListAsync = (): Promise<boolean> => list.evaluate(t => t.contains(document.activeElement));
    for (const [key, side] of [["ControlOrMeta+Alt+KeyB", "Right"], ["ControlOrMeta+KeyJ", "Bottom"]] as const)
      if (!await isCollapsedAsync(window, side)) {
        await window.keyboard.press(key);
        await expect.poll(() => isCollapsedAsync(window, side)).toBe(true);
      }
    await note(window, 2).focus();
    await expect(note(window, 2)).toBeFocused();

    await window.keyboard.press("Shift+F6");
    await expect.poll(isInListAsync).toBe(true);
    await window.keyboard.press("ControlOrMeta+KeyB");

    await expect.poll(() => isCollapsedAsync(window, "Left")).toBe(true);
    await expect(note(window, 2)).toBeFocused();
    await expect(window.locator(".cdk-overlay-container nol-tooltip")).toHaveCount(0);
  });
});
