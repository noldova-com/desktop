/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { join } from "node:path";

import "@noldova/context.core";
import { DataDirectory } from "@noldova/desktop.runtime";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import type { WebViewSessionsFixture } from "./web-view-sessions.fixture.ts";

interface IPageEntry {
  readonly url: string;
  readonly title: string;
  readonly pageState?: string;
}

export class WebViewLoginsFixture implements AsyncDisposable {
  public static readonly NAME: string = "garden-person";
  public static readonly PASSWORD: string = "garden-secret";
  public static readonly OTHER_NAME: string = "meadow-person";
  public static readonly OTHER_PASSWORD: string = "meadow-secret";
  private static readonly HOST: string = "device.example";
  private static readonly OTHER_HOST: string = "nas";
  private static readonly LOGINS: ReadonlyMap<string, string> = new Map([
    [WebViewLoginsFixture.NAME, WebViewLoginsFixture.PASSWORD], [WebViewLoginsFixture.OTHER_NAME, WebViewLoginsFixture.OTHER_PASSWORD]
  ].map(([name, password]) => [`Basic ${Buffer.from(`${name}:${password}`).toString("base64")}`, String(name)]));

  private readonly mainProcess: MainProcessFixture;
  private readonly server: Server;
  private readonly entered: string[] = [];
  private readonly icons: string[] = [];
  private readonly held: (() => void)[] = [];

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.server = createServer((request, response) => {
      const path = request.url ?? String.empty;
      if (path === "/broken") {
        request.destroy();
        return;
      }
      if (path.startsWith("/icon-")) {
        this.icons.push(`${path} ${request.headers.authorization ?? "without a sign-in"}`);
        response.writeHead(404).end();
        return;
      }
      if (path === "/open") {
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end("<!doctype html><title>Open</title><body>Open</body>");
        return;
      }
      if (path === "/moved") {
        response.writeHead(302, { Location: this.onOtherHost("/panel"), "Cache-Control": "no-store" }).end();
        return;
      }
      const name = WebViewLoginsFixture.LOGINS.get(request.headers.authorization ?? String.empty);
      if (Object.isUndefined(name)) {
        const refuse = (): void =>
          void response.writeHead(401, { "Content-Type": "text/html", "WWW-Authenticate": `Basic realm="${path}"`, "Cache-Control": "no-store" }).end("<!doctype html><title>Locked</title><body>Locked</body>");
        if (path === "/held")
          this.held.push(refuse);
        else
          refuse();
        return;
      }
      this.entered.push(path);
      if (path.endsWith(".svg"))
        response.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" }).end("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\"></svg>");
      else if (path === "/file")
        response.writeHead(200, { "Content-Type": "text/plain", "Content-Disposition": "attachment; filename=sample.txt" }).end("Sample");
      else if (path === "/iconed")
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" })
          .end(`<!doctype html><title>Icons</title>${[this.whole("/icon-own.png"), this.whole("/icon-other.png").replace(WebViewLoginsFixture.HOST, "127.0.0.1")].map(t => `<link rel="icon" href="${t}">`).join("")}<body>Signed in</body>`);
      else if (path.startsWith("/account"))
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end(`<!doctype html><title>Account</title><body>${name}</body>`);
      else if (path.startsWith("/noted"))
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" })
          .end(`<!doctype html><title>Panel at ${this.whole(path)} today</title><script>history.replaceState({ at: "${this.whole(path)}" }, "")</script><body>Signed in</body>`);
      else
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end("<!doctype html><body>Signed in</body>");
    });
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewLoginsFixture> {
    const logins = new WebViewLoginsFixture(mainProcess);
    logins.server.listen(0, "127.0.0.1");
    await once(logins.server, "listening");
    await logins.listenAsync();
    return logins;
  }

  public async listenAsync(): Promise<void> {
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, bridge => {
      const events: string[] = [];
      Reflect.set(globalThis, "told events", events);
      bridge.onWebViewEvent(t => events.push(JSON.stringify(t)));
    }, null);
  }

  public static findHeld(text: string): readonly string[] {
    return [WebViewLoginsFixture.NAME, WebViewLoginsFixture.PASSWORD, ...[...WebViewLoginsFixture.LOGINS.keys()].map(t => t.replace("Basic ", String.empty))].filter(t => text.includes(t));
  }

  public async allowAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.allow", { publicOrigins: [new URL(this.shown("/")).origin] });
  }

  public readEngineHistoryAsync(place: number): Promise<readonly IPageEntry[]> {
    return this.mainProcess.application.evaluate(({ webContents }, index) => {
      const view = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index];
      return view?.navigationHistory.getAllEntries().map(({ url, title, pageState }) => ({ url, title, ...pageState === undefined ? {} : { pageState } })) ?? [];
    }, place);
  }

  public async readKeptAsync(sessions: WebViewSessionsFixture): Promise<string> {
    const texts = await this.mainProcess.application.evaluate(async ({ app, safeStorage }, names) => {
      const { readFileSync } = process.getBuiltinModule("node:fs");
      const { join } = process.getBuiltinModule("node:path");
      return await Promise.all(names.map(async t => (await safeStorage.decryptStringAsync(readFileSync(join(app.getPath("sessionData"), "Partitions", t)))).result));
    }, await sessions.listAsync()).catch(() => []);
    return texts.map(t => WebViewLoginsFixture.decode(t)).join("\n");
  }

  public static decode(kept: string): string {
    return kept.replaceAll(/"pageState":"([^"]*)"/g, (_field, state: string) =>
      `"pageState":"${Buffer.from(state, "base64").toString("latin1").replaceAll("\0", String.empty)}"`);
  }

  public shown(path: string): string {
    return `http://${WebViewLoginsFixture.HOST}:${this.port}${path}`;
  }

  public onOtherHost(path: string): string {
    return this.shown(path).replace(WebViewLoginsFixture.HOST, WebViewLoginsFixture.OTHER_HOST);
  }

  public countHeld(): number {
    return this.held.length;
  }

  public refuseFirstHeld(): void {
    this.held.shift()?.();
  }

  public whole(path: string, password: string = WebViewLoginsFixture.PASSWORD, name: string = WebViewLoginsFixture.NAME): string {
    return this.shown(path).replace("//", `//${name}:${password}@`);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  public takeEntered(): readonly string[] {
    return this.entered.splice(0).filter(t => t !== "/favicon.ico").sort();
  }

  public readEntered(): readonly string[] {
    return [...this.entered];
  }

  public readIcons(): readonly string[] {
    return [...new Set(this.icons)].sort();
  }

  public async watchRequestsAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.watchRequests", 0);
  }

  public async readProtocolAsync(): Promise<readonly string[]> {
    const [reports, history] = [await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.reports", null), await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.history", 0)];
    return [...Array.isArray(reports) ? reports.map(String) : [], `history ${String(history)}`];
  }

  public readToldAsync(): Promise<readonly string[]> {
    return this.mainProcess.window.evaluate(() => {
      const events: unknown = Reflect.get(globalThis, "told events");
      return Array.isArray(events) ? events.map(String) : [];
    });
  }

  public async readStoredAsync(): Promise<string> {
    const files = await readdir(this.mainProcess.dataDirectory);
    return (await Promise.all(files.filter(t => t.startsWith("desktop.sqlite") && !t.endsWith("-shm")).map(t => readFile(join(this.mainProcess.dataDirectory, t), "latin1")))).join("\n");
  }

  public async readLogsAsync(): Promise<string> {
    const folder = new DataDirectory(this.mainProcess.dataDirectory).logsFolder;
    return (await Promise.all((await readdir(folder)).map(t => readFile(join(folder, t), "utf8")))).join("\n");
  }

  private get port(): number {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return address.port;
  }
}
