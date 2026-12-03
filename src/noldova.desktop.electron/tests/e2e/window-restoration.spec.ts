/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

test("a start after the app was killed with a window open shows the window, with no macOS alert to reopen windows in its way", async ({ mainProcess }) => {
  test.skip(process.platform !== "darwin", "macOS's window restoration runs on macOS only.");
  for (let crash = 1; crash <= 3; crash++) {
    await expect(mainProcess.window.locator("nol-window-row")).toBeVisible();
    await mainProcess.crashAsync();
  }

  await expect(mainProcess.window.locator("nol-window-row")).toBeVisible();
  expect(await mainProcess.application.evaluate(({ systemPreferences }) => [
    systemPreferences.getUserDefault("ApplePersistenceIgnoreState", "boolean"),
    systemPreferences.getUserDefault("NSQuitAlwaysKeepsWindows", "boolean")
  ])).toEqual([true, false]);
});
