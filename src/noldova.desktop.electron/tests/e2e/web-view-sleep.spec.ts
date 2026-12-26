/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewFormsFixture } from "./fixtures/web-view-forms.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;

test.describe("a sleeping web view", () => {
  let forms: WebViewFormsFixture;

  test.beforeEach(async ({ mainProcess }) => {
    forms = await WebViewFormsFixture.startAsync(mainProcess);
    await forms.sessions.showTwoPagesAsync();
  });

  test.afterEach(async ({ mainProcess }) => {
    mainProcess.acceptFailures(unprotected);
    await forms.sessions.stopAsync();
  });

  const sleepAsync = async (mainProcess: MainProcessFixture, isOnlyAsked: boolean = false): Promise<unknown> => {
    const view = await forms.sessions.title.getAttribute("data-view") ?? String.empty;
    return PageBridgeFixture.evaluateAsync(mainProcess.window, (t, [id, isTrial]) => t.sleepWebView("pages", id, isTrial), [view, isOnlyAsked] as const);
  };
  const countAsync = (mainProcess: MainProcessFixture): Promise<number> =>
    mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").length);
  const wakeAsync = async (mainProcess: MainProcessFixture): Promise<void> => {
    await mainProcess.window.reload();
    await forms.sessions.waitForViewsAsync();
    await forms.sessions.openAsync("first");
  };

  test("its page is gone from the engine, and it comes back at the same page and scroll with Back, also where the system protects no secrets", async ({ mainProcess }) => {
    await forms.sessions.runAsync<null>("scrollTo(0, 900), null");
    await expect.poll(async () => (await forms.sessions.readStateAsync()).scroll).toBe(900);
    const count = await countAsync(mainProcess);

    expect(await sleepAsync(mainProcess)).toBe("Asleep");

    await expect.poll(() => countAsync(mainProcess)).toBe(count - 1);
    expect(await forms.sessions.listAsync()).toHaveLength(await forms.sessions.isProtectedAsync() ? 1 : 0);
    await wakeAsync(mainProcess);
    await expect(forms.sessions.title).toHaveText("Second");
    await expect.poll(async () => (await forms.sessions.readStateAsync()).scroll).toBe(900);
    expect(await forms.sessions.readPagesAsync()).toEqual(["/first", "/second"]);
    await mainProcess.checkpointAsync("web-view-woken");
    await forms.sessions.runAsync<null>("history.back(), null");
    await expect(forms.sessions.title).toHaveText("First");
  });

  test("a site taken out while it sleeps doesn't come back", async ({ mainProcess }) => {
    expect(await sleepAsync(mainProcess)).toBe("Asleep");

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", { addresses: [`${forms.sessions.origin}/second`] }).catch(() => undefined);

    await wakeAsync(mainProcess);
    await expect(forms.sessions.title).toHaveText("First");
    expect(await forms.sessions.readPagesAsync()).toEqual(["/first"]);
  });

  test("typed text keeps it awake in a page, a frame, a shadow root and an editable area until it is gone", async ({ mainProcess }) => {
    const fields: readonly (readonly [string, string])[] = [
      ["plain", "document.getElementById('note')"],
      ["inner", "document.getElementById('secret')"],
      ["other", "document.getElementById('secret')"],
      ["editor", "document.getElementById('host')?.shadowRoot.firstChild"]
    ];
    for (const [page, field] of fields) {
      await forms.showAsync(page);
      await forms.enterAsync("draft", field);
      expect(await sleepAsync(mainProcess), page).toBe("TypedText");
      expect(await sleepAsync(mainProcess, true), page).toBe("TypedText");
      expect((await forms.runInFramesAsync(`(() => { const field = ${field}; return field ? field.value ?? field.textContent : null; })()`)), page).toContain("draft");
    }
    await forms.showAsync("plain");
    await forms.enterAsync("draft", "document.getElementById('note')");
    await forms.sessions.runAsync<null>("document.getElementById('note').value = '', null");
    expect(await sleepAsync(mainProcess)).toBe("Asleep");
  });

  test("an upload without an answer and a page that asks before it closes keep it awake, without a question to the person", async ({ mainProcess }) => {
    await forms.sessions.runAsync<null>("globalThis.isSent = false, fetch('/slow', { method: 'POST', body: 'made up' }).then(() => { globalThis.isSent = true; }), null");
    await expect.poll(() => sleepAsync(mainProcess)).toBe("Sending");
    forms.answerSlow();
    await expect.poll(() => forms.sessions.runAsync("globalThis.isSent")).toBe(true);

    await forms.showAsync("asks");
    await forms.pressAsync("document.getElementById('note')");
    await expect.poll(() => forms.sessions.runAsync("navigator.userActivation.hasBeenActive"), "The engine takes a refusal only from a page the person has used.").toBe(true);
    expect(await sleepAsync(mainProcess, true)).toBe("Asleep");
    expect(await sleepAsync(mainProcess)).toBe("RefusesToClose");
    expect(await forms.sessions.runAsync("document.title")).toBe("asks");
    await expect(mainProcess.window.getByRole("dialog")).toHaveCount(0);
  });
});
