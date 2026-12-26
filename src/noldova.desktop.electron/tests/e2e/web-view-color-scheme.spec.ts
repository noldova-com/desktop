/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewPrintFixture } from "./fixtures/web-view-print.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

async function endEmulatedLookAsync(mainProcess: MainProcessFixture, origin: string): Promise<void> {
  const listSites = (): readonly Page[] => mainProcess.application.windows().filter(t => t.url().startsWith(origin));
  await expect.poll(() => listSites().length).toBe(1);
  for (const site of listSites())
    await site.emulateMedia({ colorScheme: null });
}

test("a site is told the look the app shows, also in an open page once the look changes, and the computer's while the app follows it", async ({ mainProcess }) => {
  await using pages = await WebViewPrintFixture.openAsync(mainProcess);
  await pages.loadAsync("/plain", "complete", pages.otherOrigin);
  await endEmulatedLookAsync(mainProcess, pages.otherOrigin);
  const readLook = "matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Light'";
  const computers = await pages.readAsync(readLook);
  await pages.readAsync("globalThis.opened = true");

  for (const mode of [...WindowModeFixture.modes, ...WindowModeFixture.modes]) {
    await WindowModeFixture.setAsync(mainProcess.window, mode);
    await expect.poll(() => pages.readAsync(readLook)).toBe(mode);
  }
  expect(await pages.readAsync("globalThis.opened === true")).toBe(true);
  await pages.loadAsync("/plain", "complete", pages.otherOrigin);
  expect([await pages.readAsync("globalThis.opened === true"), await pages.readAsync(readLook)]).toEqual([false, "Dark"]);
  await PageBridgeFixture.evaluateAsync(mainProcess.window, t => t.request("desktop.setSetting", { name: "desktop.mode", value: "System" }));

  await expect.poll(() => pages.readAsync(readLook)).toBe(computers);
  await mainProcess.checkpointAsync("web-view-color-scheme");
});
