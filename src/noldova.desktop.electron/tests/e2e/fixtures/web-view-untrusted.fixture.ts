/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createSecureServer, type Server as SecureServer } from "node:https";

import "@noldova/context.core";
import type { JSHandle, Page } from "@playwright/test";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { UntrustedCertificateFixture } from "./untrusted-certificate.fixture.ts";

export class WebViewUntrustedFixture implements AsyncDisposable {
  public static readonly PRINTER: string = "printer.example";
  public static readonly ROUTER: string = "router.example";
  public static readonly STRICT: string = "router.dev";

  private static readonly KEPT_MILLISECONDS: number = 300_000;

  private readonly secure: SecureServer;
  private readonly plain: Server;
  private readonly asked: string[] = [];
  private plainConnections: number = 0;
  private events: JSHandle<unknown[]> | null = null;

  private constructor(certificate: UntrustedCertificateFixture) {
    this.secure = createSecureServer({ key: certificate.key, cert: certificate.certificate }, (request, response) => this.serve(request, response));
    this.secure.keepAliveTimeout = WebViewUntrustedFixture.KEPT_MILLISECONDS;
    this.secure.on("upgrade", (_request, socket) => socket.destroy());
    this.plain = createServer((_request, response) => response.end());
    this.plain.on("connection", () => this.plainConnections += 1);
  }

  public static async openAsync(): Promise<WebViewUntrustedFixture> {
    const untrusted = new WebViewUntrustedFixture(await UntrustedCertificateFixture.createAsync());
    for (const server of [untrusted.secure, untrusted.plain]) {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
    }
    return untrusted;
  }

  public get arguments(): readonly string[] {
    const names = [WebViewUntrustedFixture.PRINTER, WebViewUntrustedFixture.ROUTER, WebViewUntrustedFixture.STRICT];
    const plain = names.map(t => `MAP ${t}:80 127.0.0.1:${WebViewUntrustedFixture.portOf(this.plain)}`);
    return [`--host-resolver-rules=${[...plain, ...names.map(t => `MAP ${t} 127.0.0.1`)].join(", ")}`];
  }

  public get plainConnectionCount(): number {
    return this.plainConnections;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const server of [this.secure, this.plain]) {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  }

  public addressOf(host: string, path: string): string {
    return `https://${host}:${WebViewUntrustedFixture.portOf(this.secure)}${path}`;
  }

  public takeAsked(): readonly string[] {
    return this.asked.splice(0).filter(t => !t.endsWith("/favicon.ico"));
  }

  public async listenAsync(window: Page): Promise<void> {
    this.events = await window.evaluateHandle(() => {
      const events: unknown[] = [];
      globalThis.desktop?.onWebViewEvent(t => {
        events.push(t);
      });
      return events;
    });
  }

  public async readLastAsync(kind: "LoadFailed" | "State", view: string): Promise<JsonObject | null> {
    const events = (await this.events?.jsonValue() ?? []).map(t => JsonReader.fromValue(t));
    return events.findLast(t => t.readString("kind") === kind && t.readString("view") === view)?.readObject("details").toJson() ?? null;
  }

  public async countEventsAsync(): Promise<number> {
    return (await this.events?.jsonValue() ?? []).length;
  }

  public async readLoadAsync(view: string, since: number): Promise<JsonObject | null> {
    const states = (await this.events?.jsonValue() ?? []).slice(since).map(t => JsonReader.fromValue(t))
      .filter(t => t.readString("kind") === "State" && t.readString("view") === view).map(t => t.readObject("details"));
    const start = states.findIndex(t => t.readBoolean("isLoading"));
    return start < 0 ? null : states.slice(start).find(t => !t.readBoolean("isLoading"))?.toJson() ?? null;
  }

  public async countConnectionsAsync(): Promise<number> {
    const count = Promise.withResolvers<number>();
    this.secure.getConnections((error, open) => {
      if (Object.isNull(error))
        count.resolve(open);
      else
        count.reject(error);
    });
    return count.promise;
  }

  public forgetAsync(mainProcess: MainProcessFixture, origin: string | null): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, site) => bridge.clearWebViewPermissions("pages", "main", site), origin);
  }

  public async watchNewPagesAsync(mainProcess: MainProcessFixture): Promise<void> {
    await mainProcess.application.evaluate(({ app }) => {
      const failed: string[] = [];
      Reflect.set(globalThis, "failed pages", failed);
      app.on("web-contents-created", (_event, contents) => {
        contents.on("did-fail-load", (_failure, _code, description, address) => {
          failed.push(`${address} ${description}`);
        });
      });
    });
  }

  public async addFrameAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
    await mainProcess.application.evaluate(async ({ webContents }, url) => {
      const [view] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (view === undefined)
        throw new Error("No page is open.");
      const stopped = new Promise<void>(resolve => view.once("did-stop-loading", () => resolve()));
      await view.executeJavaScript(`void document.body.append(Object.assign(document.createElement("iframe"), { src: ${JSON.stringify(url)} }))`);
      await stopped;
    }, address);
  }

  public readFailedPagesAsync(mainProcess: MainProcessFixture): Promise<string> {
    return mainProcess.application.evaluate(() => String(Reflect.get(globalThis, "failed pages")));
  }

  public async countFailuresAsync(): Promise<number> {
    return (await this.events?.jsonValue() ?? []).filter(t => JsonReader.fromValue(t).readString("kind") === "LoadFailed").length;
  }

  public openAnywayAsync(mainProcess: MainProcessFixture, view: string, question: string): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, [id, asked]) => bridge.openUntrustedWebView("pages", id, asked), [view, question] as const);
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const [host] = (request.headers.host ?? String.empty).split(":");
    this.asked.push(`${host}${request.url}`);
    if (request.url?.endsWith(".svg") === true)
      response.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" }).end("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\"></svg>");
    else
      response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end(`<!doctype html><title>${host}</title><body>Panel of ${host}</body>`);
  }

  private static portOf(server: Server | SecureServer): number {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return address.port;
  }
}
