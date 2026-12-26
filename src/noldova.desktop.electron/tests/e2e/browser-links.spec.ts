/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";

const first = "https://example.test/first";
const second = "http://localhost/second";
const test = base.extend({
  mainProcessArguments: async ({}, use) => {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule: "pages" }));
    await use(["--open-web-link", "--", first]);
  }
});

test("delivers a cold launch and a second launch to the same browser window once each", async ({ mainProcess }) => {
  const tab = (address: string) => mainProcess.window.getByRole("tab", { name: address, exact: true });
  await expect(tab(`Startup ${first}`)).toBeVisible();
  await mainProcess.launchLinkAgainAsync(second);
  await expect(tab(second)).toBeVisible();
  await expect(tab(`Startup ${first}`)).toHaveCount(1);
  await expect(tab(second)).toHaveCount(1);
  expect(await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
  await mainProcess.checkpointAsync("browser-links");
});
