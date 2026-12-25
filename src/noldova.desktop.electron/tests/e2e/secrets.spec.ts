/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test("a secret reported as saved right after the very first start opens after the app was killed", async ({ mainProcess }) => {
  test.skip(process.platform !== "win32", "Only Windows keeps the secrets' key in the profile.");
  const sealed = await mainProcess.application.evaluate(async ({ safeStorage }) => (await safeStorage.encryptStringAsync("made-up value")).toString("base64"));

  const saved = await PageBridgeFixture.answerAsync(mainProcess.window, "desktop.saveSecret", { name: "notes.syncToken", value: "made-up value" });
  expect(saved.hasField("failure"), JSON.stringify(saved.toJson())).toBe(false);
  await mainProcess.crashAsync();

  const opened = await mainProcess.application.evaluate(async ({ safeStorage }, t) => (await safeStorage.decryptStringAsync(Buffer.from(t, "base64"))).result, sealed);
  expect(opened).toBe("made-up value");
});
