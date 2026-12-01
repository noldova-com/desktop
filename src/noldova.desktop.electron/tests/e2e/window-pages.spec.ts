/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

function fetchInSessionsAsync(mainProcess: MainProcessFixture, address: string): Promise<unknown> {
  return mainProcess.application.evaluate(async ({ WebContentsView, session }, [page, partition]) => {
    const results: unknown[] = [];
    for (const target of [session.defaultSession, session.fromPartition(partition)]) {
      const view = new WebContentsView({ webPreferences: { session: target, sandbox: true, contextIsolation: true } });
      try {
        await view.webContents.loadURL("data:text/html,<!doctype html><title>Check</title>");
        results.push(await view.webContents.executeJavaScript(`fetch(${JSON.stringify(page)}).then(t => t.status, () => "refused")`));
      }
      finally {
        view.webContents.close();
      }
    }
    return results;
  }, [address, "persist:pages.main"] as const);
}

test.describe("window pages", () => {
  test("a window's page loads from the desktop-window scheme with its own origin, not from file://, and neither a data: page nor a web view's partition can fetch it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(window.url()).toBe("desktop-window://app/index.html");
    expect(await window.evaluate(() => [location.origin, isSecureContext])).toEqual(["desktop-window://app", true]);
    expect(await window.evaluate(() => [...new Set([...document.scripts].filter(t => t.src !== "").map(t => new URL(t.src).protocol))])).toEqual(["desktop-window:"]);
    expect(await fetchInSessionsAsync(mainProcess, "desktop-window://app/index.html")).toEqual(["refused", "refused"]);
  });
});
