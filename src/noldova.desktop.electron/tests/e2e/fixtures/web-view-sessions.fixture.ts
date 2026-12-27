/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";

import "@noldova/context.core";
import { type ElectronApplication, expect, type Locator } from "@playwright/test";
import type { WebContents } from "electron";

import { CommandSearchFixture } from "./command-search.fixture.ts";
import { LiveFolderFixture } from "./live-folder.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export interface IPageState {
  readonly title: string;
  readonly scroll: number;
  readonly text: string;
}

export class WebViewSessionsFixture {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly BROKEN_PATH: string = "/broken";
  private static readonly FIRST_PAGE: string = "<!doctype html><title>First</title><p>First</p>";
  private static readonly PAGES: ReadonlyMap<string, string> = new Map([
    ["/second", "<!doctype html><title>Second</title><form><input id=\"note\" name=\"note\"></form><div style=\"height: 4000px\"></div>"],
    ["/late", "<!doctype html><title>Late</title><style>body, p { margin: 0; } p { height: 40px; }</style><script>document.write(Array.from({ length: 200 }, (_, t) => `<p>Line ${t}</p>`).join(\"\"));"
      + "addEventListener(\"scroll\", () => fetch(\"/block\").then(() => { const block = document.createElement(\"div\"); block.id = \"block\"; block.style.height = \"100px\"; document.body.prepend(block); }), { once: true });</script>"],
    ["/early", "<!doctype html><title>Early</title><script>document.execCommand(\"print\");</script>"],
    ["/third", "<!doctype html><title>Third</title><p>Third</p>"]
  ]);

  private readonly mainProcess: MainProcessFixture;
  private readonly server: Server;

