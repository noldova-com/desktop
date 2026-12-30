/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

import { BackdropFixture } from "./fixtures/backdrop.fixture.ts";
import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

const test = base.extend({
  mainProcessArguments: async ({}, use) => {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), windowOpacity: true }));
    await use([]);
  }
});

function setAsync(window: Page, name: string, value: number | boolean): Promise<unknown> {
  return PageBridgeFixture.evaluateAsync(window, (t, setting) => t.request("desktop.setSetting", setting), { name, value });
}

test.describe("Window opacity and Blur on macOS", () => {
  test.skip(process.platform !== "darwin", "Only macOS decides at a window's creation what it can show through.");

  test("change an open window at once, from solid to clear, blurred and back, and a window opens clear", async ({ mainProcess }) => {
    const contrast = (): Promise<number> => BackdropFixture.readContrastAsync(mainProcess);
    await BackdropFixture.showAsync(mainProcess);
    await expect.poll(contrast).toBeLessThan(5);

    await setAsync(mainProcess.window, "desktop.windowBlur", false);
    await setAsync(mainProcess.window, "desktop.windowOpacity", 0);
    await expect.poll(contrast).toBeGreaterThan(200);
    await setAsync(mainProcess.window, "desktop.windowBlur", true);
    await expect.poll(contrast).toBeLessThan(60);
    await expect.poll(contrast).toBeGreaterThan(8);
    await setAsync(mainProcess.window, "desktop.windowBlur", false);
    await expect.poll(contrast).toBeGreaterThan(200);
    await setAsync(mainProcess.window, "desktop.windowOpacity", 100);
    await expect.poll(contrast).toBeLessThan(5);

    await setAsync(mainProcess.window, "desktop.windowOpacity", 0);
    await expect.poll(contrast).toBeGreaterThan(200);
    await mainProcess.restartAsync();
    await BackdropFixture.showAsync(mainProcess);
    await expect.poll(contrast).toBeGreaterThan(200);
    await mainProcess.checkpointAsync("window-opened-clear");
  });
});
