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

  private readonly secure: SecureServer;
  private readonly plain: Server;
  private readonly asked: string[] = [];
  private plainConnections: number = 0;
  private events: JSHandle<unknown[]> | null = null;

  private constructor(certificate: UntrustedCertificateFixture) {
    this.secure = createSecureServer({ key: certificate.key, cert: certificate.certificate }, (request, response) => this.serve(request, response));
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
