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

test("a pop-up asks on its own window which of the key's several accounts to use, and the module hears only its request", async ({ mainProcess }) => {
  test.skip(process.platform === "win32", ownWindowReason);
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  await keys.openPopUpAsync("/plain");
  await keys.plugInAsync(true, true);
  for (const name of ["Ada", "Grace"]) {
    await keys.saveAccountInPopUpAsync(name);
    await keys.expectHeardAsync(keys.origin, "ended");
  }

  await keys.answerPopUpBoxesAsync("Grace");
  await keys.askInPopUpAsync();
  await expect.poll(() => keys.readPopUpAsync("globalThis.answer")).toBe("key of Grace");
  await keys.expectHeardAsync(keys.origin, "ended");

  await keys.answerPopUpBoxesAsync("Cancel");
  await keys.askInPopUpAsync();
  await expect.poll(() => keys.readPopUpAsync("globalThis.answer")).toBe("NotAllowedError");
  await keys.expectHeardAsync(keys.origin, "ended");
  const { host } = new URL(keys.origin);
  expect(await keys.readPopUpBoxesAsync()).toEqual(Array.from({ length: 2 }, () => `${host} asks which account on your security key to use. pop-up`));
  await keys.closePopUpAsync();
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

test("no page an agent controls gets a security key through a function it kept from before, in the page or in a frame of another site", async ({ mainProcess }) => {
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  const frame = await keys.addFrameAsync();
  await keys.unplugAsync();
  for (const place of [null, frame])
    await keys.keepFunctionAsync(place);

  await keys.controlAsync(true);
  for (const place of [null, frame]) {
    await keys.askKeptAsync(place);
    await keys.expectAnswerAsync(process.platform === "win32" ? "waits" : "NotAllowedError", place);
  }
  if (process.platform === "win32")
    await keys.touchAsync();
  for (const place of [null, frame])
    await keys.expectAnswerAsync("NotAllowedError", place);
  await keys.expectHeardAsync();
});

test("a request with a signal of another frame is shown and cancelled as any other, and refused in a page an agent controls", async ({ mainProcess }) => {
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  const signal = ", signal: other.signal";
  await keys.readAsync("document.body.append(document.createElement(\"iframe\")); globalThis.other = new (document.querySelector(\"iframe\").contentWindow.AbortController)(); true");

  if (process.platform !== "win32") {
    await keys.askAsync(undefined, null, signal);
    await keys.expectHeardAsync(keys.origin);
    await keys.answerAsync();
    await keys.expectAnswerAsync("NotAllowedError");
    await keys.pressAsync();
    await keys.askAsync(undefined, null, signal);
    await keys.expectHeardAsync(keys.origin);
    await keys.readAsync("other.abort(); true");
    await keys.expectHeardAsync("ended");
    await keys.expectAnswerAsync("AbortError");
    await keys.readAsync("globalThis.other = new (document.querySelector(\"iframe\").contentWindow.AbortController)(); true");
  }

  await keys.controlAsync(true);
  await keys.askAsync(undefined, null, signal);
  await keys.expectAnswerAsync("NotAllowedError");
  await keys.expectHeardAsync();
});

test("a page that changed its own objects is shown, cancelled and refused as any other", async ({ mainProcess }) => {
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  await keys.readAsync(`(() => {
    const ended = AbortSignal.abort();
    globalThis.seen = [];
    const options = Object.assign(document.all, { publicKey: { challenge: new Uint8Array(32), timeout: 600000 } });
    globalThis.ask = () => {
      globalThis.end = new AbortController();
      const signal = Object.setPrototypeOf(end.signal, null);
      globalThis.answers = ["waits", "waits"];
      [options, { __proto__: null, publicKey: options.publicKey, signal }].forEach((t, index) => {
        navigator.credentials.get(t).then(() => { answers[index] = "key"; }, error => { answers[index] = error.name; });
      });
      return true;
    };
    for (const name of ["signal", "once", "cancelable", "relatedTarget", "apply"])
      Object.defineProperty(Object.prototype, name, { configurable: true, get() { seen.push(String(globalThis.event?.type)); return name === "signal" ? ended : undefined; } });
    Object.defineProperty(AbortSignal, Symbol.hasInstance, { value: () => false });
    AbortSignal.any = () => { seen.push("any"); return ended; };
    return true;
  })()`);

  await keys.controlAsync(true);
  await keys.readAsync("Object.defineProperty(document.all, \"signal\", { value: undefined, configurable: true }); ask()");
  await expect.poll(() => keys.readAsync("answers.join()")).toBe("NotAllowedError,NotAllowedError");
  await keys.controlAsync(false);
  if (process.platform !== "win32") {
    await keys.pressAsync();
    await keys.readAsync("ask()");
    await keys.expectHeardAsync(keys.origin);
    await keys.answerAsync();
    await expect.poll(() => keys.readAsync("answers.join()")).toMatch(/^(NotAllowedError|OperationError),(NotAllowedError|OperationError)$/);
  }
  expect(await keys.readAsync("seen.join()")).toBe("");
});

test("an open pop-up asks for no security key once an agent controls its view", async ({ mainProcess }) => {
  await using keys = await WebViewSecurityKeyFixture.openAsync(mainProcess);
  await keys.openPopUpAsync("/plain");

  await keys.controlAsync(true);
  await keys.askInPopUpAsync();

  await expect.poll(() => keys.readPopUpAsync("globalThis.answer")).toBe("NotAllowedError");
  await keys.expectHeardAsync();
  await keys.closePopUpAsync();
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
