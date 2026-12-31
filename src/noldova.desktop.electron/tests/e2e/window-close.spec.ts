/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { NotesWindowFixture } from "./fixtures/notes-window.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test.use({ mainProcessDataFiles: { "modules/notes/close-window": String.empty } });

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
    await expect(NotesWindowFixture.noteOf(first, 2)).toBeVisible();
    const opened = mainProcess.application.waitForEvent("window");
    await first.keyboard.press("ControlOrMeta+Shift+N");
    const second = await opened;
    await expect(NotesWindowFixture.noteOf(second, 2)).toBeVisible();
    const count = second.locator("nol-status-bar");

    await second.keyboard.press("ControlOrMeta+Alt+K");
    await expect(count).toContainText("Keeping");
    await second.keyboard.press("ControlOrMeta+Alt+W");
    await expect(count).toContainText("Kept 1");
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(2);
    await mainProcess.checkpointAsync("window-close-kept");
    await second.keyboard.press("ControlOrMeta+Alt+K");
    await expect(count).toContainText("Not keeping");

    await NotesWindowFixture.closeNotesAsync(mainProcess, second);
    await expect.poll(() => mainProcess.readWindowIdsAsync()).toHaveLength(1);
    await expect(NotesWindowFixture.noteOf(first, 2)).toBeVisible();
    await mainProcess.reopenAsync();
    await expect(NotesWindowFixture.noteOf(mainProcess.window, 2)).toBeVisible();
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(1);

    const runsOn = process.platform === "darwin" || await PageBridgeFixture.evaluateAsync(mainProcess.window, t => t.readTrayAvailable());
    const exited = runsOn ? null : waitForExitAsync(mainProcess);
    await NotesWindowFixture.closeNotesAsync(mainProcess, mainProcess.window);

    if (Object.isNull(exited))
      await expect.poll(() => mainProcess.readWindowIdsAsync()).toEqual([]);
    else
      expect(await exited).toBe(0);
  });
});
