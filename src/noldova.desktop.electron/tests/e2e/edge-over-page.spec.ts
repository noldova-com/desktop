/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

test("an edge follows a drag whose first move is already over a web page, which gets none of it and takes the pointer again after it", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await using menus = await WebViewMenuFixture.openAsync(mainProcess);
  await menus.readAsync("globalThis.moves = 0; addEventListener('pointermove', () => { globalThis.moves += 1; }, true); true");
  const sash = window.getByRole("separator", { name: "Resize the left dock" });
  const { x } = await TabDragFixture.centerOfAsync(sash);
  const { y } = await TabDragFixture.centerOfAsync(window.locator("webview").first());
  const edge = async (): Promise<number> => Math.round((await sash.boundingBox())?.x ?? 0);
  const before = await edge();
  const isPageAt = (left: number, top: number): Promise<boolean> => window.evaluate(([across, down]) => document.elementFromPoint(across ?? 0, down ?? 0)?.tagName === "WEBVIEW", [left, top]);
  expect(await isPageAt(x + 60, y), "the first move lands on the page").toBe(true);

  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await window.mouse.move(x + 60, y);
  await window.mouse.move(x + 80, y);
  await window.mouse.up();

  await expect.poll(edge).toBe(before + 80);
  expect(await menus.readAsync("globalThis.moves")).toBe(0);
  const page = await TabDragFixture.centerOfAsync(window.locator("webview").first());
  let step = 0;
  await expect.poll(async () => {
    await window.mouse.move(page.x + step++ % 2, page.y);
    return await menus.readAsync("globalThis.moves");
  }).toBeGreaterThan(0);
  await mainProcess.checkpointAsync("edge-over-page");
});