  private constructor(mainProcess: MainProcessFixture, respond: (request: IncomingMessage, response: ServerResponse) => boolean) {
    this.mainProcess = mainProcess;
    this.server = createServer((request, response) => {
      const address = request.url ?? String.empty;
      if (address === WebViewSessionsFixture.BROKEN_PATH)
        request.socket.destroy();
      else if (!respond(request, response))
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "sandbox allow-scripts allow-same-origin allow-forms" }).end(WebViewSessionsFixture.PAGES.get(address) ?? WebViewSessionsFixture.FIRST_PAGE);
    });
  }

  public static async startAsync(mainProcess: MainProcessFixture, respond: (request: IncomingMessage, response: ServerResponse) => boolean = () => false): Promise<WebViewSessionsFixture> {
    const fixture = new WebViewSessionsFixture(mainProcess, respond);
    fixture.server.listen(0, WebViewSessionsFixture.HOST);
    await once(fixture.server, "listening");
    return fixture;
  }

  public get title(): Locator {
    return this.mainProcess.window.locator("[data-fixture-content=pages-view-0]");
  }

  public async stopAsync(): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  public isProtectedAsync(): Promise<boolean> {
    return this.mainProcess.application.evaluate(async ({ safeStorage }) => await safeStorage.isAsyncEncryptionAvailable()
      && (process.platform !== "linux" || !(await safeStorage.encryptStringAsync("probe")).toString("latin1").startsWith("v10")));
  }

  public async standInAsync(): Promise<void> {
    if (process.platform !== "linux" || await this.isProtectedAsync())
      return;
    await this.mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
  }

  public static protectAsync(this: void, application: ElectronApplication): Promise<void> {
    return application.evaluate(({ safeStorage }) => {
      const mark = "stand-in:";
      safeStorage.isAsyncEncryptionAvailable = () => Promise.resolve(true);
      safeStorage.encryptStringAsync = text => Promise.resolve(Buffer.from(mark + Buffer.from(text).toString("base64")));
      safeStorage.decryptStringAsync = sealed => {
        const text = sealed.toString();
        if (!text.startsWith(mark))
          return Promise.reject(new Error("The stand-in store didn't write this."));
        return Promise.resolve({ result: Buffer.from(text.slice(mark.length), "base64").toString(), shouldReEncrypt: false });
      };
    });
  }

  public runAsync<T>(script: string, place: number = 0): Promise<T> {
    return this.mainProcess.application.evaluate(({ webContents }, [code, index]): Promise<T> => {
      const view = webContents.getAllWebContents().filter((t: WebContents) => t.getType() === "webview").sort((a: WebContents, b: WebContents) => a.id - b.id)[index];
      if (view === undefined)
        throw new Error("The window has no web view at that place.");
      return view.executeJavaScript(code);
    }, [script, place] as const);
  }

  public readStateAsync(place: number = 0): Promise<IPageState> {
    return this.runAsync<IPageState>("({ title: document.title, scroll: Math.round(scrollY), text: document.getElementById('note')?.value ?? '' })", place);
  }

  public async showLateAsync(line: number): Promise<void> {
    await this.navigateAsync("late");
    await expect(this.title).toHaveText("Late");
    await this.runAsync<null>("scrollTo(0, 1), null");
    await expect.poll(() => this.readLineAsync()).not.toBeNull();
    await this.runAsync<null>(`scrollBy(0, [...document.querySelectorAll("p")][${line}].getBoundingClientRect().top - 10), null`);
    await expect.poll(() => this.readLineAsync()).toBe(`Line ${line} at 10`);
  }

  public readLineAsync(place: number = 0): Promise<string | null> {
    return this.runAsync<string | null>("(() => { const line = [...document.querySelectorAll(\"p\")].find(t => t.getBoundingClientRect().top >= 0);"
      + "return document.getElementById(\"block\") === null || line === undefined ? null : `${line.textContent} at ${Math.round(line.getBoundingClientRect().top)}`; })()", place);
  }

  public async readPagesAsync(place: number = 0, origins: readonly string[] = [this.origin]): Promise<readonly string[]> {
    const addresses = await this.mainProcess.application.evaluate(({ webContents }, index) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index]?.navigationHistory.getAllEntries().map(t => t.url) ?? [], place);
    return addresses.filter(t => origins.some(u => t.startsWith(u))).map(t => new URL(t).pathname);
  }

  public async listAsync(): Promise<readonly string[]> {
    const folder = await this.mainProcess.application.evaluate(({ app }) => app.getPath("sessionData"));
    const partitions = path.join(folder, "Partitions");
    const files = await new LiveFolderFixture().filesAsync(partitions);
    return files.filter(t => t.endsWith(".session")).map(t => path.relative(partitions, t));
  }

  public async waitForViewsAsync(): Promise<void> {
    const window = this.mainProcess.window;
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [this.origin, this.otherOrigin]);
  }

  public async navigateAsync(page: string): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.navigate", { view: 0, url: `${this.origin}/${page}` });
  }

  public async openAsync(page: string, opensLocal: boolean = false): Promise<void> {
    const view = await this.title.getAttribute("data-view") ?? String.empty;
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, url, isLocal]) => t.navigateWebView("pages", id, url, true, false, false, isLocal), [view, `${this.origin}/${page}`, opensLocal] as const);
  }

  public async typeAsync(url: string): Promise<void> {
    const view = await this.title.getAttribute("data-view") ?? String.empty;
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, address]) => t.navigateWebView("pages", id, address, false, true), [view, url] as const);
  }

  public async copyAsync(title: string = "Second"): Promise<void> {
    const window = this.mainProcess.window;
    await CommandSearchFixture.searchAsync(window, "Copy the keeping page");
    await window.keyboard.press("Enter");
    const page = window.locator("nol-pages-page").filter({ has: window.locator("[data-fixture-content=pages-page-copy]") }).locator("[data-fixture-content=pages-view-0]");
    await expect(window.locator("[data-fixture-content=pages-page-copy]")).toBeVisible();
    await expect(page).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [this.origin, this.otherOrigin]);
    const view = await page.getAttribute("data-view") ?? String.empty;
    await PageBridgeFixture.evaluateAsync(window, (t, [id, url]) => t.navigateWebView("pages", id, url, true), [view, `${this.origin}/first`] as const);
    await expect(page).toHaveText(title);
  }

  public async failToLoadAsync(): Promise<void> {
    await this.navigateAsync(WebViewSessionsFixture.BROKEN_PATH.slice(1));
    await expect.poll(async () => JSON.stringify(await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.events", null))).toContain("LoadFailed");
  }

  public async showTwoPagesAsync(): Promise<void> {
    const window = this.mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the keeping page");
    await window.keyboard.press("Enter");
    await this.waitForViewsAsync();
    await this.navigateAsync("first");
    await expect(this.title).toHaveText("First");
    await this.navigateAsync("second");
    await expect(this.title).toHaveText("Second");
  }

  public get otherOrigin(): string {
    return this.origin.replace(WebViewSessionsFixture.HOST, "localhost");
  }

  public get origin(): string {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The test server is not listening on a port.");
    return `http://${WebViewSessionsFixture.HOST}:${address.port}`;
  }
}
