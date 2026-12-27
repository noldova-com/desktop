/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import type { Locator, Page } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";

const host = "127.0.0.1";
const title = "Attached page";
const connected = /^main: \S+ Web view (\S+) of pages had its page, but the window never said so, so the main process connected them\.$/u;

async function startServerAsync(): Promise<Server> {
  const server = createServer((request, response) => {
    if (request.url !== "/attached") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>${title}</title><p>${title}</p>`);
  });
  server.listen(0, host);
  await once(server, "listening");
  return server;
}

async function stopServerAsync(server: Server): Promise<void> {
  server.closeAllConnections();
  server.close();
  await once(server, "close");
}

function portOf(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The test server is not listening on a port.");
  return address.port;
}

function addWebviewAsync(window: Page, partition: string, id: string): Promise<void> {
  return window.evaluate(([name, key]) => {
    const element = document.createElement("webview");
    element.id = key;
    element.setAttribute("partition", name);
    element.setAttribute("src", "about:blank");
    element.style.cssText = "position:fixed;left:0;top:0;width:20rem;height:10rem";
    document.body.appendChild(element);
  }, [partition, id] as const);
}

function readGuestsAsync(mainProcess: MainProcessFixture): Promise<number[]> {
  return mainProcess.application.evaluate(({ BrowserWindow, webContents }) => {
    const shell = BrowserWindow.getAllWindows()[0];
    return webContents.getAllWebContents().filter(t => t.getType() === "webview" && t.hostWebContents?.id === shell?.webContents.id).map(t => t.id).sort((a, b) => a - b);
  });
}

function readGuestAsync(mainProcess: MainProcessFixture, contentsId: number, partition: string): Promise<{ url: string; title: string; isInPartition: boolean } | null> {
  return mainProcess.application.evaluate(({ session, webContents }, [id, name]) => {
    const guest = webContents.fromId(id);
    if (guest === undefined || guest.isDestroyed())
      return null;
    const storage = guest.session.getStoragePath();
    return { url: guest.getURL(), title: guest.getTitle(), isInPartition: storage !== null && storage === session.fromPartition(name).getStoragePath() };
  }, [contentsId, partition] as const);
}

function countChecksAsync(window: Page): Promise<void> {
  return window.evaluate(() => {
    const read = Object.getOwnPropertyDescriptor(Node.prototype, "isConnected")?.get;
    Object.defineProperty(Node.prototype, "isConnected", {
      configurable: true,
      get(this: Node): unknown {
        if (this instanceof Element && this.localName === "webview")
          this.setAttribute("data-checks", String(Number(this.getAttribute("data-checks")) + 1));
        return read?.call(this);
      }
    });
  });
}

function readChecksAsync(window: Page): Promise<number[]> {
  return window.evaluate(() => [...document.querySelectorAll("webview")].map(t => Number(t.getAttribute("data-checks"))));
}

test.describe("web view attach", () => {
  test("a module's web view attaches to a live <webview> in the window, loads its page in the module's own partition, and a <webview> with another partition never attaches", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const log = (): Promise<string> => readFile(path.join(mainProcess.dataDirectory, "logs", "main.log"), "utf8");
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      expect(await readGuestsAsync(mainProcess)).toEqual([]);

      const opened = JsonReader.fromValue(await PageBridgeFixture.evaluateAsync(window, t => t.openWebView("pages", { name: "pages.page", instance: "attach" }, "main")));
      const viewId = opened.readObject("view").readString("id");
      const partition = opened.readString("partition");
      await addWebviewAsync(window, partition, "attached");
      await expect.poll(() => readGuestsAsync(mainProcess)).toHaveLength(1);
      const [contentsId] = await readGuestsAsync(mainProcess);
      if (Object.isUndefined(contentsId))
        throw new Error("The <webview> has no guest.");
      const attached = await PageBridgeFixture.evaluateAsync(window, (t, [view, id]) => t.attachWebView("pages", view, id), [viewId, contentsId] as const);
      await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin]);
      const navigated = await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/attached` });

      expect(attached).toEqual({ isAttached: true });
      expect(navigated).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => readGuestAsync(mainProcess, contentsId, partition)).toEqual({ url: `${origin}/attached`, title, isInPartition: true });

      await addWebviewAsync(window, "persist:other", "intruder");

      await expect.poll(log).toContain("A <webview> in window ");
      expect(await log()).toContain(`its partition "persist:other" belongs to no web view the window opened`);
      const refused = /A <webview> in window \d+ was refused, because its partition "persist:other"/;
      await expect.poll(() => mainProcess.failures.some(t => refused.test(t))).toBe(true);
      expect(mainProcess.acceptFailures(refused)).toHaveLength(1);
      expect(await readGuestsAsync(mainProcess)).toEqual([contentsId]);
      await expect.poll(() => readGuestAsync(mainProcess, contentsId, partition)).toEqual({ url: `${origin}/attached`, title, isInPartition: true });
      await mainProcess.checkpointAsync("web-view-attached");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view whose <webview> never gets a page closes, fails the navigation that waits for it and is named in the log, and the module's other view keeps its page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const view = (index: number): Locator => window.locator(`[data-fixture-content=pages-view-${index}]`);
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await mainProcess.application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.prependOnceListener("will-attach-webview", event => event.preventDefault());
    });
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(1)).toHaveAttribute("data-view", /./);
    const [pageless, other] = [await view(0).getAttribute("data-view"), await view(1).getAttribute("data-view")];

    await window.locator("[data-fixture-content=pages-address]").fill("about:blank");
    await window.locator("[data-fixture-content=pages-address]").press("Enter");

    await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText("The address failed: WebViewClosedException: The web view is closed.", { timeout: 30_000 });
    const events = await PageBridgeFixture.payloadAsync(window, "pages.events", null);
    expect(events).toEqual(expect.arrayContaining([`${pageless} Closed`]));
    expect(events).not.toEqual(expect.arrayContaining([`${other} Closed`]));
    const closed = new RegExp(`^main: \\S+ Web view ${pageless} of pages got no page in time, so it was closed\\.$`, "u");
    await expect.poll(() => mainProcess.failures.filter(t => closed.test(t)).length).toBe(1);
    expect(mainProcess.acceptFailures(closed)).toHaveLength(1);
    expect(await readGuestsAsync(mainProcess)).toHaveLength(1);
  });

  test("a module's web views whose window misses that their pages are ready still connect, one loads the address that waits for it, and the log names both", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const url = `http://${host}:${portOf(server)}/attached`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await window.evaluate(() => document.addEventListener("dom-ready", event => event.stopImmediatePropagation(), true));
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      const views = [0, 1].map(t => window.locator(`[data-fixture-content=pages-view-${t}]`));
      for (const view of views)
        await expect(view).toHaveAttribute("data-view", /./);
      const missed = await Promise.all(views.map(t => t.getAttribute("data-view")));
      await PageBridgeFixture.payloadAsync(window, "pages.allow", [new URL(url).origin]);

      const navigated = await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url });

      expect(navigated).toEqual({ kind: "Started", origin: null });
      await expect.poll(async () => (await Promise.all((await readGuestsAsync(mainProcess)).map(t => mainProcess.application.evaluate(({ webContents }, id) => webContents.fromId(id)?.getTitle(), t))))).toContain(title);
      const named = (): (string | undefined)[] => mainProcess.failures.map(t => connected.exec(t)?.[1]).filter(t => !Object.isUndefined(t)).sort();
      await expect.poll(named).toEqual([...missed].sort());
      expect(mainProcess.acceptFailures(connected)).toHaveLength(2);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a window that misses that a view's page is ready asks about it no more once the main process connected it, while it still asks about a view without a page, and asks again once the views are mounted anew", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const firstNote = "document/notes.note/1";
    const pages = window.locator("nol-tab[data-tab-key^='document/pages.page']");
    const named = (): (string | undefined)[] => mainProcess.failures.map(t => connected.exec(t)?.[1]).filter(t => !Object.isUndefined(t));
    await mainProcess.useViewportAsync(1280, 720);
    await expect(TabDragFixture.tab(window, firstNote)).toBeVisible();
    await window.evaluate(() => {
      document.addEventListener("dom-ready", event => event.stopImmediatePropagation(), true);
      Reflect.deleteProperty(Element.prototype, "moveBefore");
    });
    await mainProcess.application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.prependOnceListener("will-attach-webview", event => event.preventDefault());
    });
    await countChecksAsync(window);
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    const views = [0, 1].map(t => window.locator(`[data-fixture-content=pages-view-${t}]`));
    for (const view of views)
      await expect(view).toHaveAttribute("data-view", /./);
    const [pageless, missed] = await Promise.all(views.map(t => t.getAttribute("data-view")));
    await expect.poll(named).toEqual([missed]);

    const [pagelessBefore = 0, missedBefore = 0] = await readChecksAsync(window);
    await expect.poll(async () => (await readChecksAsync(window))[0]).toBeGreaterThanOrEqual(pagelessBefore + 3);
    expect(missedBefore).toBeGreaterThan(0);
    expect((await readChecksAsync(window))[1]).toBe(missedBefore);

    const key = await pages.getAttribute("data-tab-key") ?? String.empty;
    await TabDragFixture.dragOntoPlateAsync(window, key, firstNote, "Right");
    await window.mouse.up();
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, key))).toEqual([key]);

    await expect.poll(() => named().sort()).toEqual([pageless, missed, missed].sort());
    expect(mainProcess.acceptFailures(connected)).toHaveLength(3);
  });
});
