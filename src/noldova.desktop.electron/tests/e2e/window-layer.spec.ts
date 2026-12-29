/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { SettingsFixture } from "./fixtures/settings.fixture.ts";
import { WindowLayerFixture } from "./fixtures/window-layer.fixture.ts";

test.describe("the layer for menus above a native view", () => {
  const menu = "nol-menu";
  const option = "[role=option]";

  test("a menu, its submenu and a select's list open above a view that covers a part of the window, with the keyboard, and in the page again once nothing does", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const layer = new WindowLayerFixture(mainProcess);
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    await SettingsFixture.openPageAsync(window, "Appearance");
    const select = window.locator("nol-setting-row nol-select").first();
    await expect(select).toBeVisible();
    await expect(tab).toBeVisible();

    await layer.coverAsync({ x: 60, y: 140, width: 1100, height: 560 });
    await expect.poll(() => layer.readViewsAsync()).toEqual(["page true", "layer hidden false"]);
    expect(await layer.readReachAsync()).toEqual([false, false, false]);
    await expect(async () => {
      await tab.click({ button: "right" });
      expect(await layer.readRowsAsync(menu)).toHaveLength(1);
    }).toPass({ timeout: 20000 });

    await expect.poll(() => layer.readViewsAsync()).toEqual(["page false", "layer shown true"]);
    await expect(window.locator(menu)).toHaveCount(0);
    await layer.pressAsync("Right");
    await expect.poll(() => layer.readWholeAsync(menu)).toEqual([true, true]);
    await layer.pressAsync("Escape");
    await layer.pressAsync("Escape");
    await expect.poll(() => layer.readRowsAsync(menu)).toEqual([]);
    await expect.poll(() => layer.readViewsAsync()).toEqual(["page true", "layer hidden false"]);

    await tab.click({ button: "right" });
    await expect.poll(() => layer.readWholeAsync(menu)).toEqual([true]);
    await layer.pressAsync("Right");
    await expect.poll(() => layer.readWholeAsync(menu)).toEqual([true, true]);
    await layer.pressAsync("Escape");
    await layer.pressAsync("Escape");
    await expect.poll(() => layer.readRowsAsync(menu)).toEqual([]);
    await expect.poll(() => layer.readViewsAsync()).toEqual(["page true", "layer hidden false"]);
    await expect(tab).toBeFocused();

    await select.locator("button").evaluate(t => (t as HTMLElement).click());
    await expect.poll(async () => (await layer.readRowsAsync(option)).length).toBeGreaterThan(0);
    await layer.pressAsync("Escape");
    await expect.poll(() => layer.readViewsAsync()).toEqual(["page true", "layer hidden false"]);
    await mainProcess.checkpointAsync("window-layer-closed");

    await layer.uncoverAsync();
    await expect(async () => {
      await tab.click({ button: "right" });
      await expect(window.locator(menu)).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 20000 });
    expect(await layer.readRowsAsync(menu)).toEqual([]);
    await window.keyboard.press("Escape");
  });

  test.describe("a list under a field", () => {
    test.use({ mainProcessDataFiles: { "modules/notes/mention": String.empty } });

    test.beforeEach(({ mainProcess }) => mainProcess.fitViewportAsync());

    test("a suggestion pressed in the layer goes into the field, and the person types on there", async ({ mainProcess }) => {
      const window = mainProcess.window;
      const layer = new WindowLayerFixture(mainProcess);
      const field = window.locator("[data-fixture-field=notes-mention]");
      await expect(field).toBeVisible();
      await layer.coverAsync({ x: 60, y: 140, width: 1100, height: 300 });

      await expect(async () => {
        await field.fill("");
        await field.pressSequentially("@");
        await expect.poll(() => layer.readRowsAsync(option), { timeout: 1000 }).toHaveLength(2);
      }).toPass({ timeout: 20000 });
      expect(await layer.readViewsAsync()).toEqual(["page true", "layer shown false"]);
      await layer.pressRowAsync(option, "Grace");
      await expect(field).toHaveValue("@Grace ");
      await expect.poll(() => layer.readViewsAsync()).toEqual(["page true", "layer hidden false"]);
      await layer.typeAsync("x");

      await expect(field).toHaveValue("@Grace x");
    });

    test("a press on a row of the module's menu in the layer, or of its submenu, pastes into the module's field, by pointer and by key", async ({ mainProcess }) => {
      const window = mainProcess.window;
      const layer = new WindowLayerFixture(mainProcess);
      const field = window.locator("[data-fixture-field=notes-mention]");
      const row = `${menu} button`;
      const openAsync = async (): Promise<void> => {
        await field.focus();
        await expect(async () => {
          await window.locator("[data-fixture-action=paste-menu]").evaluate(t => (t as HTMLElement).click());
          await expect.poll(() => layer.readRowsAsync(row), { timeout: 1000 }).toHaveLength(2);
        }).toPass({ timeout: 20000 });
        await expect.poll(() => layer.readViewsAsync()).toEqual(["page false", "layer shown true"]);
      };
      await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("kept "));
      await expect(field).toBeVisible();
      await layer.coverAsync({ x: 60, y: 140, width: 1100, height: 300 });

      await openAsync();
      await layer.pressRowAsync(row, "Paste here");
      await expect(field).toHaveValue("kept ");
      await expect.poll(() => layer.readViewsAsync()).toEqual(["page true", "layer hidden false"]);
      await openAsync();
      await layer.pressAsync("End");
      await layer.pressAsync("Right");
      await expect.poll(() => layer.readRowsAsync(row)).toHaveLength(3);
      await layer.pressAsync("Enter");

      await expect(field).toHaveValue("kept kept ");
    });
  });
});
