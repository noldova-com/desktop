/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const OPEN_SITES = "--open-sites-without-sandbox";
const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;

test.describe("sites while the engine's sandbox is off", () => {
  test.skip(process.platform === "win32", "On Windows the app doesn't start with --no-sandbox.");
  test.use({ mainProcessArguments: process.platform === "linux" ? ["--no-sandbox", "--password-store=gnome-libsecret"] : ["--no-sandbox"] });

  const requests: string[] = [];
  let sessions: WebViewSessionsFixture;

  test.beforeEach(async ({ mainProcess }) => {
    requests.splice(0);
    sessions = await WebViewSessionsFixture.startAsync(mainProcess, request => {
      requests.push(String(request.url));
      return false;
    });
  });

  test.afterEach(async () => {
    await sessions.stopAsync();
  });

  const notice = (mainProcess: MainProcessFixture): Locator => mainProcess.window.getByRole("region", { name: "Sites can't open safely in this copy" });
  const askAsync = async (mainProcess: MainProcessFixture, page: string): Promise<void> => {
    const view = String(await sessions.title.getAttribute("data-view"));
    await PageBridgeFixture.evaluateAsync(mainProcess.window, (t, [id, url]) => {
      void t.navigateWebView("pages", id, url, true);
    }, [view, `${sessions.origin}/${page}`] as const);
  };

  test("no site loads, for the person or an agent, unless the app was started with the switch for it, which counts for that start only and keeps a held page's session", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the keeping page");
    await window.keyboard.press("Enter");
    await sessions.waitForViewsAsync();
    await expect(notice(mainProcess)).toHaveCount(0);

    const byAgent = await PageBridgeFixture.evaluateAsync(window, (t, url) => t.request("pages.navigate", { view: 0, url }).then(u => JSON.stringify(u), (u: unknown) => String(u)), `${sessions.origin}/first`);
    await expect(notice(mainProcess)).toHaveCount(0);
    await askAsync(mainProcess, "first");
    await expect(notice(mainProcess)).toBeVisible();
    await mainProcess.checkpointAsync("site-gate-notice");
    expect(byAgent).not.toContain("Started");
    expect(requests).toEqual([]);

    await mainProcess.reopenAsync([OPEN_SITES]);
    await sessions.waitForViewsAsync();
    await sessions.navigateAsync("first");
    await expect(sessions.title).toHaveText("First");
    await sessions.navigateAsync("second");
    await expect(sessions.title).toHaveText("Second");
    await expect(notice(mainProcess)).toHaveCount(0);
    const isKept = await sessions.isProtectedAsync();
    await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);

    await mainProcess.reopenAsync();
    requests.splice(0);
    await sessions.waitForViewsAsync();
    await askAsync(mainProcess, "first");
    await expect(notice(mainProcess)).toBeVisible();
    expect(requests).toEqual([]);

    await mainProcess.reopenAsync([OPEN_SITES]);
    await sessions.waitForViewsAsync();
    await askAsync(mainProcess, "first");
    await expect(sessions.title).toHaveText(isKept ? "Second" : "First");
    await expect(notice(mainProcess)).toHaveCount(0);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 4);
  });
});
