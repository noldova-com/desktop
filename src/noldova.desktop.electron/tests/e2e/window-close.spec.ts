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
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test.use({ mainProcessDataFiles: { "modules/notes/close-window": String.empty } });

function note(window: Page, id: number): Locator {
  return window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
}

async function closeNotesAsync(window: Page): Promise<void> {
  const closed = window.waitForEvent("close");
  await note(window, 2).focus();
  await window.keyboard.press("ControlOrMeta+KeyW");
  await expect(note(window, 2)).toHaveCount(0);
  await note(window, 1).focus();
  await window.keyboard.press("ControlOrMeta+KeyW").catch((error: unknown) => closed.catch(() => Promise.reject(error)));
  await closed;
}

async function waitForExitAsync(mainProcess: MainProcessFixture): Promise<number | null> {
  const child = mainProcess.application.process();
  return await new Promise<number | null>(resolve => {
    if (!Object.isNull(child.exitCode))
      resolve(child.exitCode);
    else
      child.once("exit", resolve);
  });
}

test.describe("a window that a window part closes", () => {
  test("stays while a document is kept open, closes alone among several and for good, and as the last one does what the person's own close does", async ({ mainProcess }) => {
    const first = mainProcess.window;
    await expect(note(first, 2)).toBeVisible();
    const opened = mainProcess.application.waitForEvent("window");
    await first.keyboard.press("ControlOrMeta+Shift+N");
    const second = await opened;
    await expect(note(second, 2)).toBeVisible();
    const count = second.locator("nol-status-bar");

    await second.keyboard.press("ControlOrMeta+Alt+K");
    await expect(count).toContainText("Keeping");
    await second.keyboard.press("ControlOrMeta+Alt+W");
    await expect(count).toContainText("Kept 1");
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(2);
    await mainProcess.checkpointAsync("window-close-kept");
    await second.keyboard.press("ControlOrMeta+Alt+K");
    await expect(count).toContainText("Not keeping");

    await closeNotesAsync(second);
    await expect.poll(() => mainProcess.readWindowIdsAsync()).toHaveLength(1);
    await expect(note(first, 2)).toBeVisible();
    await mainProcess.reopenAsync();
    await expect(note(mainProcess.window, 2)).toBeVisible();
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(1);

    const runsOn = process.platform === "darwin" || await PageBridgeFixture.evaluateAsync(mainProcess.window, t => t.readTrayAvailable());
    const exited = runsOn ? null : waitForExitAsync(mainProcess);
    await closeNotesAsync(mainProcess.window);

    if (Object.isNull(exited))
      await expect.poll(() => mainProcess.readWindowIdsAsync()).toEqual([]);
    else
      expect(await exited).toBe(0);
  });
});
