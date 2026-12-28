/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server, type ServerResponse } from "node:http";

import type { Page } from "@playwright/test";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

interface IShown {
  readonly path: string | null;
  readonly load: number | null | undefined;
}

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;

class LoadsServer {
  private readonly held: Map<string, ServerResponse> = new Map();
  private readonly answered: Set<string> = new Set();
  private readonly server: Server;

  public constructor() {
    this.server = createServer((request, response) => {
      const path = request.url ?? String.empty;
      if (path.startsWith("/held"))
        this.held.set(path, response);
      else if (path === "/redirect")
        response.writeHead(302, { Location: "/leads-back" }).end();
      else
        LoadsServer.answer(path, response.on("finish", () => this.answered.add(path)));
    });
  }

  public get origin(): string {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    return `http://127.0.0.1:${address.port}`;
  }

  public async startAsync(): Promise<void> {
    this.server.listen(0, "127.0.0.1");
    await once(this.server, "listening");
  }

  public async stopAsync(): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  public isHeld(path: string): boolean {
    return this.held.has(path);
  }

  public hasAnswered(path: string): boolean {
    return this.answered.has(path);
  }

  public release(path: string): void {
    const response = this.held.get(path);
    this.held.delete(path);
    if (!Object.isUndefined(response) && !response.destroyed)
      LoadsServer.answer(path, response);
  }

  private static answer(path: string, response: ServerResponse): void {
    const script = path === "/leads-back" ? "<script>location.replace(\"/came-back\")</script>" : String.empty;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(`<!doctype html><title>${path}</title>${script}`);
  }
}

class LoadsPage {
  private readonly window: Page;
  private readonly origin: string;
  private readonly view: string;

  private constructor(window: Page, origin: string, view: string) {
    this.window = window;
    this.origin = origin;
    this.view = view;
  }

  public static async openAsync(mainProcess: MainProcessFixture, origin: string): Promise<LoadsPage> {
    const { window } = mainProcess;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    const view = window.locator("[data-fixture-content=pages-view-0]");
    await expect(view).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin]);
    await LoadsPage.listenAsync(window);
    return new LoadsPage(window, origin, await view.getAttribute("data-view") ?? String.empty);
  }

  public static async listenAsync(window: Page): Promise<void> {
    await PageBridgeFixture.evaluateAsync(window, bridge => {
      const states: unknown[] = [];
      Reflect.set(globalThis, "loadStates", states);
      bridge.onWebViewEvent(t => states.push(t));
    });
  }

  public static async readShownAsync(window: Page): Promise<IShown[]> {
    const events = JsonReader.fromValue({ events: await window.evaluate(() => Reflect.get(globalThis, "loadStates") as unknown) }).readObjectArray("events");
    const shown = events.filter(t => ["State", "Answer"].includes(t.readString("kind"))).map(t => t.readObject("details")).map(t => ({
      path: t.hasField("address") ? URL.parse(t.readString("address"))?.pathname ?? String.empty : null,
      load: t.hasField("load") ? t.readNullableInteger("load") : undefined
    }));
    return shown.filter((t, index) => t.path !== shown[index - 1]?.path || t.load !== shown[index - 1]?.load);
  }

  public async loadAsync(path: string): Promise<number> {
    return LoadsPage.readLoad(await PageBridgeFixture.evaluateAsync(this.window, async (bridge, [view, url]) => {
      const answer = await bridge.navigateWebView("pages", view, url, false);
      (Reflect.get(globalThis, "loadStates") as unknown[]).push({ kind: "Answer", details: answer });
      return answer;
    }, [this.view, this.origin + path] as const));
  }

  public async actAsync(action: string): Promise<unknown> {
    return PageBridgeFixture.evaluateAsync(this.window, (bridge, [view, name]) => bridge.actOnWebView("pages", view, name), [this.view, action] as const);
  }

  public async moveAsync(action: string): Promise<number> {
    return LoadsPage.readLoad(await this.actAsync(action));
  }

  public async expectShownAsync(path: string, load: number | null): Promise<void> {
    await expect.poll(async () => (await this.readShownAsync()).at(-1)).toEqual({ path, load });
  }

  public readShownAsync(): Promise<IShown[]> {
    return LoadsPage.readShownAsync(this.window);
  }

  private static readLoad(answer: unknown): number {
    const reader = JsonReader.fromValue(answer);
    expect(reader.readString("kind")).toBe("Started");
    return reader.readInteger("load");
  }
}

