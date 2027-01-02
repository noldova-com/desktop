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
import { PdfDocument } from "./fixtures/pdf-document.ts";
import { WebViewFormsFixture } from "./fixtures/web-view-forms.fixture.ts";
import { WebViewPdfFixture } from "./fixtures/web-view-pdf.fixture.ts";
import { WebViewVideoFixture } from "./fixtures/web-view-video.fixture.ts";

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
    return PageBridgeFixture.evaluateAsync(mainProcess.window, (t, [id, isTrial]) => {
      t.setWebViewShown("pages", id, false);
      return t.sleepWebView("pages", id, isTrial);
    }, [view, isOnlyAsked] as const);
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
    const view = await forms.sessions.title.getAttribute("data-view") ?? String.empty;
    expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, (t, id) => t.sleepWebView("pages", id, false), view)).toBe("Shown");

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

  for (const [name, kind, before, isFound, after] of [
    ["adds something at its top once it has scrolled", "", "Line 60 at 10", true, "Line 60 at 10"],
    ["says other times beside its lines", "times", "Line 60 at 10", true, "Line 60 at 10"],
    ["has a scrolled box at the top of the view", "box", "Line 60 at 50", true, "Line 60 at 50"],
    ["has an editable area at the top of the view", "editable", "Line 60 at 50", true, "Line 60 at 50"],
    ["has bars that stay in place", "bars", "Line 60 at 10", true, "Line 60 at 10"],
    ["has a form with a field named children", "form", "Line 60 at 10", true, "Line 60 at 10"],
    ["draws the text at the top no more", "closed", "Line 60 at 50", false, "Line 60 at 10"],
    ["has the text at the top no more", "gone", "Line 60 at 50", false, "Line 60 at 50"],
    ["restores its scroll itself", "manual", "Line 60 at 10", false, "Line 13 at 20"]
  ] as const)
    test(`a page that ${name} comes back ${isFound ? "at the same line" : "by its scroll"}`, async ({ mainProcess }) => {
      await forms.sessions.showLateAsync(kind);
      await expect.poll(() => forms.sessions.readLineAsync()).toBe(before);
      const readAnswersAsync = await forms.sessions.watchTextsAsync();
      expect(await sleepAsync(mainProcess)).toBe("Asleep");

      await wakeAsync(mainProcess);

      await expect(forms.sessions.title).toHaveText("Late");
      await expect.poll(readAnswersAsync).toEqual([isFound]);
      await expect.poll(() => forms.sessions.readLineAsync()).toBe(after);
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
    await forms.showAsync("closed");
    await forms.pressAsync("document.getElementById('host')");
    await expect.poll(() => forms.sessions.runAsync("document.activeElement.id")).toBe("host");
    expect(await forms.sessions.runAsync("document.execCommand('insertText', false, 'draft')")).toBe(true);
    expect(await sleepAsync(mainProcess), "closed").toBe("TypedText");
    await forms.showAsync("plain");
    await forms.enterAsync("draft", "document.getElementById('note')");
    await forms.sessions.runAsync<null>("globalThis.field = document.getElementById('note'), field.remove(), null");
    expect(await sleepAsync(mainProcess, true), "out of the page").toBe("Asleep");
    await forms.sessions.runAsync<null>("document.body.append(field), null");
    expect(await sleepAsync(mainProcess, true), "back in the page").toBe("TypedText");
    await forms.sessions.runAsync<null>("field.value = '', null");
    expect(await sleepAsync(mainProcess)).toBe("Asleep");
  });

  test("a page whose silent or paused video is in the small window stays awake until the video is back", async ({ mainProcess }) => {
    expect(await WebViewVideoFixture.moveNewOutAsync(mainProcess)).toBe("moved");
    await expect.poll(() => sleepAsync(mainProcess, true)).toBe("PictureInPicture");
    await forms.sessions.runAsync<null>("video.pause(), null");
    expect(await sleepAsync(mainProcess)).toBe("PictureInPicture");
    expect(await forms.sessions.runAsync("document.pictureInPictureElement === video && video.paused")).toBe(true);

    await forms.sessions.runAsync<null>("document.exitPictureInPicture().then(() => null)");
    await expect.poll(() => sleepAsync(mainProcess)).toBe("Asleep");
  });

  test("a PDF nobody changed falls asleep, and one the person filled in stays awake", async ({ mainProcess }) => {
    await forms.sessions.navigateAsync(PdfDocument.FORM_PATH.slice(1));
    await expect.poll(() => WebViewPdfFixture.readOpenAsync(mainProcess)).toEqual([2]);
    await expect.poll(() => sleepAsync(mainProcess, true)).toBe("Asleep");
    await expect(async () => {
      await mainProcess.window.locator("webview").first().click();
      await mainProcess.window.keyboard.type("Quince");
      await expect.poll(() => sleepAsync(mainProcess, true), { timeout: 3_000 }).toBe("UnsavedPdf");
    }).toPass({ timeout: 25_000 });

    await forms.sessions.navigateAsync(PdfDocument.PATH.slice(1));
    await expect.poll(() => sleepAsync(mainProcess)).toBe("Asleep");
  });

  test("a page that asks before it closes stays awake also when its module sends it to another address at that moment", async ({ mainProcess }) => {
    await forms.showAsync("asks");
    await forms.pressAsync("document.getElementById('note')");
    await expect.poll(() => forms.sessions.runAsync("navigator.userActivation.hasBeenActive")).toBe(true);
    await mainProcess.application.evaluate(({ webContents }) => {
      const [view] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (view === undefined)
        throw new Error("The window has no web view.");
      const loadAsync = view.loadURL.bind(view);
      const next = Promise.withResolvers<void>();
      view.loadURL = async (url, options) => {
        if (url === "about:blank") {
          Reflect.set(globalThis, "isAskedToLeave", true);
          await next.promise;
          await loadAsync(url, options);
        }
        else {
          next.resolve();
          await Promise.resolve();
          await loadAsync(url, options);
        }
      };
    });

    const answer = sleepAsync(mainProcess);
    await expect.poll(() => mainProcess.application.evaluate(() => Reflect.get(globalThis, "isAskedToLeave"))).toBe(true);
    await forms.sessions.navigateAsync("third");

    expect(await answer).toBe("RefusesToClose");
    expect(await forms.sessions.runAsync("document.title")).toBe("asks");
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
