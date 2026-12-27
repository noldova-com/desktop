/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewSecurityKeyFixture } from "./fixtures/web-view-security-key.fixture.ts";

const ownWindowReason = "Windows shows its own window for security keys and passkeys.";

test("a module shows a page's request for a security key until the person cancels it, and the page can't ask again before the person's next press", async ({ mainProcess }) => {
  test.skip(process.platform === "win32", ownWindowReason);
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);

  await keys.askAsync();
  await keys.expectHeardAsync(keys.origin);
  await keys.expectAnswerAsync("waits");
  await keys.answerAsync();
  await keys.expectAnswerAsync("NotAllowedError");

  await keys.askAsync();
  await keys.expectAnswerAsync("NotAllowedError");
  await keys.expectHeardAsync();
  await keys.pressAsync();
  await keys.askAsync();
  await keys.expectHeardAsync(keys.origin);
  await mainProcess.checkpointAsync("web-view-security-key");
});

test("a request for a security key ends with the page's own abort, with its page, with its frame and once an agent controls the view, and a frame of another site is named beside the page", async ({ mainProcess }) => {
  test.skip(process.platform === "win32", ownWindowReason);
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);

  await keys.askAsync();
  await keys.expectHeardAsync(keys.origin);
  await keys.readAsync("end.abort(); true");
  await keys.expectHeardAsync("ended");
  await keys.expectAnswerAsync("AbortError");

  const frame = await keys.addFrameAsync();
  await keys.askAsync(undefined, frame);
  await keys.expectHeardAsync(`${keys.origin} ${keys.frameOrigin}`);
  await keys.readAsync("document.querySelector(\"iframe\").remove(); true");
  await keys.expectHeardAsync("ended");

  await keys.askAsync();
  await keys.expectHeardAsync(keys.origin);
  await keys.showAsync("/empty");
  await keys.expectHeardAsync("ended");

  await keys.askAsync();
  await keys.expectHeardAsync(keys.origin);
  await keys.controlAsync(true);
  await keys.expectHeardAsync("ended");
  await keys.expectAnswerAsync("NotAllowedError");
});

test("a security key signs the person in, and of several accounts the module lets the person choose one", async ({ mainProcess }) => {
  test.skip(process.platform === "win32", ownWindowReason);
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  await keys.plugInAsync(true);

  await keys.saveAccountAsync("Ada");
  await keys.expectHeardAsync(keys.origin, "ended");
  await keys.askAsync();
  await keys.expectAnswerAsync("key");
  await keys.expectHeardAsync(keys.origin, "ended");

  await keys.saveAccountAsync("Grace");
  await keys.expectHeardAsync(keys.origin, "ended");
  await keys.askAsync();
  await expect.poll(() => keys.readLastAsync()).toMatch(/ (Ada Grace|Grace Ada)$/);
  await keys.answerLastAsync("Grace");
  await keys.expectAnswerAsync("key");
  await expect.poll(() => keys.readLastAsync()).toBe("ended");
});

test("a page's suggestions in a field wait without a notice, and its passwords and its functions' names stay the engine's", async ({ mainProcess }) => {
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);

  await keys.askAsync(undefined, null, ", mediation: \"conditional\"");
  expect(await keys.readAsync("navigator.credentials.get({ password: true, mediation: \"silent\" }).then(() => \"some\", error => error.name)")).toBe("NotSupportedError");
  expect(await keys.readAsync("[navigator.credentials.get.name, navigator.credentials.create.length, Object.keys(navigator.credentials).length].join(\",\")")).toBe("get,0,0");
  await keys.expectAnswerAsync("waits");
  await keys.expectHeardAsync();
  await keys.readAsync("end.abort(); true");
  await keys.expectAnswerAsync("AbortError");
  await keys.expectHeardAsync();
});

test("a page hears that this computer has no passkeys and no phone to scan a code with, so a site such as Apple's rightly shows no passkey button, while security keys are still offered", async ({ mainProcess }) => {
  test.skip(process.platform === "win32", "Windows has passkeys of its own.");
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);

  expect(await keys.readAsync(`PublicKeyCredential.getClientCapabilities().then(t => ["conditionalCreate", "conditionalGet", "hybridTransport", "passkeyPlatformAuthenticator", "userVerifyingPlatformAuthenticator"].filter(name => t[name] !== false))`)).toEqual([]);
  expect(await keys.readAsync("PublicKeyCredential.isConditionalMediationAvailable()")).toBe(false);
  expect(await keys.readAsync("typeof PublicKeyCredential === \"function\" && \"credentials\" in navigator")).toBe(true);
  await keys.askAsync("{ challenge: new Uint8Array(32), allowCredentials: [{ type: \"public-key\", id: new Uint8Array(16), transports: [\"internal\", \"hybrid\"] }] }");
  await keys.expectAnswerAsync("NotAllowedError");
  await keys.expectHeardAsync();

  await keys.askAsync("{ challenge: new Uint8Array(32), timeout: 600000, allowCredentials: [{ type: \"public-key\", id: new Uint8Array(16), transports: [\"usb\", \"internal\"] }] }");
  await keys.expectHeardAsync(keys.origin);
});

test("no page an agent controls asks for a security key or a passkey, in the page or in a frame of another site", async ({ mainProcess }) => {
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  const frame = await keys.addFrameAsync();
  await keys.plugInAsync(true);

  await keys.controlAsync(true);
  for (const place of [null, frame]) {
    await keys.askAsync(undefined, place);
    await keys.expectAnswerAsync("NotAllowedError", place);
  }
  await keys.expectHeardAsync();
});

test("on Windows a page keeps the engine's own functions and the module hears nothing of its requests", async ({ mainProcess }) => {
  test.skip(process.platform !== "win32", "Only Windows shows a window of its own.");
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);

  expect(await keys.readAsync("navigator.credentials.get.toString()")).toBe("function get() { [native code] }");
  await keys.askAsync();
  await keys.expectAnswerAsync("waits");
  await keys.expectHeardAsync();
});

test("a pop-up's request for a security key is shown too, also in an empty pop-up its page writes into", async ({ mainProcess }) => {
  test.skip(process.platform === "win32", ownWindowReason);
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);

  for (const isEmpty of [false, true]) {
    await keys.openPopUpAsync(isEmpty ? "" : "/plain");
    if (isEmpty)
      await keys.readAsync("popUp.document.open(); popUp.document.write(\"<p>Sign in</p>\"); popUp.document.close(); true");
    await keys.plugInAsync(false, true);
    await keys.askInPopUpAsync();
    await keys.expectHeardAsync(keys.origin);
    await keys.answerAsync();
    await expect.poll(() => keys.readPopUpAsync("globalThis.answer")).toBe("NotAllowedError");
    await keys.closePopUpAsync();
  }
});