test.describe("which load a page belongs to", () => {
  const server = new LoadsServer();
  let page: LoadsPage;

  const runAsync = (mainProcess: MainProcessFixture, script: string): Promise<unknown> => mainProcess.application.evaluate(({ webContents }, code) =>
    webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.executeJavaScript(code, true), script);

  test.beforeAll(() => server.startAsync());

  test.afterAll(() => server.stopAsync());

  test("a call's page has its number, also over a redirect, and the page that leads back at once, a link and the page's own Back have none", async ({ mainProcess }) => {
    page = await LoadsPage.openAsync(mainProcess, server.origin);
    const first = await page.loadAsync("/first");
    await page.expectShownAsync("/first", first);

    const redirected = await page.loadAsync("/redirect");
    await page.expectShownAsync("/came-back", null);

    expect(redirected).toBeGreaterThan(first);
    expect((await page.readShownAsync()).filter(t => ["/leads-back", "/came-back"].includes(t.path ?? String.empty))).toEqual([
      { path: "/leads-back", load: redirected }, { path: "/came-back", load: null }
    ]);
    const plain = await page.loadAsync("/plain");
    await page.expectShownAsync("/plain", plain);
    await runAsync(mainProcess, "location.href = \"/linked\"; null");
    await page.expectShownAsync("/linked", null);
    await runAsync(mainProcess, "history.back(); null");
    await page.expectShownAsync("/plain", null);
    await page.expectShownAsync("/plain", await page.moveAsync("Reload"));
    await page.expectShownAsync("/linked", await page.moveAsync("Forward"));
    const back = await page.moveAsync("Back");
    await page.expectShownAsync("/plain", back);
    await runAsync(mainProcess, "history.pushState(null, \"\", \"/pushed\"); null");
    await page.expectShownAsync("/pushed", back);
  });

  test("a page of the load before that shows only after a newer load started keeps the older number", async ({ mainProcess }) => {
    page = await LoadsPage.openAsync(mainProcess, server.origin);
    await page.expectShownAsync("/first", await page.loadAsync("/first"));
    let round = 0;
    await expect(async () => {
      round += 1;
      const [blocked, late, next] = [`/held-block-${round}`, `/late-${round}`, `/next-${round}`];
      await page.expectShownAsync(`/page-${round}`, await page.loadAsync(`/page-${round}`));
      await runAsync(mainProcess, `setTimeout(() => {
        const request = new XMLHttpRequest();
        request.open("GET", "${blocked}", false);
        request.send();
      }, 0); null`);
      await expect.poll(() => server.isHeld(blocked)).toBe(true);
      const older = await page.loadAsync(late);
      await expect.poll(() => server.hasAnswered(late)).toBe(true);
      const newer = await page.loadAsync(next);
      server.release(blocked);
      await page.expectShownAsync(next, newer);

      expect((await page.readShownAsync()).slice(-3)).toEqual([{ path: null, load: newer }, { path: late, load: older }, { path: next, load: newer }]);
    }).toPass();
  });

  test("a stopped load never shows its number, and neither do a link and a Back still loading when another load starts", async ({ mainProcess }) => {
    page = await LoadsPage.openAsync(mainProcess, server.origin);
    const first = await page.loadAsync("/held-first");
    await expect.poll(() => server.isHeld("/held-first")).toBe(true);
    server.release("/held-first");
    await page.expectShownAsync("/held-first", first);

    const stopped = await page.loadAsync("/held-stopped");
    await expect.poll(() => server.isHeld("/held-stopped")).toBe(true);
    expect(await page.actAsync("Stop")).toEqual({ kind: "Started" });
    server.release("/held-stopped");
    await runAsync(mainProcess, "location.href = \"/held-link\"; null");
    await expect.poll(() => server.isHeld("/held-link")).toBe(true);
    const afterLink = await page.loadAsync("/after-link");
    server.release("/held-link");
    await page.expectShownAsync("/after-link", afterLink);
    const back = await page.moveAsync("Back");
    await expect.poll(() => server.isHeld("/held-first")).toBe(true);
    const afterBack = await page.loadAsync("/after-back");
    server.release("/held-first");
    await page.expectShownAsync("/after-back", afterBack);

    const loads = (await page.readShownAsync()).filter(t => !Object.isNull(t.path)).map(t => t.load);
    expect(loads).not.toContain(stopped);
    expect(loads).not.toContain(null);
    expect(loads).not.toContain(back);
  });

  test("the page a kept session brings back in a brand-new view has the number of its opening load", async ({ mainProcess }) => {
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
    try {
      await sessions.showTwoPagesAsync();
      const isKept = await sessions.isProtectedAsync();
      await expect.poll(() => sessions.listAsync()).toHaveLength(isKept ? 1 : 0);
      await mainProcess.reopenAsync();
      await sessions.waitForViewsAsync();
      await LoadsPage.listenAsync(mainProcess.window);

      await sessions.openAsync("first");

      await expect.poll(async () => (await LoadsPage.readShownAsync(mainProcess.window)).at(-1)).toEqual({ path: isKept ? "/second" : "/first", load: 1 });
      mainProcess.acceptFailures(unprotected);
    }
    finally {
      await sessions.stopAsync();
    }
  });
});
