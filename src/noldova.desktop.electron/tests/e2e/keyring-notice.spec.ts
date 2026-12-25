/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;

test.describe("sign-ins the system can't protect", () => {
  test.skip(process.platform !== "linux", "Only on Linux can the engine save sign-ins without the system's protection.");
  test.use({ mainProcessArguments: ["--password-store=gnome-libsecret"], mainProcessEnvironment: { DBUS_SESSION_BUS_ADDRESS: "unix:path=/nonexistent" } });

  test("the first site opens under a line that says so, which the person closes and which doesn't come back at the next start", async ({ mainProcess }) => {
    await mainProcess.prepareStartsAsync(t => t.evaluate(({ safeStorage }) => {
      safeStorage.getSelectedStorageBackend = () => "basic_text";
      safeStorage.isAsyncEncryptionAvailable = () => Promise.resolve(true);
      safeStorage.encryptStringAsync = () => Promise.resolve(Buffer.from("v10 anyone can open it"));
    }));
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
    try {
      const window = mainProcess.window;
      const text = "found no keyring on this computer, so other programs could read the sign-ins saved here.";
      const line = window.getByRole("status").filter({ hasText: text });
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the keeping page");
      await window.keyboard.press("Enter");
      await sessions.waitForViewsAsync();
      await expect(line).toHaveCount(0);

      await sessions.openAsync("first");
      await expect(sessions.title).toHaveText("First");
      await expect(line).toBeVisible();
      const full = await sessions.runAsync<number>("innerHeight");
      await mainProcess.checkpointAsync("keyring-notice");
      await line.getByRole("button", { name: "Dismiss" }).click();
      await expect(line).toHaveCount(0);
      await expect.poll(() => sessions.runAsync<number>("innerHeight")).toBeGreaterThan(full);

      await mainProcess.reopenAsync();
      await sessions.waitForViewsAsync();
      await sessions.openAsync("second");
      await expect(sessions.title).toHaveText("Second");
      await expect(mainProcess.window.getByRole("status").filter({ hasText: text })).toHaveCount(0);
      expect(mainProcess.acceptFailures(unprotected)).toHaveLength(2);
    }
    finally {
      await sessions.stopAsync();
    }
  });
});
