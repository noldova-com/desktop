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
const filled = { title: "Second", scroll: 900, text: "half a thought" };
const places: readonly Rectangle[] = [{ x: 20, y: 60, width: 900, height: 600 }, { x: 960, y: 100, width: 900, height: 600 }];

async function placeAsync(mainProcess: MainProcessFixture, window: Page, place: Rectangle | undefined): Promise<Rectangle> {
  const handle = await mainProcess.application.browserWindow(window);
  return await handle.evaluate((shown, bounds) => {
    if (bounds !== undefined)
      shown.setBounds(bounds);
    return shown.getContentBounds();
  }, place);
}

async function awaitWindowAsync(mainProcess: MainProcessFixture, openAsync: () => Promise<void>): Promise<Page> {
  const before = new Set(mainProcess.application.windows());
  const find = (): Page | undefined => mainProcess.application.windows().find(t => !before.has(t) && t.url() === mainProcess.window.url());
  await openAsync();
  await expect.poll(() => find() !== undefined, { timeout: 20_000 }).toBe(true);
  const opened = find();
  if (opened === undefined)
    throw new Error("The new window closed before the test could use it.");
  return opened;
}

async function openSecondAsync(mainProcess: MainProcessFixture): Promise<Page> {
  const second = await awaitWindowAsync(mainProcess, () => mainProcess.window.keyboard.press("ControlOrMeta+Shift+N"));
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

  const fillAsync = async (window: Page): Promise<void> => {
    await PageBridgeFixture.payloadAsync(window, "pages.focus", { view: 0, id: "note" });
    await PageBridgeFixture.payloadAsync(window, "pages.type", { view: 0, text: filled.text });
    await sessions.runAsync<null>(`scrollTo(0, ${filled.scroll}), null`);
    await expect.poll(() => sessions.readStateAsync()).toEqual(filled);
  };

  test("opens a window of its own where the system's mouse drops it outside every window, with its page's history, scroll position and text", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await sessions.showTwoPagesAsync();
    const area = await placeAsync(mainProcess, window, places[0]);
    await expect.poll(() => window.evaluate(() => innerWidth)).toBe(area.width);
    await fillAsync(window);
    const from = await TabDragFixture.centerOfAsync(TabDragFixture.tab(window, pageKey));

    const second = await awaitWindowAsync(mainProcess, () => new SystemMouse(mainProcess).dragAsync(from, { x: area.width, y: 200 }));

    await expect(TabDragFixture.tab(second, pageKey)).toBeVisible();
    await expect(TabDragFixture.tab(window, pageKey)).toHaveCount(0);
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(2);
    await expectHistoryAsync(second);
    await expect.poll(() => sessions.readStateAsync()).toEqual(filled);
    await mainProcess.checkpointAsync("tab-in-its-own-window");
  });

  const isLeavingAsync = (window: Page): Promise<boolean> => window.locator("webview").first().evaluate(t => t.closest("[inert]") !== null);

  const holdMoveAsync = async (mainProcess: MainProcessFixture, window: Page): Promise<void> => {
    await mainProcess.application.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler("desktop:tabsArrivedClaim");
      ipcMain.handle("desktop:tabsArrivedClaim", () => new Promise(resolve => {
        Object.assign(globalThis, { refuseHeldClaim: () => resolve(false) });
      }));
    });
    await TabDragFixture.tab(window, pageKey).click({ button: "right" });
    await window.getByRole("menuitem", { name: "Move to window" }).click();
    await window.locator("nol-menu").last().getByRole("menuitem").last().click();
    await expect.poll(() => isLeavingAsync(window)).toBe(true);
    await expect.poll(() => mainProcess.application.evaluate(() => Reflect.has(globalThis, "refuseHeldClaim"))).toBe(true);
  };

  const refuseAsync = (mainProcess: MainProcessFixture): Promise<void> => mainProcess.application.evaluate(() => void Reflect.get(globalThis, "refuseHeldClaim")());

  test("takes no click and no key in its page while a move is decided, and the first of each once it stays", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await sessions.showTwoPagesAsync();
    const second = await openSecondAsync(mainProcess);
    const place = await sessions.runAsync<IPoint>("(() => { const box = document.getElementById('note').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()");
    const box = await window.locator("webview").first().boundingBox() ?? { x: 0, y: 0 };
    const point: IPoint = { x: box.x + place.x, y: box.y + place.y };
    const typeAsync = async (text: string): Promise<void> => {
      await window.mouse.click(point.x, point.y);
      await window.keyboard.type(text);
    };

    await typeAsync("a");
    await expect.poll(async () => (await sessions.readStateAsync()).text).toBe("a");
    await holdMoveAsync(mainProcess, window);
    await typeAsync("b");
    expect(await isLeavingAsync(window)).toBe(true);
    await expect.poll(() => isLeavingAsync(window), { timeout: 15_000 }).toBe(false);
    await refuseAsync(mainProcess);
    await expect.poll(async () => {
      await window.mouse.move(point.x + 40, point.y);
      await window.mouse.move(point.x, point.y);
      return await sessions.runAsync<boolean>("document.getElementById('note').matches(':hover')");
    }).toBe(true);
    await typeAsync("c");

    await expect.poll(async () => (await sessions.readStateAsync()).text).toBe("ac");
    await expect(TabDragFixture.tab(window, pageKey)).toBeVisible();
    await expect(TabDragFixture.tab(second, pageKey)).toHaveCount(0);
  });

  test("stays with its page when its window loads again while a move is decided, and is still saved from then on", async ({ mainProcess }) => {
    await sessions.standInAsync();
    await mainProcess.reopenAsync();
    const window = mainProcess.window;
    await sessions.showTwoPagesAsync();
    const second = await openSecondAsync(mainProcess);
    await fillAsync(window);
    await holdMoveAsync(mainProcess, window);

    await window.reload();
    await refuseAsync(mainProcess);

    await expect(TabDragFixture.tab(window, pageKey)).toBeVisible();
    await expect(TabDragFixture.tab(second, pageKey)).toHaveCount(0);
    await expectHistoryAsync(window);
    await expect.poll(() => sessions.readStateAsync()).toEqual(filled);
    await sessions.runAsync<null>("scrollTo(0, 300), null");
    await expect.poll(() => sessions.readStateAsync()).toEqual({ ...filled, scroll: 300 });
    await window.locator("webview").first().click();
    await expect.poll(async () => JSON.parse(await sessions.readFileAsync() || "{}").scroll?.y).toBe(300);

    await mainProcess.reopenAsync();
    const findAsync = async (): Promise<Page | undefined> => {
      const shown = mainProcess.application.windows().filter(t => t.url() === mainProcess.window.url());
      const counts = await Promise.all(shown.map(t => TabDragFixture.tab(t, pageKey).count()));
      return shown[counts.indexOf(1)];
    };
    await expect.poll(async () => await findAsync() !== undefined).toBe(true);
    await expectHistoryAsync(await findAsync() ?? window);
    await expect.poll(() => sessions.readStateAsync()).toEqual({ ...filled, scroll: 300 });
  });

  test("lands between two tabs of the window it is dropped on, which shows that place first, goes back by its menu, and is there after a restart", async ({ mainProcess }) => {
    const window = mainProcess.window;
    test.skip(await mainProcess.application.evaluate(({ app }) => app.commandLine.getSwitchValue("ozone-platform")) === "wayland", "Under Wayland an app doesn't know where its windows are.");
    await sessions.showTwoPagesAsync();
    const second = await openSecondAsync(mainProcess);
    const [from, to] = [await placeAsync(mainProcess, window, places[0]), await placeAsync(mainProcess, second, places[1])];
    await expect.poll(() => second.evaluate(() => innerWidth)).toBe(to.width);
    const box = await TabDragFixture.tab(second, secondNote).boundingBox() ?? { x: 0, y: 0, width: 0, height: 0 };
    await fillAsync(window);
    const target: IPoint = { x: to.x - from.x + box.x + 4, y: to.y - from.y + box.y + box.height / 2 };

    await TabDragFixture.startAsync(window, pageKey);
    await window.mouse.move(target.x, target.y, { steps: 6 });
    await expect(TabDragFixture.tab(second, secondNote)).toHaveClass(/nol-drop-line-before/);
    await window.mouse.up();

    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(second, secondNote))).toEqual([firstNote, pageKey, secondNote]);
    await expect(TabDragFixture.tab(second, secondNote)).not.toHaveClass(/nol-drop-line-before/);
    await expect(TabDragFixture.tab(window, pageKey)).toHaveCount(0);
    await expectHistoryAsync(second);
    await expect.poll(() => sessions.readStateAsync()).toEqual(filled);

    await TabDragFixture.tab(second, pageKey).click({ button: "right" });
    await second.getByRole("menuitem", { name: "Move to window" }).click();
    const choices = second.locator("nol-menu").last().getByRole("menuitem");
    await expect(choices).toHaveCount(2);
    await choices.last().click();
    await expect(TabDragFixture.tab(window, pageKey)).toBeVisible();
    await expect(TabDragFixture.tab(second, pageKey)).toHaveCount(0);
    await expectHistoryAsync(window);
    await expect.poll(() => sessions.readStateAsync()).toEqual(filled);

    await sessions.standInAsync();
    await mainProcess.reopenAsync();
    await expect.poll(async () => {
      const shown = mainProcess.application.windows().filter(t => t.url() === mainProcess.window.url());
      const counts = await Promise.all(shown.map(t => TabDragFixture.tab(t, pageKey).count()));
      return counts.toSorted((t, u) => t - u);
    }).toEqual([0, 1]);
    expect(await mainProcess.readWindowIdsAsync()).toHaveLength(2);
  });
});
