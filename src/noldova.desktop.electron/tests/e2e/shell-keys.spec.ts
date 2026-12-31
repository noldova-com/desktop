/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";

test.describe("the shell's keys", () => {
  test("move between a group's tabs both ways and wrap, each tab back on the field its note last focused or on itself, close the tab, and show or hide each side dock but not a bottom one the app has no panel for", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await ShellKeysFixture.note(window, 2).click();
    await expect(ShellKeysFixture.tag(window, 2)).toBeFocused();
    await ShellKeysFixture.note(window, 2).focus();
    await expect(ShellKeysFixture.note(window, 2)).toBeFocused();

    await window.keyboard.press("Control+Tab");
    await expect(ShellKeysFixture.note(window, 1)).toBeFocused();
    await expect(ShellKeysFixture.note(window, 1)).toHaveAttribute("aria-selected", "true");
    await window.keyboard.press(ShellKeysFixture.isMac ? "Meta+Alt+ArrowRight" : "Control+PageDown");
    await expect(ShellKeysFixture.tag(window, 2)).toBeFocused();
    await window.keyboard.press("Control+Shift+Tab");
    await expect(ShellKeysFixture.note(window, 1)).toBeFocused();
    await window.keyboard.press(ShellKeysFixture.isMac ? "Meta+Alt+ArrowLeft" : "Control+PageUp");
    await expect(ShellKeysFixture.tag(window, 2)).toBeFocused();
    await expect(ShellKeysFixture.note(window, 2)).toHaveAttribute("aria-selected", "true");

    await window.keyboard.press("ControlOrMeta+KeyW");
    await expect(ShellKeysFixture.note(window, 2)).toHaveCount(0);
    await expect(ShellKeysFixture.tag(window, 1)).toBeFocused();

    await window.keyboard.press(ShellKeysFixture.bottom.key);
    for (const dock of [ShellKeysFixture.left, ShellKeysFixture.right]) {
      const collapsed = await ShellKeysFixture.isCollapsedAsync(window, dock.side);
      await window.keyboard.press(dock.key);
      await expect.poll(() => ShellKeysFixture.isCollapsedAsync(window, dock.side)).toBe(!collapsed);
      await window.keyboard.press(dock.key);
      await expect.poll(() => ShellKeysFixture.isCollapsedAsync(window, dock.side)).toBe(collapsed);
    }
    expect(await ShellKeysFixture.isCollapsedAsync(window, ShellKeysFixture.bottom.side)).toBe(true);
    await mainProcess.checkpointAsync("shell-keys");
  });

  test("the tab menu and command search show the keys by the platform's convention", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await ShellKeysFixture.note(window, 2).click();
    await expect(ShellKeysFixture.tag(window, 2)).toBeFocused();
    await ShellKeysFixture.note(window, 2).focus();
    await expect(ShellKeysFixture.note(window, 2)).toBeFocused();

    await window.keyboard.press("Shift+F10");
    await expect(window.locator(".cdk-overlay-container button[data-command='desktop.closeTab'] .nol-menu-item-shortcut")).toHaveText(ShellKeysFixture.isMac ? "⌘W" : "Ctrl+W");
    await window.keyboard.press("Escape");
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(0);

    await CommandSearchFixture.searchAsync(window, "tab");
    await expect(ShellKeysFixture.commandKey(window, "desktop.nextTab")).toHaveText(ShellKeysFixture.isMac ? "⌃⇥" : "Ctrl+Tab");
    await expect(ShellKeysFixture.commandKey(window, "desktop.previousTab")).toHaveText(ShellKeysFixture.isMac ? "⌃⇧⇥" : "Ctrl+Shift+Tab");
    await window.keyboard.press("Escape");
  });

  test("a dock hidden by its key while it holds the focus gives the focus back where it was before, with no strip button's tooltip over the page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const list = window.locator("nol-tab-group").filter({ has: window.locator("nol-tab[data-tab-key=\"view/notes.list\"]") });
    for (const dock of [ShellKeysFixture.right, ShellKeysFixture.bottom])
      if (!await ShellKeysFixture.isCollapsedAsync(window, dock.side)) {
        await window.keyboard.press(dock.key);
        await expect.poll(() => ShellKeysFixture.isCollapsedAsync(window, dock.side)).toBe(true);
      }
    await ShellKeysFixture.note(window, 2).focus();
    await expect(ShellKeysFixture.note(window, 2)).toBeFocused();

    await window.keyboard.press("Shift+F6");
    await expect.poll(() => list.evaluate(t => t.contains(document.activeElement))).toBe(true);
    await window.keyboard.press(ShellKeysFixture.left.key);

    await expect.poll(() => ShellKeysFixture.isCollapsedAsync(window, "Left")).toBe(true);
    await expect(ShellKeysFixture.note(window, 2)).toBeFocused();
    await expect(window.locator(".cdk-overlay-container nol-tooltip")).toHaveCount(0);
  });
});
