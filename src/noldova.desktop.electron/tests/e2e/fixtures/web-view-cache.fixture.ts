/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";

import "@noldova/context.core";
import { type ElectronApplication, expect, type Locator } from "@playwright/test";
import type { OnBeforeRedirectListenerDetails, OnHeadersReceivedListenerDetails, OnResponseStartedListenerDetails, HeadersReceivedResponse } from "electron";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class WebViewCacheFixture implements AsyncDisposable {
  public static readonly ARGUMENTS: readonly string[] = ["--host-resolver-rules=MAP *.test 127.0.0.1"];
  public static readonly SITE: string = "one.test";
  public static readonly OTHER_SITE: string = "two.test";
  public static readonly LOCAL_SITE: string = "127.0.0.1";
  private static readonly PUBLIC_ADDRESS: string = "203.0.113.7";
  private static readonly HOST: string = "127.0.0.1";
  private static readonly COMPILED: string = "Code Cache";
  private static readonly PART: string = "x".repeat(100_000);

  private readonly mainProcess: MainProcessFixture;
  private readonly server: Server;
  private readonly asked: string[] = [];
  private readonly held: (() => void)[] = [];
  private port: number = 0;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.server = createServer((request, response) => this.serve(request, response));
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewCacheFixture> {
    const cache = new WebViewCacheFixture(mainProcess);
    cache.server.listen(0, WebViewCacheFixture.HOST);
    await once(cache.server, "listening");
    cache.port = cache.readPort();
    await mainProcess.prepareStartsAsync(WebViewCacheFixture.countAsPublicAsync);
    await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await cache.openPageAsync("Open the page");
    return cache;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  public get heldCount(): number {
    return this.held.length;
  }

  public takeAsked(): readonly string[] {
    return this.asked.splice(0);
  }

  public release(count: number = this.held.length): void {
    for (const answer of this.held.splice(0, count))
      answer();
  }

  public async stopAsync(): Promise<() => Promise<void>> {
    await this[Symbol.asyncDispose]();
    return async () => {
      this.server.listen(this.port, WebViewCacheFixture.HOST);
      await once(this.server, "listening");
    };
  }

  public async restartAsUnfinishedAsync(): Promise<void> {
    const partitions = path.join(await this.mainProcess.application.evaluate(({ app }) => app.getPath("sessionData")), "Partitions");
    await this.mainProcess.restartAsync(async () => {
      const files = (await readdir(partitions, { recursive: true })).filter(t => path.basename(t) === "noldova-web-view-cache.txt");
      expect(files.length).toBeGreaterThan(0);
      await Promise.all(files.map(t => writeFile(path.join(partitions, t), "In use")));
    });
  }

  public async showAsync(site: string): Promise<void> {
    const window = this.mainProcess.window;
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [WebViewCacheFixture.SITE, WebViewCacheFixture.OTHER_SITE, WebViewCacheFixture.LOCAL_SITE].map(t => this.originOf(t)));
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${this.originOf(site)}/page` });
    await expect(this.view).toHaveText(site);
  }

  public async goAsync(site: string, file: string): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.navigate", { view: 0, url: `${this.originOf(site)}${file}` });
  }

  public async typeOverRefusedPagesAsync(site: string, file: string): Promise<void> {
    const window = this.mainProcess.window;
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [this.originOf(site)]);
    const view = await this.view.getAttribute("data-view") ?? String.empty;
    await PageBridgeFixture.evaluateAsync(window, (t, [id, url]) => t.navigateWebView("pages", id, url, true), [view, `${this.originOf(WebViewCacheFixture.OTHER_SITE)}/page`] as const);
    await PageBridgeFixture.evaluateAsync(window, (t, [id, url]) => t.navigateWebView("pages", id, url, false, true), [view, `${this.originOf(site)}${file}`] as const);
  }

  public async expectTitleAsync(title: string): Promise<void> {
    await expect(this.view).toHaveText(title);
  }

  public readStoredAsync(file: string): Promise<string> {
    return this.runAsync(`fetch(${JSON.stringify(file)}, { cache: "only-if-cached", mode: "same-origin" }).then(t => t.text()).catch(() => "failed")`);
  }

  public async openPageAsync(command: string): Promise<void> {
    const window = this.mainProcess.window;
    await CommandSearchFixture.searchAsync(window, command);
    await window.keyboard.press("Enter");
    await this.showAsync(WebViewCacheFixture.SITE);
  }

  public async closePageAsync(title: string): Promise<void> {
    await this.mainProcess.window.getByRole("tab", { name: title, exact: true }).click({ button: "middle" });
    await expect(this.view).toHaveCount(0);
  }

  public async clearProfileAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.clear", "main");
  }

  public async clearFilesAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.clearFiles", "main");
  }

  public async clearSiteAsync(site: string): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.clearSite", this.originOf(site));
  }

  public async saveCookieAsync(): Promise<void> {
    await this.runAsync("document.cookie = \"saved=yes; max-age=86400\"");
  }

  public readCookieAsync(): Promise<string> {
    return this.runAsync("document.cookie");
  }

  public readSizeAsync(): Promise<number> {
    return this.mainProcess.application.evaluate(async ({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview");
      return first === undefined ? -1 : first.session.getCacheSize();
    });
  }

  public locateDataAsync(): Promise<string> {
    return this.mainProcess.application.evaluate(({ app }) => app.getPath("sessionData"));
  }

  public async moveAsync(site: string, isLocal: boolean): Promise<void> {
    await this.mainProcess.application.evaluate((_electron, [name, isMoved]) => {
      Reflect.set(globalThis, `moved ${name}`, isMoved);
    }, [site, isLocal] as const);
  }

  public fetchAsync(file: string, options: Readonly<Record<string, unknown>> = {}, site: string = WebViewCacheFixture.SITE): Promise<string> {
    return this.runAsync(`fetch(${JSON.stringify(`${this.originOf(site)}${file}`)}, ${JSON.stringify(options)}).then(async t => t.status + " " + (await t.text()).length).catch(() => "failed")`);
  }

  public async runScriptAsync(file: string): Promise<void> {
    for (let run = 0; run < 3; run++)
      expect(await this.runAsync(`new Promise(t => { const script = document.createElement("script"); script.src = ${JSON.stringify(file)}; script.onload = () => t("ran"); script.onerror = () => t("failed"); document.head.append(script); })`)).toBe("ran");
  }

  public async cutOffAsync(file: string): Promise<void> {
    await this.runAsync(`(async () => { globalThis.cut = new AbortController(); const answer = await fetch(${JSON.stringify(`${this.originOf(WebViewCacheFixture.SITE)}${file}`)}, { signal: cut.signal }); await answer.body.getReader().read(); return "begun"; })()`);
    await this.runAsync("cut.abort(), \"cut\"");
  }

  public async giveUpAsync(file: string): Promise<void> {
    await this.runAsync(`globalThis.cut = new AbortController(); void fetch(${JSON.stringify(file)}, { signal: cut.signal }).catch(() => null); "begun"`);
    await expect.poll(() => this.heldCount).toBe(1);
    await this.runAsync("cut.abort(), \"cut\"");
  }

  public async downloadAsync(file: string): Promise<void> {
    await this.runAsync(`{ const link = document.createElement("a"); link.href = ${JSON.stringify(file)}; link.download = "file"; document.body.append(link); link.click(); } "begun"`);
    await expect.poll(() => this.asked).toContain(`GET ${file}`);
  }

  public static findCompiledAsync(folder: string, script: string): Promise<readonly string[]> {
    return WebViewCacheFixture.findNamingAsync(folder, script, WebViewCacheFixture.COMPILED);
  }

  public static async findNamingAsync(folder: string, text: string, part: string = String.empty): Promise<readonly string[]> {
    const found: string[] = [];
    for (const entry of await readdir(folder, { recursive: true, withFileTypes: true }))
      if (entry.isFile() && entry.parentPath.includes(part) && (await readFile(path.join(entry.parentPath, entry.name))).includes(text))
        found.push(entry.name);
    return found;
  }

  public static countAsPublicAsync(this: void, application: ElectronApplication): Promise<void> {
    return WebViewCacheFixture.countAtAsync(application, WebViewCacheFixture.PUBLIC_ADDRESS);
  }

  public static countAtAsync(application: ElectronApplication, ip: string): Promise<void> {
    return application.evaluate(({ session }, address) => {
      const openSession = session.fromPartition.bind(session);
      const known = new WeakSet<object>();
      const isPublic = (name: string): boolean => name.endsWith(".test") && Reflect.get(globalThis, `moved ${name}`) !== true;
      const report = <TDetails extends { readonly url: string }>(details: TDetails, isStored: boolean): TDetails => {
        if (Reflect.has(details, "ip") && (isStored || isPublic(new URL(details.url).hostname)))
          Reflect.set(details, "ip", address);
        return details;
      };
      session.fromPartition = (partition, options) => {
        const profile = openSession(partition, options);
        if (known.has(profile))
          return profile;
        known.add(profile);
        const lookUpAsync = profile.resolveHost.bind(profile);
        profile.resolveHost = async (host, how) => host.endsWith(".test") ? { endpoints: [{ address, family: "ipv4" }] } : lookUpAsync(host, how);
        const requests = profile.webRequest;
        const onHeaders = requests.onHeadersReceived.bind(requests);
        const onStarted = requests.onResponseStarted.bind(requests);
        const onRedirect = requests.onBeforeRedirect.bind(requests);
        Reflect.set(requests, "onHeadersReceived", (listener: (details: OnHeadersReceivedListenerDetails, callback: (response: HeadersReceivedResponse) => void) => void) =>
          onHeaders((details, callback) => listener(report(details, false), callback)));
        Reflect.set(requests, "onResponseStarted", (listener: (details: OnResponseStartedListenerDetails) => void) =>
          onStarted(details => listener(report(details, details.fromCache))));
        Reflect.set(requests, "onBeforeRedirect", (listener: (details: OnBeforeRedirectListenerDetails) => void) =>
          onRedirect(details => listener(report(details, details.fromCache))));
        return profile;
      };
    }, ip);
  }

  private get view(): Locator {
    return this.mainProcess.window.locator("[data-fixture-content=pages-view-0]");
  }

  private originOf(site: string): string {
    return `http://${site}:${this.port}`;
  }

  private readPort(): number {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return address.port;
  }

  private runAsync(script: string): Promise<string> {
    return this.mainProcess.application.evaluate(({ webContents }, code) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? "no web view" : first.executeJavaScript(code).then(String);
    }, script);
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const file = request.url ?? String.empty;
    if (file === "/page") {
      const name = new URL(`http://${request.headers.host ?? String.empty}`).hostname;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(`<!doctype html><title>${name}</title><link rel="icon" href="data:,">`);
      return;
    }
    const { range, "if-none-match": tag } = request.headers;
    this.asked.push([request.method, file, ...Object.isUndefined(range) ? [] : [range], ...Object.isUndefined(tag) ? [] : [tag]].join(" "));
    const time = this.asked.filter(t => t === `GET ${file}`).length;
    const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": file.startsWith("/check") ? "max-age=0" : "max-age=3600", "ETag": "\"one\"", "Accept-Ranges": "bytes" };
    const large = { ...headers, "Content-Length": 2 * WebViewCacheFixture.PART.length };
    if (file.startsWith("/script"))
      response.writeHead(200, { ...headers, "Content-Type": "text/javascript" }).end(`globalThis.kept = () => "${WebViewCacheFixture.PART}"; globalThis.kept();`);
    else if (file === "/edition")
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "max-age=0" })
        .end(`<!doctype html><title>Edition ${time}</title><link rel="icon" href="data:,"><script src="/edition-part"></script>`);
    else if (file === "/edition-part")
      response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "max-age=0" }).end(`document.title += " with part ${time}";`);
    else if (file.startsWith("/large"))
      response.writeHead(200, headers).end(WebViewCacheFixture.PART.repeat(20));
    else if (file === "/moved")
      response.writeHead(301, { ...headers, Location: "/file" }).end();
    else if (file.startsWith("/varied"))
      response.writeHead(200, { ...headers, "No-Vary-Search": "params" }).end("varied");
    else if (file.startsWith("/late") && time <= 2)
      this.held.push(() => response.writeHead(200, headers).end("kept"));
    else if (file.startsWith("/check") && !Object.isUndefined(tag)) {
      const answer = (): void => void response.writeHead(304, headers).end();
      if (file === "/check-late" && this.asked.filter(t => t === `GET ${file} ${tag}`).length === 1)
        this.held.push(answer);
      else
        answer();
    }
    else if (file.startsWith("/broken") && time === 1)
      response.writeHead(200, large).write(WebViewCacheFixture.PART, () => request.socket.destroy());
    else if (file.startsWith("/held") && request.method === "GET" && Object.isUndefined(tag) && time <= (file === "/held-twice" ? 2 : 1)) {
      response.writeHead(200, large).write(WebViewCacheFixture.PART);
      this.held.push(() => response.end(WebViewCacheFixture.PART));
    }
    else if (file.startsWith("/held") || file.startsWith("/broken"))
      response.writeHead(200, large).end(WebViewCacheFixture.PART.repeat(2));
    else
      response.writeHead(200, headers).end("kept");
  }
}
