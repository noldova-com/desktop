/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createServer as createSecureServer } from "node:https";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { type JSHandle, type Page, expect } from "@playwright/test";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { UntrustedCertificateFixture } from "./untrusted-certificate.fixture.ts";
import { ViewPressFixture } from "./view-press.fixture.ts";

export class WebViewCertificatesFixture implements AsyncDisposable {
  private static readonly HOST: string = "127.0.0.1";

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: Server;
  private readonly untrusted: Server;
  private readonly events: JSHandle<unknown[]>;
  private connections: number = 0;
  private requests: number = 0;

  private constructor(mainProcess: MainProcessFixture, certificate: UntrustedCertificateFixture, events: JSHandle<unknown[]>) {
    this.mainProcess = mainProcess;
    this.events = events;
    this.pages = createServer((_request, response) => response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(this.formatPage()));
    this.untrusted = createSecureServer({ key: certificate.key, cert: certificate.certificate }, (_request, response) => {
      this.requests += 1;
      response.end();
    });
    this.untrusted.on("connection", () => this.connections += 1);
    this.untrusted.on("upgrade", (_request, socket) => {
      this.requests += 1;
      socket.destroy();
    });
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewCertificatesFixture> {
    const certificates = new WebViewCertificatesFixture(mainProcess, await UntrustedCertificateFixture.createAsync(), await WebViewCertificatesFixture.listenAsync(mainProcess.window));
    for (const server of [certificates.pages, certificates.untrusted]) {
      server.listen(0, WebViewCertificatesFixture.HOST);
      await once(server, "listening");
    }
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    const origin = `http://${WebViewCertificatesFixture.HOST}:${WebViewCertificatesFixture.portOf(certificates.pages)}`;
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, certificates.untrustedOrigin]);
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/` });
    await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Certificates");
    return certificates;
  }

  public get connectionCount(): number {
    return this.connections;
  }

  public get requestCount(): number {
    return this.requests;
  }

  private get untrustedOrigin(): string {
    return `https://${WebViewCertificatesFixture.HOST}:${WebViewCertificatesFixture.portOf(this.untrusted)}`;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const server of [this.pages, this.untrusted]) {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  }

  public tryAsync(name: "openSocket" | "openFrame" | "sendRequest"): Promise<unknown> {
    return this.mainProcess.application.evaluate(({ webContents }, called) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first === undefined ? null : first.executeJavaScript(`${called}()`);
    }, name);
  }

  public async openPopUpAsync(): Promise<void> {
    expect(await new ViewPressFixture(this.mainProcess).pressAsync(null, 50, 20, "left")).toBe(true);
  }

  public async closePopUpAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(t => t.getParentWindow() !== null).forEach(t => t.close()));
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(t => t.getParentWindow() !== null).length)).toBe(0);
  }

  public async openPageAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.navigate", { view: 0, url: `${this.untrustedOrigin}/page` });
  }

  public async readEventsAsync(): Promise<string> {
    return JSON.stringify(await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.events", null));
  }

  public async readRefusedRequestsAsync(): Promise<readonly string[]> {
    const kept = (await this.events.jsonValue()).map(t => JsonReader.fromValue(t));
    return kept.filter(t => t.readString("kind") === "RequestRefused").map(t => t.readObject("details").readString("request"));
  }

  private formatPage(): string {
    const socket = this.untrustedOrigin.replace("https:", "wss:");
    return "<!doctype html><title>Certificates</title><body style=\"margin:0\"><div id=\"open\" style=\"width:200px;height:100px\">Open</div><script>"
      + `document.getElementById("open").addEventListener("mousedown", () => { window.open("${this.untrustedOrigin}/pop-up", "untrusted", "width=300,height=200"); });`
      + `globalThis.openSocket = () => new Promise(resolve => { new WebSocket("${socket}/socket").addEventListener("close", () => resolve("closed")); });`
      + "globalThis.openFrame = () => new Promise(resolve => { const frame = document.createElement(\"iframe\"); frame.addEventListener(\"load\", () => resolve(\"ended\"));"
      + ` frame.src = "${this.untrustedOrigin}/frame"; document.body.append(frame); });`
      + `globalThis.sendRequest = () => fetch("${this.untrustedOrigin}/request", { mode: "no-cors" }).then(() => "answered", () => "refused");</script></body>`;
  }

  private static listenAsync(window: Page): Promise<JSHandle<unknown[]>> {
    return window.evaluateHandle(() => {
      const events: unknown[] = [];
      globalThis.desktop?.onWebViewEvent(t => {
        events.push(t);
      });
      return events;
    });
  }

  private static portOf(server: Server): number {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return address.port;
  }
}
