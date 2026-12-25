/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Locator, Page } from "@playwright/test";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

function note(window: Page, id: number): Locator {
  return window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
}

async function closeWithoutNotesAsync(mainProcess: MainProcessFixture, window: Page): Promise<void> {
  for (const id of [2, 1]) {
    await note(window, id).focus();
    await window.keyboard.press("ControlOrMeta+KeyW");
    await expect(note(window, id)).toHaveCount(0);
  }
  await mainProcess.closeWindowsBesideAsync([]);
}

test.describe("the Dock icon after the last window closed without a document", () => {
  test.skip(process.platform !== "darwin", "Only macOS has a Dock, and keeps the app running without a window.");

  test("brings the closed window back, and its New Window opens one that the next start opens alone", async ({ mainProcess }) => {
    await expect(note(mainProcess.window, 2)).toBeVisible();
    await closeWithoutNotesAsync(mainProcess, mainProcess.window);

    const returned = mainProcess.application.waitForEvent("window");
    await mainProcess.application.evaluate(({ app }) => app.emit("activate"));
    const window = await returned;
    await expect(window.locator("nol-status-bar")).toContainText("2 notes");
    await expect(window.locator("nol-tab[data-tab-key^=\"document/\"]")).toHaveCount(0);
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(1);
    await mainProcess.closeWindowsBesideAsync([]);

    const opened = mainProcess.application.waitForEvent("window");
    await mainProcess.application.evaluate(({ app }) => app.dock?.getMenu()?.items.find(t => t.label === "New Window")?.click());
    await expect(note(await opened, 2)).toBeVisible();
    await mainProcess.reopenAsync();

    await expect(note(mainProcess.window, 2)).toBeVisible();
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(1);
  });
});
