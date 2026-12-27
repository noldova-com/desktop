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
import { expect, type ElectronApplication, type Locator } from "@playwright/test";
import type { HeadersReceivedResponse, OnHeadersReceivedListenerDetails } from "electron";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class WebViewLocalFixture implements AsyncDisposable {
  public static readonly NAMED_ARGUMENTS: readonly string[] = ["--host-resolver-rules=MAP nas 127.0.0.1"];
  public static readonly NAS: string = "192.168.1.20";
  private static readonly NAME: string = "nas";
  private static readonly ROUTER: string = "127.0.0.1";
  private static readonly SITE: string = "localhost";
  private static readonly TYPES: ReadonlyMap<string, string> = new Map([["css", "text/css"], ["js", "text/javascript"], ["svg", "image/svg+xml"], ["txt", "text/plain"]]);

  private readonly mainProcess: MainProcessFixture;
  private readonly router: Server;
  private readonly site: Server;
  private readonly asked: string[] = [];
  private redirected: number = 0;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.router = createServer((request, response) => this.serveRouter(request, response));
    this.router.on("upgrade", (request, socket) => {
      this.asked.push(request.url ?? String.empty);
      socket.destroy();
    });
    this.site = createServer((request, response) => this.serveSite(request, response));
  }

  public static async openNamedAsync(mainProcess: MainProcessFixture): Promise<WebViewLocalFixture> {
    await mainProcess.prepareStartsAsync(WebViewLocalFixture.answerNamesAsync);
    return WebViewLocalFixture.openAsync(mainProcess);
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewLocalFixture> {
    const local = new WebViewLocalFixture(mainProcess);
    local.router.listen(0, WebViewLocalFixture.ROUTER);
    local.site.listen(0, WebViewLocalFixture.SITE);
    await Promise.all([local.router, local.site].map(t => once(t, "listening")));
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", { publicOrigins: [local.siteOrigin] });
    return local;
  }

  public get routerOrigin(): string {
    return WebViewLocalFixture.originOf(this.router, WebViewLocalFixture.ROUTER);
  }

  public get namedOrigin(): string {
    return WebViewLocalFixture.originOf(this.router, WebViewLocalFixture.NAME);
  }

  public get siteOrigin(): string {
    return WebViewLocalFixture.originOf(this.site, WebViewLocalFixture.SITE);
  }

  public get view(): Locator {
    return this.mainProcess.window.locator("[data-fixture-content=pages-view-0]");
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const server of [this.router, this.site]) {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  }

  public get redirects(): number {
    return this.redirected;
  }

  public takeAsked(): readonly string[] {
    return this.asked.splice(0).sort();
  }

  public readAsked(): readonly string[] {
    return [...this.asked].sort();
  }

  public async moveNameAsync(address: string): Promise<void> {
    await this.mainProcess.application.evaluate((_electron, to) => {
      Reflect.set(globalThis, "nas address", to);
    }, address);
  }

  public takeLookupsAsync(): Promise<number> {
    return this.mainProcess.application.evaluate(() => {
      const count = Number(Reflect.get(globalThis, "nas lookups") ?? 0);
      Reflect.set(globalThis, "nas lookups", 0);
      return count;
    });
  }

  public async openForPersonAsync(url: string): Promise<unknown> {
    const view = await this.view.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, address]) => bridge.navigateWebView("pages", id, address, false, true, false, true), [String(view), url] as const);
  }

  public async actForPersonAsync(action: "Back" | "Reload"): Promise<unknown> {
    const view = await this.view.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, name]) => bridge.actOnWebView("pages", id, name), [String(view), action] as const);
  }

  public readAddressAsync(): Promise<string | null> {
    return this.mainProcess.application.evaluate(({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined || first.isLoading() ? null : first.getURL();
    });
  }

  public runAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(({ webContents }, code) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? null : first.executeJavaScript(code);
    }, script);
  }

  public readHistoryAsync(): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? [] : first.navigationHistory.getAllEntries().map(t => t.url);
    });
  }

  private static answerNamesAsync(this: void, application: ElectronApplication): Promise<void> {
    return application.evaluate(({ session }, first) => {
      const openSession = session.fromPartition.bind(session);
      const known = new WeakSet<object>();
      const read = (): string => String(Reflect.get(globalThis, "nas address") ?? first);
      session.fromPartition = (partition, options) => {
        const profile = openSession(partition, options);
        if (known.has(profile))
          return profile;
        known.add(profile);
        const lookUpAsync = profile.resolveHost.bind(profile);
        profile.resolveHost = async (host, how) => {
          if (host !== "nas")
            return lookUpAsync(host, how);
          Reflect.set(globalThis, "nas lookups", Number(Reflect.get(globalThis, "nas lookups") ?? 0) + 1);
          return { endpoints: [{ address: read(), family: "ipv4" }] };
        };
        const requests = profile.webRequest;
        const onHeaders = requests.onHeadersReceived.bind(requests);
        Reflect.set(requests, "onHeadersReceived", (listener: (details: OnHeadersReceivedListenerDetails, callback: (response: HeadersReceivedResponse) => void) => void) =>
          onHeaders((details, callback) => {
            if (Reflect.has(details, "ip") && new URL(details.url).hostname === "nas")
              Reflect.set(details, "ip", read());
            listener(details, callback);
          }));
        return profile;
      };
    }, WebViewLocalFixture.NAS);
  }

  private serveRouter(request: IncomingMessage, response: ServerResponse): void {
    const path = request.url ?? String.empty;
    this.asked.push(path);
    if (path === "/") {
      response.writeHead(302, { Location: "/home" }).end();
      return;
    }
    const type = WebViewLocalFixture.TYPES.get(path.split(".").at(-1) ?? String.empty) ?? "text/html";
    response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }).end(this.formatRouter(path, String(request.headers.host)));
  }

  private formatRouter(path: string, host: string): string {
    switch (path) {
      case "/home":
        return "<!doctype html><title>Router</title><link rel=\"icon\" href=\"/icon.svg\"><link rel=\"stylesheet\" href=\"/style.css\"><script src=\"/script.js\"></script>"
          + "<body><iframe src=\"/frame\"></iframe><img src=\"/picture.svg\"><script>"
          + `void fetch("/data.txt"); new WebSocket("ws://${host}/socket"); new Worker("/worker.js");</script></body>`;
      case "/worker.js":
        return "void fetch(\"/from-worker.txt\").catch(() => undefined);";
      case "/icon.svg":
      case "/picture.svg":
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\"><rect width=\"16\" height=\"16\" fill=\"red\"/></svg>";
      case "/next":
        return "<!doctype html><title>Next</title>";
      default:
        return String.empty;
    }
  }

  private serveSite(request: IncomingMessage, response: ServerResponse): void {
    const path = request.url ?? String.empty;
    if (path === "/to-router") {
      this.redirected += 1;
      response.writeHead(302, { Location: `${this.routerOrigin}/from-redirect` }).end();
    }
    else
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Site</title><body>Site${path.startsWith("/leave") ? this.formatLeaving(path) : String.empty}</body>`);
  }

  private formatLeaving(path: string): string {
    const send = `const ways = [
      url => navigator.sendBeacon(url, "x"),
      url => fetch(url, { method: "POST", mode: "no-cors", keepalive: true, referrerPolicy: "no-referrer" }).catch(() => undefined),
      url => new Image().src = url
    ];
    const address = "${this.routerOrigin}${path}-";
    const send = kind => ways.forEach(t => t(address + kind));
    let turn = 0;`;
    return `<script>${send} for (const kind of ["beforeunload", "pagehide", "visibilitychange", "unload"]) addEventListener(kind, () => send(kind), true);
      setInterval(() => ways[turn++ % ways.length](address + "loop"), 5);</script>${path === "/leave" ? "<iframe src=\"/leave-frame\"></iframe>" : String.empty}`;
  }

  private static originOf(server: Server, host: string): string {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return `http://${host}:${address.port}`;
  }
}
