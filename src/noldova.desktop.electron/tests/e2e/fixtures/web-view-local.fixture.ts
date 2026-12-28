/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, rename, symlink, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { expect, type ElectronApplication, type Locator } from "@playwright/test";
import type { HeadersReceivedResponse, OnHeadersReceivedListenerDetails, WebContents } from "electron";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { ViewPressFixture } from "./view-press.fixture.ts";

export class WebViewLocalFixture implements AsyncDisposable {
  public static readonly NAMED_ARGUMENTS: readonly string[] = ["--host-resolver-rules=MAP nas 127.0.0.1, MAP site.example localhost"];
  public static readonly NAS: string = "192.168.1.20";
  private static readonly NAME: string = "nas";
  private static readonly ROUTER: string = "127.0.0.1";
  private static readonly SITE: string = "localhost";
  private static readonly PUBLIC_SITE: string = "site.example";
  private static readonly TYPES: ReadonlyMap<string, string> = new Map([["css", "text/css"], ["js", "text/javascript"], ["svg", "image/svg+xml"], ["txt", "text/plain"]]);

  private readonly mainProcess: MainProcessFixture;
  private readonly router: Server;
  private readonly site: Server;
  private readonly asked: string[] = [];
  private readonly senders: string[] = [];
  private hasTurned: boolean = false;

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

  public static async openAsync(mainProcess: MainProcessFixture, saved: string | false = false, restores: boolean = false): Promise<WebViewLocalFixture> {
    const local = new WebViewLocalFixture(mainProcess);
    local.router.listen(0, WebViewLocalFixture.ROUTER);
    local.site.listen(0, WebViewLocalFixture.SITE);
    await Promise.all([local.router, local.site].map(t => once(t, "listening")));
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    if (restores) {
      const file = join(mainProcess.dataDirectory, "Resume.html");
      await writeFile(file, "<title>Original</title>");
      await mainProcess.launchLinkAgainAsync(pathToFileURL(file).href);
      await expect(window.getByRole("tab", { name: "file:///Resume.html", exact: true })).toBeVisible();
    }
    else if (saved) {
      await mainProcess.launchLinkAgainAsync(await local.prepareSavedPageAsync(saved));
      await expect(window.getByRole("tab", { name: `file:///${encodeURIComponent(saved)}`, exact: true })).toBeVisible();
    }
    else {
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await window.keyboard.press("Enter");
    }
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", { publicOrigins: [local.siteOrigin] });
    return local;
  }

  public get routerOrigin(): string {
    return WebViewLocalFixture.originOf(this.router, WebViewLocalFixture.ROUTER);
  }

  public get localhostOrigin(): string {
    return WebViewLocalFixture.originOf(this.router, WebViewLocalFixture.SITE);
  }

  public get namedOrigin(): string {
    return WebViewLocalFixture.originOf(this.router, WebViewLocalFixture.NAME);
  }

  public get siteOrigin(): string {
    return WebViewLocalFixture.originOf(this.site, WebViewLocalFixture.SITE);
  }

  public get publicSiteOrigin(): string {
    return WebViewLocalFixture.originOf(this.site, WebViewLocalFixture.PUBLIC_SITE);
  }

  public get view(): Locator {
    return this.mainProcess.window.locator("[data-fixture-content^='pages-page-'] ~ [data-fixture-content=pages-view-0]");
  }

  public get newTab(): Locator {
    return this.mainProcess.window.locator("[data-fixture-content=pages-view-1]");
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const server of [this.router, this.site]) {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  }

  public takeSenders(): readonly string[] {
    return this.senders.splice(0);
  }

  public async askForNewTabAsync(script: string): Promise<void> {
    await this.runAsync(`void setTimeout(() => { ${script}; })`);
  }

