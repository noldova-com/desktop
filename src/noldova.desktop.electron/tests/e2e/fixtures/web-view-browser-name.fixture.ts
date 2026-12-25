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
import { expect } from "@playwright/test";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { ViewPressFixture } from "./view-press.fixture.ts";

export class WebViewBrowserNameFixture implements AsyncDisposable {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly TOLD_PATH: string = "/told/";
  private static readonly SCRIPT_TYPE: string = "text/javascript; charset=utf-8";

  private readonly mainProcess: MainProcessFixture;
  private readonly server: Server;
  private readonly sent: Map<string, string>;
  private readonly told: Map<string, string>;
  private readonly brands: Set<string>;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.sent = new Map();
    this.told = new Map();
    this.brands = new Set();
    this.server = createServer((request, response) => this.serve(request, response));
    this.server.on("upgrade", (request, socket) => {
      this.note(request);
      socket.destroy();
    });
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewBrowserNameFixture> {
    const names = new WebViewBrowserNameFixture(mainProcess);
    names.server.listen(0, WebViewBrowserNameFixture.HOST);
    await once(names.server, "listening");
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    const origin = `http://${WebViewBrowserNameFixture.HOST}:${names.port}`;
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, `http://localhost:${names.port}`]);
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/page` });
    await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Named");
    return names;
  }

  public get brandHints(): readonly string[] {
    return [...this.brands];
  }

  private get port(): number {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return address.port;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  public readSent(path: string): string | null {
    return this.sent.get(path) ?? null;
  }

  public readTold(place: string): string | null {
    return this.told.get(place) ?? null;
  }

  public async visitPopUpAsync(): Promise<void> {
    expect(await new ViewPressFixture(this.mainProcess).pressAsync(null, 50, 20, "left")).toBe(true);
    await expect.poll(() => this.readTold("pop-up")).not.toBeNull();
    expect(this.mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(1);
    await this.runAsync("globalThis.popUp.close()");
    await expect.poll(() => this.runAsync("globalThis.popUp.closed")).toBe(true);
  }

  public runAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(({ webContents }, code) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? null : first.executeJavaScript(code);
    }, script);
  }

  private note(request: IncomingMessage): void {
    this.sent.set(request.url ?? String.empty, request.headers["user-agent"] ?? String.empty);
    const brands = request.headers["sec-ch-ua"];
    if (Object.isString(brands))
      this.brands.add(brands);
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const path = request.url ?? String.empty;
    this.note(request);
    if (path.startsWith(WebViewBrowserNameFixture.TOLD_PATH)) {
      let text = String.empty;
      request.setEncoding("utf8").on("data", (part: string) => text += part).on("end", () => {
        this.told.set(path.slice(WebViewBrowserNameFixture.TOLD_PATH.length), text);
        response.writeHead(204).end();
      });
      return;
    }
    if (path.endsWith("worker"))
      response.writeHead(200, { "Content-Type": WebViewBrowserNameFixture.SCRIPT_TYPE }).end(WebViewBrowserNameFixture.formatTelling(path));
    else if (path === "/file")
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=\"named.bin\"" }).end("named");
    else
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(`<!doctype html><title>Named</title><script>${WebViewBrowserNameFixture.formatTelling(path)}</script>${path === "/page" ? this.formatPage() : String.empty}`);
  }

  private formatPage(): string {
    return "<body style=\"margin:0\"><div id=\"open\" style=\"width:200px;height:100px\">Open</div><a id=\"file\" href=\"/file\">File</a>"
      + `<iframe src="/frame"></iframe><iframe src="http://localhost:${this.port}/other-frame"></iframe>`
      + "<script>document.getElementById(\"open\").addEventListener(\"mousedown\", () => { globalThis.popUp = window.open(\"/pop-up\", \"named\", \"width=300,height=200\"); });"
      + `new Worker("/worker"); new WebSocket("ws://${WebViewBrowserNameFixture.HOST}:${this.port}/socket");`
      + "const shared = new SharedWorker(URL.createObjectURL(new Blob([\"onconnect = event => event.ports[0].postMessage(navigator.userAgent)\"]))).port;"
      + `shared.onmessage = event => { void fetch("${WebViewBrowserNameFixture.TOLD_PATH}shared-worker", { method: "POST", body: event.data }); };</script></body>`;
  }

  private static formatTelling(path: string): string {
    return `void fetch("${WebViewBrowserNameFixture.TOLD_PATH}${path.slice(1)}", { method: "POST", body: navigator.userAgent });`;
  }
}
