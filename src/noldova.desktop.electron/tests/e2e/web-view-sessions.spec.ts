/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewReopenedFixture } from "./fixtures/web-view-reopened.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;
const refusedSession = /did not restore its kept session, as its page is not one the view may open now\./u;
const failedLoad = /Failed to load URL: \S+\/broken with error|--trace-warnings/u;

test.describe("web view sessions", () => {
  test.use({ mainProcessArguments: process.platform === "linux" ? ["--password-store=gnome-libsecret"] : [] });

  let sessions: WebViewSessionsFixture;

  test.beforeEach(async ({ mainProcess }) => {
    sessions = await WebViewSessionsFixture.startAsync(mainProcess);
  });

  test.afterEach(async () => {
    await sessions.stopAsync();
  });

  test("a web view that keeps its session comes back after a restart with its history, its scroll position and its form's text, and one whose system protects no secrets loads the asked page", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const isKept = await sessions.isProtectedAsync();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.focus", { view: 0, id: "note" });
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.type", { view: 0, text: "half a thought" });
    await sessions.runAsync<null>("scrollTo(0, 900), null");
    await expect.poll(async () => (await sessions.readStateAsync()).scroll).toBe(900);
    await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
    await expect.poll(() => mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory.getAllEntries().at(-1)?.pageState !== undefined)).toBe(true);

    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();
    await sessions.openAsync("first");

    await expect(sessions.title).toHaveText(isKept ? "Second" : "First");
    if (isKept) {
      await expect.poll(() => sessions.readStateAsync()).toEqual({ title: "Second", scroll: 900, text: "half a thought" });
      expect(await sessions.readPagesAsync()).toEqual(["/first", "/second"]);
      await sessions.runAsync<null>("history.back(), null");
      await expect(sessions.title).toHaveText("First");
    }
    expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, t => Object.keys(t).filter(u => /session/iu.test(u)))).toEqual([]);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
    await mainProcess.checkpointAsync("web-view-session-back");
  });

  test("a copy of a page that adds something at its top once it has scrolled stands at the same line", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    await sessions.showLateAsync();
    await expect.poll(() => sessions.readLineAsync()).toBe("Line 60 at 10");

    await sessions.copyAsync("Late");

    await expect.poll(() => sessions.readLineAsync(2)).toBe("Line 60 at 10");
    expect(await sessions.readLineAsync()).toBe("Line 60 at 10");
    mainProcess.acceptFailures(unprotected);
  });

  test("a web view opened with another one's history stands at the same place in it, with its scroll position and its form's text, and leaves the other one as it is", async ({ mainProcess }) => {
    const copy = 2;
    await sessions.showTwoPagesAsync();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.focus", { view: 0, id: "note" });
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.type", { view: 0, text: "half a thought" });
    await sessions.runAsync<null>("window.isSame = true, scrollTo(0, 900), null");
    await expect.poll(async () => (await sessions.readStateAsync()).scroll).toBe(900);
    await expect.poll(() => mainProcess.application.evaluate(({ webContents }) =>
      Buffer.from(webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory.getAllEntries().at(-1)?.pageState ?? "", "base64")
        .includes(Buffer.from("half a thought", "utf16le")))).toBe(true);

    await sessions.copyAsync();

    const state = { title: "Second", scroll: 900, text: "half a thought" };
    await expect.poll(() => sessions.readStateAsync(copy)).toEqual(state);
    expect(await sessions.readPagesAsync(copy)).toEqual(["/first", "/second"]);
    expect([await sessions.readStateAsync(), await sessions.runAsync<boolean>("window.isSame === true"), await sessions.runAsync<boolean>("window.isSame === true", copy)]).toEqual([state, true, false]);
    await sessions.runAsync<null>("history.back(), null", copy);
    await expect.poll(async () => (await sessions.readStateAsync(copy)).title).toBe("First");
    expect((await sessions.readStateAsync()).title).toBe("Second");
    mainProcess.acceptFailures(unprotected);
  });

  test("a closed web view's history opens once more in a later one, at the same place, with its scroll position and its form's text", async ({ mainProcess }) => {
    const { window } = mainProcess;
    const closeAsync = async (name: string, left: number): Promise<void> => {
      await window.getByRole("tab", { name }).click({ button: "middle" });
      await expect.poll(() => mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").length)).toBe(left);
    };
    await sessions.showTwoPagesAsync();
    await PageBridgeFixture.payloadAsync(window, "pages.focus", { view: 0, id: "note" });
    await PageBridgeFixture.payloadAsync(window, "pages.type", { view: 0, text: "half a thought" });
    await sessions.runAsync<null>("scrollTo(0, 900), null");
    await expect.poll(async () => (await sessions.readStateAsync()).scroll).toBe(900);
    await expect.poll(() => mainProcess.application.evaluate(({ webContents }) =>
      Buffer.from(webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory.getAllEntries().at(-1)?.pageState ?? "", "base64")
        .includes(Buffer.from("half a thought", "utf16le")))).toBe(true);
    await sessions.copyAsync();
    await expect.poll(async () => (await sessions.readStateAsync(2)).text).toBe("half a thought");
    await closeAsync("Copied page", 2);
    await closeAsync("Keeping page", 0);

    await sessions.copyAsync();

    await expect.poll(() => sessions.readStateAsync()).toEqual({ title: "Second", scroll: 900, text: "half a thought" });
    expect(await sessions.readPagesAsync()).toEqual(["/first", "/second"]);
    await sessions.runAsync<null>("history.back(), null");
    await expect(sessions.title).toHaveText("First");
    await closeAsync("Copied page", 0);
    await sessions.copyAsync("First");
    expect(await sessions.readPagesAsync()).toEqual(["/first"]);
    mainProcess.acceptFailures(unprotected);
  });

  test("a web view's kept session goes when its document closes and when its profile is cleared, and stays gone after a restart", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const count = await sessions.isProtectedAsync() ? 1 : 0;
    await expect.poll(() => sessions.listAsync()).toHaveLength(count);

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.clear", "main");
    expect(await sessions.listAsync()).toEqual([]);
    await mainProcess.reopenAsync();
    expect(await sessions.listAsync()).toEqual([]);

    await sessions.waitForViewsAsync();
    await sessions.openAsync("second");
    await expect(sessions.title).toHaveText("Second");
    await expect.poll(() => sessions.listAsync()).toHaveLength(count);
    await mainProcess.window.getByRole("tab", { name: "Keeping page" }).click({ button: "middle" });
    await expect(sessions.title).toHaveCount(0);
    await expect.poll(() => sessions.listAsync()).toEqual([]);
    await mainProcess.reopenAsync();
    expect(await sessions.listAsync()).toEqual([]);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(count === 0 ? 2 : 0);
  });

  test("a profile cleared while a failed page shows keeps no page from before the clear, also after a restart", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const isKept = await sessions.isProtectedAsync();
    const count = isKept ? 1 : 0;
    await expect.poll(() => sessions.listAsync()).toHaveLength(count);
    await sessions.failToLoadAsync();

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.clear", "main");
    expect(await sessions.listAsync()).toEqual([]);
    await sessions.navigateAsync("third");
    await expect(sessions.title).toHaveText("Third");
    await expect.poll(() => sessions.listAsync()).toHaveLength(count);
    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();
    await sessions.openAsync("first");

    await expect(sessions.title).toHaveText(isKept ? "Third" : "First");
    expect(await sessions.readPagesAsync()).toEqual([isKept ? "/third" : "/first"]);
    expect(mainProcess.acceptFailures(failedLoad).length).toBeGreaterThan(0);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
  });

  test("a kept session whose page the view may not open yet comes back with its history once it may", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const isKept = await sessions.isProtectedAsync();
    await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", ["https://example.com"]);
    await sessions.openAsync("first");
    expect(await sessions.readPagesAsync()).toEqual([]);

    await sessions.waitForViewsAsync();
    await sessions.openAsync("first");

    await expect(sessions.title).toHaveText(isKept ? "Second" : "First");
    expect(await sessions.readPagesAsync()).toEqual(isKept ? ["/first", "/second"] : ["/first"]);
    if (isKept) {
      await sessions.runAsync<null>("history.back(), null");
      await expect(sessions.title).toHaveText("First");
    }
    expect(mainProcess.acceptFailures(refusedSession)).toHaveLength(isKept ? 1 : 0);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
  });

  test("an address a person types while the kept page may not open loads on top of the kept pages, and Back leads to them", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const isKept = await sessions.isProtectedAsync();
    await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [sessions.otherOrigin]);
    await sessions.openAsync("first");
    const origins = [sessions.origin, sessions.otherOrigin];
    expect(await sessions.readPagesAsync(0, origins)).toEqual([]);

    await sessions.typeAsync(`${sessions.otherOrigin}/third`);

    await expect(sessions.title).toHaveText("Third");
    expect(await sessions.readPagesAsync(0, origins)).toEqual(isKept ? ["/first", "/second", "/third"] : ["/third"]);
    if (isKept) {
      await sessions.waitForViewsAsync();
      await sessions.runAsync<null>("history.back(), null");
      await expect(sessions.title).toHaveText("Second");
    }
    expect(mainProcess.acceptFailures(refusedSession)).toHaveLength(isKept ? 1 : 0);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
  });

  test("an address asked for after an agent's call restored a kept session loads on top of it, and a late opening navigation changes nothing", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const isKept = await sessions.isProtectedAsync();
    await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();
    if (isKept) {
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.capture", 0);
      await expect(sessions.title).toHaveText("Second");
    }

    await sessions.navigateAsync("third");
    await expect(sessions.title).toHaveText("Third");
    await sessions.openAsync("first");

    expect((await sessions.readStateAsync()).title).toBe("Third");
    expect(await sessions.readPagesAsync()).toEqual(isKept ? ["/first", "/second", "/third"] : ["/third"]);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
  });

  test("a page a kept session brings back in a view an agent controls has its first script's print refused", async ({ mainProcess }) => {
    await sessions.showTwoPagesAsync();
    const isKept = await sessions.isProtectedAsync();
    await sessions.navigateAsync("early");
    await expect(sessions.title).toHaveText("Early");
    await expect.poll(() => sessions.readPagesAsync()).toEqual(["/first", "/second", "/early"]);
    await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
    await sessions.openAsync("early");

    await expect(sessions.title).toHaveText("Early");
    await expect.poll(async () => JSON.stringify(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null))).toContain("RequestRefused");
    expect(await sessions.readPagesAsync()).toEqual(isKept ? ["/first", "/second", "/early"] : ["/early"]);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
  });
});

