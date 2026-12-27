/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CliFixture } from "./fixtures/cli.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";

async function readDockRowsAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
  return await mainProcess.application.evaluate(({ app }) => app.dock?.getMenu()?.items.map(t => t.label) ?? []);
}

test.describe("the entries a module offers in the Dock menu", () => {
  test.skip(process.platform !== "darwin", "Only macOS has a Dock; the tray's menu can't be read from outside the app.");

  test("run their command in a new window while none is open", async ({ mainProcess }) => {
    await expect(mainProcess.window.locator("nol-status-bar")).toContainText("2 notes");
    await mainProcess.checkpointAsync("launcher-entries-before-closing");
    const before = await readDockRowsAsync(mainProcess);
    await CliFixture.runAsync("run", "clock.offerEntries", "--data-dir", mainProcess.dataDirectory);
    await expect.poll(() => readDockRowsAsync(mainProcess)).toEqual(["New Window", "Tick once"]);
    await mainProcess.closeWindowsBesideAsync([]);

    const opened = mainProcess.application.waitForEvent("window");
    await mainProcess.application.evaluate(({ app }) => app.dock?.getMenu()?.items.find(t => t.label === "Tick once")?.click());
    await expect((await opened).locator("nol-status-bar")).toContainText(/Ticks: \d+/);

    expect(before).toEqual(["New Window"]);
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(1);
  });
});
