/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server } from "node:http";

import "@noldova/context.core";
import type { Locator } from "@playwright/test";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { expect } from "./main-process-test.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { WebViewLoginsFixture } from "./web-view-logins.fixture.ts";

export class WebViewSignInsFixture implements AsyncDisposable {
  private static readonly LOGIN: string = `Basic ${Buffer.from(`${WebViewLoginsFixture.NAME}:${WebViewLoginsFixture.PASSWORD}`).toString("base64")}`;

  private readonly mainProcess: MainProcessFixture;
  private readonly proxy: Server;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.proxy = createServer((request, response) => {
      if (request.headers["proxy-authorization"] === WebViewSignInsFixture.LOGIN)
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end("<!doctype html><title>Through</title><body>Through the proxy</body>");
      else
        response.writeHead(407, { "Content-Type": "text/html", "Proxy-Authenticate": "Basic realm=\"Office\"" }).end("<!doctype html><title>Held</title><body>Held by the proxy</body>");
    });
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewSignInsFixture> {
    const signIns = new WebViewSignInsFixture(mainProcess);
    signIns.proxy.listen(0, "127.0.0.1");
    await once(signIns.proxy, "listening");
    return signIns;
  }

  public get questions(): Locator {
    return this.mainProcess.window.locator("[data-fixture-content=pages-sign-in]");
  }

  public get proxyHost(): string {
    const address = this.proxy.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return `127.0.0.1:${address.port}`;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.proxy.closeAllConnections();
    this.proxy.close();
    await once(this.proxy, "close");
  }

  public async expectAskedAsync(host: string, asked: string): Promise<void> {
    await expect(this.questions).toHaveAttribute("data-asked", asked);
    await expect(this.questions).toHaveAttribute("data-host", host);
  }

  public async signInAsync(password: string = WebViewLoginsFixture.PASSWORD): Promise<void> {
    await this.questions.getByLabel("Name").fill(WebViewLoginsFixture.NAME);
    await this.questions.getByLabel("Password").fill(password);
    await this.questions.getByRole("button", { name: "Sign in" }).click();
  }

  public async cancelAsync(): Promise<void> {
    await this.questions.getByRole("button", { name: "Cancel" }).click();
  }

  public useProxyAsync(): Promise<void> {
    return this.mainProcess.application.evaluate(async ({ webContents }, proxyRules) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (first === undefined)
        throw new Error("No page is open.");
      await first.session.setProxy({ proxyRules, proxyBypassRules: "<-loopback>" });
    }, this.proxyHost);
  }
}
