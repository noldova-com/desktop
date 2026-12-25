/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

test.use({ mainProcessDataFiles: { "modules/notes/cancel": String.empty } });

test("a module that aborts its request's signal stops the runtime part's handler, and its request fails as cancelled", async ({ mainProcess }) => {
  await expect(mainProcess.window.locator("nol-status-bar-item[data-nol-item=\"notes.count\"]")).toHaveText("Stopped: Cancelled");
  await mainProcess.checkpointAsync("module-request-cancelled");
});
