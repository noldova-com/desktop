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

export class WebViewLoginsFixture implements AsyncDisposable {
  public static readonly NAME: string = "garden-person";
  public static readonly PASSWORD: string = "garden-secret";
  private static readonly HOST: string = "device.example";
  private static readonly LOGIN: string = `Basic ${Buffer.from(`${WebViewLoginsFixture.NAME}:${WebViewLoginsFixture.PASSWORD}`).toString("base64")}`;

  private readonly mainProcess: MainProcessFixture;
  private readonly server: Server;
  private readonly entered: string[] = [];

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.server = createServer((request, response) => {
      const path = request.url ?? String.empty;
      if (path === "/broken") {
        request.destroy();
        return;
      }
      if (request.headers.authorization !== WebViewLoginsFixture.LOGIN) {
        response.writeHead(401, { "Content-Type": "text/html", "WWW-Authenticate": `Basic realm="${path}"`, "Cache-Control": "no-store" }).end("<!doctype html><title>Locked</title><body>Locked</body>");
        return;
      }
      this.entered.push(path);
      if (path.endsWith(".svg"))
        response.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" }).end("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\"></svg>");
      else if (path === "/file")
        response.writeHead(200, { "Content-Type": "text/plain", "Content-Disposition": "attachment; filename=sample.txt" }).end("Sample");
      else
        response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end("<!doctype html><body>Signed in</body>");
    });
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewLoginsFixture> {
    const logins = new WebViewLoginsFixture(mainProcess);
    logins.server.listen(0, "127.0.0.1");
    await once(logins.server, "listening");
    await PageBridgeFixture.evaluateAsync(mainProcess.window, bridge => {
      const events: string[] = [];
      Reflect.set(globalThis, "told events", events);
      bridge.onWebViewEvent(t => events.push(JSON.stringify(t)));
    }, null);
    return logins;
  }

  public shown(path: string): string {
    return `http://${WebViewLoginsFixture.HOST}:${this.port}${path}`;
  }

  public whole(path: string, password: string = WebViewLoginsFixture.PASSWORD): string {
    return this.shown(path).replace("//", `//${WebViewLoginsFixture.NAME}:${password}@`);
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

  public readToldAsync(): Promise<readonly string[]> {
    return this.mainProcess.window.evaluate(() => {
      const events: unknown = Reflect.get(globalThis, "told events");
      return Array.isArray(events) ? events.map(String) : [];
    });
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
