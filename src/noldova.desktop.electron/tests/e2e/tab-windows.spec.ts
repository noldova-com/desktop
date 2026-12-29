/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Page } from "@playwright/test";
import type { Rectangle } from "electron";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { SystemMouse } from "./fixtures/system-mouse.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;
const pageKey = "document/pages.page/keeping";
const firstNote = "document/notes.note/1";
const secondNote = "document/notes.note/2";
const places: readonly Rectangle[] = [{ x: 20, y: 60, width: 900, height: 600 }, { x: 960, y: 100, width: 900, height: 600 }];

async function placeAsync(mainProcess: MainProcessFixture, window: Page, place: Rectangle | undefined): Promise<Rectangle> {
  const handle = await mainProcess.application.browserWindow(window);
  return await handle.evaluate((shown, bounds) => {
    if (bounds !== undefined)
      shown.setBounds(bounds);
    return shown.getContentBounds();
  }, place);
}

async function openSecondAsync(mainProcess: MainProcessFixture): Promise<Page> {
  const opened = mainProcess.application.waitForEvent("window");
  await mainProcess.window.keyboard.press("ControlOrMeta+Shift+N");
  const second = await opened;
  await expect(TabDragFixture.tab(second, secondNote)).toBeVisible();
  return second;
}

test.describe("a tab that moves to another window", () => {
  test.use({ mainProcessWindowPlacement: true });

  let sessions: WebViewSessionsFixture;

  test.beforeEach(async ({ mainProcess }) => {
    sessions = await WebViewSessionsFixture.startAsync(mainProcess);
  });

  test.afterEach(async ({ mainProcess }) => {
    mainProcess.acceptFailures(unprotected);
    await sessions.stopAsync();
  });

  const expectHistoryAsync = async (window: Page): Promise<void> => {
    await TabDragFixture.tab(window, pageKey).click();
    const page = window.locator("[data-fixture-content=pages-view-0]");
    await expect(page).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [sessions.origin, sessions.otherOrigin]);
    await PageBridgeFixture.evaluateAsync(window, (t, [id, url]) => t.navigateWebView("pages", id, url, true), [await page.getAttribute("data-view") ?? String.empty, `${sessions.origin}/first`] as const);
    await expect(page).toHaveText("Second");
    await expect.poll(() => sessions.readPagesAsync()).toEqual(["/first", "/second"]);
  };

  test("opens a window of its own where the system's mouse drops it outside every window, with its page's history", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await sessions.showTwoPagesAsync();
    const area = await placeAsync(mainProcess, window, places[0]);
    await expect.poll(() => window.evaluate(() => innerWidth)).toBe(area.width);
    const opened = mainProcess.application.waitForEvent("window");

    await new SystemMouse(mainProcess).dragAsync(await TabDragFixture.centerOfAsync(TabDragFixture.tab(window, pageKey)), { x: area.width, y: 200 });

    const second = await opened;
    await expect(TabDragFixture.tab(second, pageKey)).toBeVisible();
    await expect(TabDragFixture.tab(window, pageKey)).toHaveCount(0);
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(2);
    await expectHistoryAsync(second);
    await mainProcess.checkpointAsync("tab-in-its-own-window");
  });

  test("lands between two tabs of the window it is dropped on, which shows that place first, goes back by its menu, and is there after a restart", async ({ mainProcess }) => {
    const window = mainProcess.window;
    test.skip(await mainProcess.application.evaluate(({ app }) => app.commandLine.getSwitchValue("ozone-platform")) === "wayland", "Under Wayland an app doesn't know where its windows are.");
    await sessions.showTwoPagesAsync();
    const second = await openSecondAsync(mainProcess);
    const [from, to] = [await placeAsync(mainProcess, window, places[0]), await placeAsync(mainProcess, second, places[1])];
    await expect.poll(() => second.evaluate(() => innerWidth)).toBe(to.width);
    const box = await TabDragFixture.tab(second, secondNote).boundingBox() ?? { x: 0, y: 0, width: 0, height: 0 };
    const target: IPoint = { x: to.x - from.x + box.x + 4, y: to.y - from.y + box.y + box.height / 2 };

    await TabDragFixture.startAsync(window, pageKey);
    await window.mouse.move(target.x, target.y, { steps: 6 });
    await expect(TabDragFixture.tab(second, secondNote)).toHaveClass(/nol-drop-line-before/);
    await window.mouse.up();

    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(second, secondNote))).toEqual([firstNote, pageKey, secondNote]);
    await expect(TabDragFixture.tab(second, secondNote)).not.toHaveClass(/nol-drop-line-before/);
    await expect(TabDragFixture.tab(window, pageKey)).toHaveCount(0);
    await expectHistoryAsync(second);

    await TabDragFixture.tab(second, pageKey).click({ button: "right" });
    await second.getByRole("menuitem", { name: "Move to window" }).click();
    const choices = second.locator("nol-menu").last().getByRole("menuitem");
    await expect(choices).toHaveCount(2);
    await choices.last().click();
    await expect(TabDragFixture.tab(window, pageKey)).toBeVisible();
    await expect(TabDragFixture.tab(second, pageKey)).toHaveCount(0);
    await expectHistoryAsync(window);

    await mainProcess.reopenAsync();
    await expect.poll(async () => {
      const shown = mainProcess.application.windows().filter(t => t.url() === mainProcess.window.url());
      const counts = await Promise.all(shown.map(t => TabDragFixture.tab(t, pageKey).count()));
      return counts.toSorted((t, u) => t - u);
    }).toEqual([0, 1]);
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(2);
  });
});