  public async leadNewTabAsync(url: string): Promise<unknown> {
    const view = await this.newTab.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, address, origin]) => bridge.navigateWebView("pages", id, address, false, false, false, false, origin),
      [String(view), url, this.siteOrigin] as const);
  }

  public async refuseAsync(script: string): Promise<void> {
    await this.listenAsync("NavigationRefused");
    await this.runAsync(`void setTimeout(() => { ${script}; })`);
    await this.mainProcess.window.evaluate(() => Reflect.get(globalThis, "next event"));
  }

  public async actOnNewTabAsync(action: "Back" | "Reload"): Promise<unknown> {
    const view = await this.newTab.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, name]) => bridge.actOnWebView("pages", id, name), [String(view), action] as const);
  }

  public runInNewTabAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(({ webContents }, code) => {
      const newest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id).at(-1);
      return newest === undefined ? null : newest.executeJavaScript(code);
    }, script);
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

  public async prepareSavedPageAsync(name: string): Promise<string> {
    const path = join(this.mainProcess.dataDirectory, name);
    const folder = join(this.mainProcess.dataDirectory, "My page_files");
    const url = pathToFileURL(path).href;
    await mkdir(folder);
    await writeFile(join(folder, "style.css"), "body { color: rgb(10, 20, 30) }");
    await writeFile(join(folder, "picture.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="23" height="10"></svg>');
    await writeFile(join(folder, "script.js"), 'document.title = "Wrong"');
    await writeFile(path, '<title>Saved</title><script>document.title = "Inline script ran"</script><link rel="stylesheet" href="My page_files/style.css"><img src="My page_files/picture.svg"><script src="My page_files/script.js"></script>');
    return url;
  }

  public async prepareSpecialFilesAsync(): Promise<void> {
    if (process.platform === "win32")
      return;
    const folder = join(this.mainProcess.dataDirectory, "My page_files");
    execFileSync("mkfifo", [join(folder, "pipe.svg")]);
    await symlink(join(folder, "picture.svg"), join(folder, "link.svg"));
  }

  public async linkSavedFolderAsync(): Promise<void> {
    const folder = join(this.mainProcess.dataDirectory, "My page_files");
    const other = join(this.mainProcess.dataDirectory, "Other");
    await rename(folder, other);
    await symlink(other, folder, "junction");
  }

  public readPictureAsync(address: string): Promise<unknown> {
    return this.runAsync(`new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve("shown");
      image.onerror = () => resolve("blocked");
      image.src = ${JSON.stringify(address)};
    })`);
  }

  public async openFromLaunchAsync(url: string, opening: boolean = false): Promise<unknown> {
    const view = await this.view.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, address, initial]) =>
      bridge.navigateWebView("pages", id, address, initial, false, true, true), [String(view), url, opening] as const);
  }

  public async openForPersonAsync(url: string): Promise<unknown> {
    const view = await this.view.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, address]) => bridge.navigateWebView("pages", id, address, false, true, false, true), [String(view), url] as const);
  }

  public async actForPersonAsync(action: "Back" | "Forward" | "Reload"): Promise<unknown> {
    const view = await this.view.getAttribute("data-view");
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, name]) => bridge.actOnWebView("pages", id, name), [String(view), action] as const);
  }

  public async leaveThroughPopUpAsync(): Promise<void> {
    await expect.poll(() => this.runAsync("performance.getEntriesByName('first-contentful-paint').length")).toBe(1);
    const count = await this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await this.runAsync(`void addEventListener("click", () => window.open("${this.siteOrigin}/leave-opener", "leave", "popup,width=420,height=300"), { once: true })`);
    expect(await new ViewPressFixture(this.mainProcess).pressAsync(null, 20, 20, "left")).toBe(true);
    await expect.poll(() => this.readAddressAsync()).toBe("about:blank");
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(count);
  }

  public async leaveFromPageAsync(url: string | null): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, address) => {
      const [view] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (view === undefined)
        throw new Error("No page is open.");
      const stopped = new Promise<void>(resolve => view.once("did-stop-loading", () => resolve()));
      const code = address === null ? "location.reload()" : `void location.assign(${JSON.stringify(address)})`;
      await view.executeJavaScriptInIsolatedWorld(1635, [{ code }]);
      await stopped;
    }, url);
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
      if (first === undefined)
        return null;
      return first.getURL().startsWith("local-page://") ? first.executeJavaScriptInIsolatedWorld(1635, [{ code }]) : first.executeJavaScript(code);
    }, script);
  }

  public runWhileLoadingAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(({ webContents }, code) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? null : first.mainFrame.executeJavaScript(code);
    }, script);
  }

  public async openPopUpAsync(url: string): Promise<void> {
    await this.runAsync(`void document.addEventListener("mousedown", () => { globalThis.popUp = window.open(${JSON.stringify(url)}, "sign-in", "popup,width=480,height=400") ?? globalThis.popUp; })`);
    await expect(async () => {
      expect(await new ViewPressFixture(this.mainProcess).pressAsync(null, 30, 250, "left")).toBe(true);
      await expect.poll(() => this.readPopUpAsync(), { timeout: 2000 }).not.toBeNull();
    }).toPass({ timeout: 15_000 });
  }

  public readPopUpAsync(): Promise<string | null> {
    return this.mainProcess.application.evaluate(({ BrowserWindow }) => {
      const page: WebContents | null | undefined = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents;
      return page === null || page === undefined || page.isDestroyed() ? null : `${page.getURL()} ${page.getTitle()}`;
    });
  }

  public async closePopUpAsync(): Promise<void> {
    await this.runAsync("globalThis.popUp.close()");
    await expect.poll(() => this.readPopUpAsync()).toBeNull();
  }

  public readHistoryAsync(): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? [] : first.navigationHistory.getAllEntries().map(t => t.url);
    });
  }

  private listenAsync(kind: string): Promise<void> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, name) => {
      Reflect.set(globalThis, "next event", new Promise<unknown>(resolve => {
        const stop = bridge.onWebViewEvent(event => {
          if (typeof event !== "object" || event === null || Reflect.get(event, "kind") !== name)
            return;
          stop();
          resolve(Reflect.get(event, "details"));
        });
      }));
    }, kind);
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
          if (host === "site.example")
            return { endpoints: [{ address: "93.184.216.34", family: "ipv4" }] };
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
            if (Reflect.has(details, "ip") && new URL(details.url).hostname === "site.example")
              Reflect.set(details, "ip", "93.184.216.34");
            listener(details, callback);
          }));
        return profile;
      };
    }, WebViewLocalFixture.NAS);
  }

  private serveRouter(request: IncomingMessage, response: ServerResponse): void {
    const path = request.url ?? String.empty;
    this.asked.push(request.method === "POST" ? `${path} by POST` : path);
    if (path === "/hang")
      return;
    if (path === "/sign") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": ["own=1; SameSite=Strict", "linked=2; SameSite=Lax"] }).end("<!doctype html><title>Signed</title><body>Signed</body>");
      return;
    }
    if (path === "/told") {
      const body: string[] = [];
      request.setEncoding("utf8").on("data", (text: string) => body.push(text)).on("end", () => {
        this.senders.push([request.method, request.headers["sec-fetch-site"], request.headers.origin ?? [], request.headers.cookie ?? "no cookies", ...body].flat().join(" "));
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end("<!doctype html><title>Told</title><body>Told</body>");
      });
      return;
    }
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
        return path.includes(".") ? String.empty : "<!doctype html><title>Signed in</title><body>Signed in</body>";
    }
  }

  private serveSite(request: IncomingMessage, response: ServerResponse): void {
    const path = request.url ?? String.empty;
    if (path === "/unchanged" || path === "/attachment") {
      this.asked.push(path);
      if (path === "/unchanged")
        response.writeHead(204).end();
      else
        response.writeHead(200, { "Content-Disposition": "attachment; filename=sample.txt", "Content-Type": "text/plain" }).end("Sample");
      return;
    }
    if (path === "/leave-opener") {
      response.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><script>opener.location = "about:blank"; window.close()</script>');
      return;
    }
    if (path === "/saved-picture") {
      response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><title>Waiting</title><script>
        const image = new Image();
        image.onload = () => document.title = "Shown";
        image.onerror = () => document.title = "Blocked";
        image.src = decodeURIComponent(location.hash.slice(1));
      </script>`);
      return;
    }
    if (path === "/to-nas") {
      response.writeHead(302, { Location: `${this.namedOrigin}/from-redirect` }).end();
      return;
    }
    if (path === "/turn" && this.hasTurned) {
      response.writeHead(302, { Location: `${this.routerOrigin}/told`, "Cache-Control": "no-store" }).end();
      return;
    }
    if (path === "/turn" || path === "/turned") {
      this.hasTurned = path === "/turned";
      const script = path === "/turn" ? "location.href = \"/turned\"" : "history.back()";
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
        .end(`<!doctype html><title>Turn</title><body>Turn<script>addEventListener("load", () => setTimeout(() => { ${script}; }));</script></body>`);
      return;
    }
    if (path === "/to-router" || path === "/to-localhost" || path === "/to-told") {
      response.writeHead(302, { Location: path === "/to-told" ? `${this.routerOrigin}/told` : `${path === "/to-router" ? this.routerOrigin : this.localhostOrigin}/from-redirect` }).end();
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
