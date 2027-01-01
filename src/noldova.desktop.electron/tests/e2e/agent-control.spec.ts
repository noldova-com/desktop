/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { SettingsFixture } from "./fixtures/settings.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

const test = base.extend<{ permissionsModule: string | null }>({
  permissionsModule: ["notes", { option: true }],
  mainProcessArguments: async ({ permissionsModule }, use) => {
    if (permissionsModule !== null)
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), permissionsModule }));
    await use([]);
  }
});

test.describe("agent control", () => {
  test("Stop agents shows Resume above every open view of a module that offers tools, in light and in dark, and Resume takes it from all of them", async ({ mainProcess }, testInfo) => {
    const window = mainProcess.window;
    const bars = window.locator(".nol-tab-slot-stopped");

    await CommandSearchFixture.searchAsync(window, "Stop agents");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/desktop.stopAgentControl");
    await window.keyboard.press("Enter");
    await expect(bars.first()).toBeVisible();
    const shown = await bars.count();
    const slots = await window.locator("nol-tab-slot").evaluateAll(t => t.filter(u => u.querySelector("[data-tab-content*='notes.']") !== null).length);
    for (const mode of WindowModeFixture.modes) {
      await WindowModeFixture.setAsync(window, mode);
      const image = await mainProcess.checkpointAsync(`agents-stopped-${mode.toLowerCase()}`);
      await writeFile(path.join(testInfo.project.outputDir, "..", `agents-stopped-${mode.toLowerCase()}-${process.platform}-${process.arch}.png`), image);
    }
    await bars.first().getByRole("button", { name: "Resume" }).click();

    await expect(bars).toHaveCount(0);
    expect(shown).toBe(slots);
    expect(mainProcess.acceptFailures(/^main: \S+ Agents were stopped by a command in the app\.$/u)).toHaveLength(1);
  });
});

test.describe("agent control in an app without a permissions module", () => {
  test.use({ permissionsModule: null });

  test("command search and Keyboard shortcuts offer neither Stop agents nor Resume agents, and their key is free for another command", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const rows = window.locator("nol-shortcuts tr[data-command]");
    const key = rows.and(window.locator("[data-command='notes.newNote']")).locator(".nol-shortcut-key");
    await expect(window.locator("nol-tab[data-tab-key='document/notes.note/2']")).toBeVisible();

    await CommandSearchFixture.searchAsync(window, "agents");
    await expect(window.getByRole("option", { name: /agents/i })).toHaveCount(0);
    await window.keyboard.press("Escape");
    await SettingsFixture.openPageAsync(window, "Keyboard shortcuts");
    await expect(key).toBeVisible();
    const agents = await rows.evaluateAll(t => t.map(u => u.getAttribute("data-command")).filter(u => u?.includes("AgentControl") === true));
    await key.click();
    await window.keyboard.press("Control+Shift+Period");
    await window.keyboard.press("Enter");
    await expect(key).toHaveText(process.platform === "darwin" ? "⌃⇧." : "Ctrl+Shift+.");
    await window.locator("[data-fixture-content=notes-list]").click();
    await window.keyboard.press("Control+Shift+Period");

    await expect(window.locator("nol-tab[data-tab-key='document/notes.note/3']")).toBeVisible();
    expect(agents).toEqual([]);
  });
});