test.describe("web view sessions in a browser app", () => {
  test.use({
    mainProcessArguments: async ({}, use) => {
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule: "pages" }));
      await use(process.platform === "linux" ? ["--password-store=gnome-libsecret"] : []);
    }
  });

  test("a kept session whose page is a local one comes back with its history when the person opens exactly that page", async ({ mainProcess }) => {
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
    try {
      await sessions.showTwoPagesAsync();
      const isKept = await sessions.isProtectedAsync();
      await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
      await mainProcess.reopenAsync();
      await sessions.waitForViewsAsync();
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: ["https://example.com"] });

      await sessions.openAsync("second", true);

      await expect(sessions.title).toHaveText("Second");
      expect(await sessions.readPagesAsync()).toEqual(isKept ? ["/first", "/second"] : ["/second"]);
      if (isKept) {
        await sessions.runAsync<null>("history.back(), null");
        await expect(sessions.title).toHaveText("First");
      }
      expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
    }
    finally {
      await sessions.stopAsync();
    }
  });
});

test.describe("web view sessions in an app with agents", () => {
  test.use({
    mainProcessArguments: async ({}, use) => {
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), permissionsModule: "notes" }));
      await use([]);
    }
  });

  test("Back as the site of a reopened tab answers shows the site before it, and Forward returns", async ({ mainProcess }) => {
    await using reopened = await WebViewReopenedFixture.openAsync(mainProcess);
    await reopened.reopenAsync();

    expect(await reopened.goBackAsItAnswersAsync()).toMatchObject({ kind: "Started" });
    await expect(reopened.view).toHaveAttribute("data-address", reopened.before);
    await expect(reopened.view).toHaveText("First");
    expect(await reopened.readStepsAsync()).toEqual(["asked", "answered", `shown ${reopened.shown}`, "back", `shown ${reopened.before}`]);
    expect(await reopened.actAsync("Forward")).toMatchObject({ kind: "Started" });
    await expect(reopened.view).toHaveAttribute("data-address", reopened.shown);
    await expect(reopened.view).toHaveText("Second");
    mainProcess.acceptFailures(unprotected);
  });
});

test("Back before the site of a reopened tab answers shows the site before it", async ({ mainProcess }) => {
  await using reopened = await WebViewReopenedFixture.openAsync(mainProcess);
  await reopened.reopenAsync();

  expect(await reopened.actAsync("Back")).toMatchObject({ kind: "Started" });
  await expect(reopened.view).toHaveAttribute("data-address", reopened.before);
  await expect(reopened.view).toHaveText("First");
  mainProcess.acceptFailures(unprotected);
});
