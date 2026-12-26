/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

test.describe("a window part's signal for the app's window in front", () => {
  test.use({ mainProcessArguments: process.platform === "linux" ? ["--password-store=gnome-libsecret"] : [] });

  let sessions: WebViewSessionsFixture;

  test.beforeEach(async ({ mainProcess }) => {
    sessions = await WebViewSessionsFixture.startAsync(mainProcess);
    await sessions.standInAsync();
    await sessions.showTwoPagesAsync();
  });

  test.afterEach(async () => {
    await sessions.stopAsync();
  });

  const bringToFrontAsync = (mainProcess: MainProcessFixture): Promise<void> => mainProcess.application.evaluate(({ app, BrowserWindow }) => {
    app.focus({ steal: true });
    BrowserWindow.getAllWindows().sort((a, b) => a.id - b.id)[0]?.focus();
  });

  test("goes off as another window comes to the front, on again with its own, and stays on as the focus moves into a web view", async ({ mainProcess }) => {
    const { application, window } = mainProcess;
    const content = window.locator("[data-fixture-content=pages-content]");
    await bringToFrontAsync(mainProcess);
    await expect(content).toHaveAttribute("data-in-front", "true");

    await window.keyboard.press("ControlOrMeta+Shift+N");
    await expect.poll(async () => (await mainProcess.readWindowIdsAsync()).length).toBe(2);
    await expect(content).toHaveAttribute("data-in-front", "false");
    await mainProcess.checkpointAsync("window-behind-another");

    await bringToFrontAsync(mainProcess);
    await expect(content).toHaveAttribute("data-in-front", "true");

    const changes = await content.evaluateHandle(element => {
      const seen: (string | null)[] = [];
      new MutationObserver(() => seen.push(element.getAttribute("data-in-front"))).observe(element, { attributeFilter: ["data-in-front"] });
      return seen;
    });
    await expect.poll(() => application.evaluate(({ webContents }) => {
      const [view] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      view?.focus();
      return view?.isFocused();
    })).toBe(true);
    await expect.poll(() => sessions.runAsync("document.hasFocus()")).toBe(true);
    expect(await PageBridgeFixture.evaluateAsync(window, t => t.readInFront())).toBe(true);
    await window.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));

    expect(await changes.jsonValue()).toEqual([]);
    await expect(content).toHaveAttribute("data-in-front", "true");
  });
});
