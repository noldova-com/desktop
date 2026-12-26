/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import "@noldova/context.core";
import { expect, type Locator } from "@playwright/test";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class WebViewStuckFixture implements AsyncDisposable {
  private static readonly SITE: string = "localhost";
  private static readonly OTHER_SITE: string = "127.0.0.1";
  private static readonly SOON: string = "const soon = run => { const channel = new MessageChannel(); "
    + "channel.port1.onmessage = run; channel.port2.postMessage(0); };";
  private static readonly SCRIPTS: ReadonlyMap<string, string> = new Map([
    ["loop", "globalThis.hang = () => soon(() => { for (;;); });"],
    ["again", "globalThis.hang = () => soon(function run() { soon(run); for (;;); });"],
    ["leave", "addEventListener(\"beforeunload\", () => undefined); globalThis.hang = () => soon(() => { for (;;); });"],
    ["busy", "globalThis.hang = () => soon(() => { const end = performance.now() + 3500; while (performance.now() < end); document.title = \"done\"; });"]
  ]);

  private readonly mainProcess: MainProcessFixture;
  private readonly site: Server;
  private readonly other: Server;
  private held: ServerResponse | null = null;
  private forms: number = 0;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.site = createServer((request, response) => this.serve(request, response));
    this.other = createServer((request, response) => this.serve(request, response));
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewStuckFixture> {
    const stuck = new WebViewStuckFixture(mainProcess);
    stuck.site.listen(0, WebViewStuckFixture.SITE);
    stuck.other.listen(0, WebViewStuckFixture.OTHER_SITE);
    await Promise.all([stuck.site, stuck.other].map(t => once(t, "listening")));
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await window.keyboard.press("Enter");
    await expect(stuck.view(1)).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [stuck.format("site", String.empty), stuck.format("other", String.empty)]);
    await PageBridgeFixture.evaluateAsync(window, bridge => {
      const kinds: string[] = [];
      Object.assign(globalThis, { heardKinds: kinds });
      bridge.onWebViewEvent(event => kinds.push(String(Reflect.get(Object(event), "kind"))));
    });
    return stuck;
  }

  public get hasHeld(): boolean {
    return !Object.isNull(this.held);
  }

  public get formCount(): number {
    return this.forms;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const server of [this.site, this.other]) {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  }

  private get box(): Locator {
    return this.mainProcess.window.locator(".nol-page-box-cover");
  }

  public view(index: number): Locator {
    return this.mainProcess.window.locator(`[data-fixture-content=pages-view-${index}]`);
  }

  public format(site: "site" | "other", path: string): string {
    const [server, host] = site === "site" ? [this.site, WebViewStuckFixture.SITE] : [this.other, WebViewStuckFixture.OTHER_SITE];
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return `http://${host}:${address.port}${path}`;
  }

  public letGo(): void {
    this.held?.end(WebViewStuckFixture.formatPage("slow", String.empty));
    this.held = null;
  }

  public async loadAsync(index: number, url: string): Promise<unknown> {
    const view = await this.view(index).getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, address]) => bridge.navigateWebView("pages", id, address, false, true),
      [String(view), url] as const);
  }

  public async actAsync(index: number, action: "Back" | "Reload"): Promise<unknown> {
    const view = await this.view(index).getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, name]) => bridge.actOnWebView("pages", id, name),
      [String(view), action] as const);
  }

  public async showAsync(index: number, url: string, title: string): Promise<void> {
    await this.loadAsync(index, url);
    await this.expectShownAsync(index, title);
  }

  public async expectShownAsync(index: number, title: string): Promise<void> {
    await expect(this.view(index)).toHaveText(title, { timeout: 15_000 });
    await expect.poll(() => this.answersAsync(index), `The page of view ${index} answers.`).toBe(true);
  }

  public async sendFormAsync(index: number, path: string): Promise<void> {
    await this.runAsync(index, `{
      const form = document.createElement("form");
      form.method = "post";
      form.action = ${JSON.stringify(path)};
      document.body.append(form);
      form.submit();
    }`);
    await expect.poll(async () => (await this.readHistoryAsync(index)).at(-1)).toBe(path);
  }

  public async expectQuestionAsync(): Promise<void> {
    await expect(this.box.getByRole("heading")).toHaveText(`Send the form to ${new URL(this.format("site", String.empty)).host} again?`);
  }

  public async sendAgainAsync(): Promise<void> {
    const button = this.box.getByRole("button", { name: "Send again", exact: true });
    await expect(async () => {
      if (await button.count() > 0)
        await button.click({ timeout: 1000 });
      expect(await this.box.count()).toBe(0);
    }).toPass({ timeout: 10_000 });
  }

  public async sendAgainAndStopAsync(index: number): Promise<void> {
    const view = await this.view(index).getAttribute("data-view");
    await expect(async () => {
      const answer = await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, id) => {
        document.querySelector<HTMLElement>(".nol-page-box-cover [data-nol-page-box=Accept]")?.click();
        return document.querySelector(".nol-page-box-cover") === null ? bridge.actOnWebView("pages", id, "Stop") : null;
      }, String(view));
      expect(answer).toEqual({ kind: "Started" });
    }).toPass({ timeout: 10_000 });
  }

  public async hangAsync(index: number): Promise<void> {
    await this.runAsync(index, "hang(); 0");
    await expect.poll(() => this.answersAsync(index), `The page of view ${index} is stuck.`).toBe(false);
  }

  public answersAsync(index: number): Promise<boolean> {
    return this.mainProcess.application.evaluate(async ({ webContents }, place) => {
      const guest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[place];
      if (guest === undefined || guest.isLoading())
        return false;
      const { promise, resolve } = Promise.withResolvers<boolean>();
      AbortSignal.timeout(300).addEventListener("abort", () => resolve(false));
      guest.mainFrame.executeJavaScript("0").then(() => resolve(true), () => resolve(false));
      return promise;
    }, index);
  }

  public runAsync(index: number, script: string, isInFrame: boolean = false): Promise<unknown> {
    return this.mainProcess.application.evaluate(({ webContents }, [place, code, inFrame]) => {
      const guest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[place];
      return (inFrame ? guest?.mainFrame.frames[0] : guest?.mainFrame)?.executeJavaScript(code);
    }, [index, script, isInFrame] as const);
  }

  public readProcessAsync(index: number, isInFrame: boolean = false): Promise<number | null> {
    return this.mainProcess.application.evaluate(({ webContents }, [place, inFrame]) => {
      const guest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[place];
      return (inFrame ? guest?.mainFrame.frames[0] : guest?.mainFrame)?.osProcessId ?? null;
    }, [index, isInFrame] as const);
  }

  public readHistoryAsync(index: number): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(({ webContents }, place) => {
      const guest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[place];
      return guest === undefined ? [] : guest.navigationHistory.getAllEntries().map(t => new URL(t.url).pathname);
    }, index);
  }

  public readKindsAsync(): Promise<readonly string[]> {
    return this.mainProcess.window.evaluate(() => {
      const kinds: unknown = Reflect.get(globalThis, "heardKinds");
      return Array.isArray(kinds) ? kinds.map(t => String(t)) : [];
    });
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const name = (request.url ?? String.empty).slice(1);
    if (request.method === "POST")
      this.forms += 1;
    if (name === "file") {
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=\"a.bin\"" }).end("a");
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    if (name === "slow")
      this.held = response;
    else if (name === "spin")
      response.end(`${WebViewStuckFixture.formatPage(name, String.empty)}<script>while (${this.forms === 1});</script>`);
    else
      response.end(WebViewStuckFixture.formatPage(name, name === "framed" ? `<iframe src="${this.format("site", "/calm")}"></iframe>` : String.empty));
  }

  private static formatPage(name: string, content: string): string {
    const script = `${WebViewStuckFixture.SOON}${WebViewStuckFixture.SCRIPTS.get(name) ?? String.empty}`;
    return `<!doctype html><title>${name}</title><input id="note">${content}<script>${script}</script>`;
  }
}
