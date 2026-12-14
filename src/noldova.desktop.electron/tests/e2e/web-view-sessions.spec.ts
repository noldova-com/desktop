/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";

import "@noldova/context.core";
import type { WebContents } from "electron";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

interface IPageState {
  readonly title: string;
  readonly scroll: number;
  readonly text: string;
  readonly canGoBack: boolean;
}

const host = "127.0.0.1";
const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;
const firstPage = "<!doctype html><title>First</title><p>First</p>";
const secondPage = "<!doctype html><title>Second</title><form><input id=\"note\" name=\"note\"></form><div style=\"height: 4000px\"></div>";

let server: Server;

function origin(): string {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The test server is not listening on a port.");
  return `http://${host}:${address.port}`;
}

function isProtectedAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable()
    && (process.platform !== "linux" || !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend())));
}

function runAsync<T>(mainProcess: MainProcessFixture, script: string): Promise<T> {
  return mainProcess.application.evaluate(({ webContents }, code): Promise<T> => {
    const [first] = webContents.getAllWebContents().filter((t: WebContents) => t.getType() === "webview").sort((a: WebContents, b: WebContents) => a.id - b.id);
    if (first === undefined)
      throw new Error("The window has no web view.");
    return first.executeJavaScript(code);
  }, script);
}

async function readStateAsync(mainProcess: MainProcessFixture): Promise<IPageState> {
  const page = await runAsync<Omit<IPageState, "canGoBack">>(mainProcess,
    "({ title: document.title, scroll: Math.round(scrollY), text: document.getElementById('note')?.value ?? '' })");
  const canGoBack = await mainProcess.application.evaluate(({ webContents }) =>
    webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory.canGoBack() === true);
  return { ...page, canGoBack };
}

async function listSessionsAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
  const folder = await mainProcess.application.evaluate(({ app }) => app.getPath("sessionData"));
  const files = await readdir(path.join(folder, "Partitions"), { recursive: true }).catch((): string[] => []);
  return files.filter(t => t.endsWith(".session"));
}

async function waitForViewsAsync(mainProcess: MainProcessFixture): Promise<void> {
  const window = mainProcess.window;
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin()]);
}

async function navigateAsync(mainProcess: MainProcessFixture, page: string): Promise<void> {
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: `${origin()}/${page}` });
}

async function showTwoPagesAsync(mainProcess: MainProcessFixture): Promise<void> {
  const window = mainProcess.window;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the keeping page");
  await window.keyboard.press("Enter");
  await waitForViewsAsync(mainProcess);
  await navigateAsync(mainProcess, "first");
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("First");
  await navigateAsync(mainProcess, "second");
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Second");
}

test.describe("web view sessions", () => {
  test.beforeEach(async () => {
    server = createServer((request, response) => {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(request.url === "/second" ? secondPage : firstPage);
    });
    server.listen(0, host);
    await once(server, "listening");
  });

  test.afterEach(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });

  test("a web view that keeps its session comes back after a restart with its history, its scroll position and its form's text, and one whose system protects no secrets loads the asked page", async ({ mainProcess }) => {
    await showTwoPagesAsync(mainProcess);
    const isKept = await isProtectedAsync(mainProcess);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.focus", { view: 0, id: "note" });
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.type", { view: 0, text: "half a thought" });
    await runAsync<null>(mainProcess, "scrollTo(0, 900), null");
    await expect.poll(async () => (await readStateAsync(mainProcess)).scroll).toBe(900);
    await expect.poll(() => listSessionsAsync(mainProcess)).toHaveLength(isKept ? 1 : 0);
    await expect.poll(() => mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory.getAllEntries().at(-1)?.pageState !== undefined)).toBe(true);

    await mainProcess.reopenAsync();
    await waitForViewsAsync(mainProcess);
    await navigateAsync(mainProcess, "first");

    const title = mainProcess.window.locator("[data-fixture-content=pages-view-0]");
    await expect(title).toHaveText(isKept ? "Second" : "First");
    if (isKept) {
      await expect.poll(() => readStateAsync(mainProcess)).toEqual({ title: "Second", scroll: 900, text: "half a thought", canGoBack: true });
      await runAsync<null>(mainProcess, "history.back(), null");
      await expect(title).toHaveText("First");
    }
    expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, t => Object.keys(t).filter(u => /session/iu.test(u)))).toEqual([]);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(isKept ? 0 : 2);
  });

  test("a web view's kept session goes when its document closes and when its profile is cleared, and stays gone after a restart", async ({ mainProcess }) => {
    await showTwoPagesAsync(mainProcess);
    const count = await isProtectedAsync(mainProcess) ? 1 : 0;
    await expect.poll(() => listSessionsAsync(mainProcess)).toHaveLength(count);

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.clear", "main");
    expect(await listSessionsAsync(mainProcess)).toEqual([]);
    await mainProcess.reopenAsync();
    expect(await listSessionsAsync(mainProcess)).toEqual([]);

    await waitForViewsAsync(mainProcess);
    await navigateAsync(mainProcess, "second");
    await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Second");
    await expect.poll(() => listSessionsAsync(mainProcess)).toHaveLength(count);
    await mainProcess.window.getByRole("tab", { name: "Keeping page" }).click({ button: "middle" });
    await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveCount(0);
    await expect.poll(() => listSessionsAsync(mainProcess)).toEqual([]);
    await mainProcess.reopenAsync();
    expect(await listSessionsAsync(mainProcess)).toEqual([]);
    expect(mainProcess.acceptFailures(unprotected)).toHaveLength(count === 0 ? 2 : 0);
  });
});
