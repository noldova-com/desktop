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

export class CutServerFixture implements AsyncDisposable {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly ICON: string = "/favicon.ico";
  private static readonly PAGE: string = "<!doctype html><title>Cut</title><a id=\"link\" href=\"/cut?id=link&fbclid=2#part\">Link</a><form method=\"post\" action=\"/cut?id=form&fbclid=2\"><input name=\"field\" value=\"kept\"></form><iframe src=\"/cut-frame?f=1&fbclid=2\"></iframe>";
  private static readonly PLAIN_PAGE: string = "<!doctype html><title>Cut</title>";

  private readonly server: Server;
  private readonly requests: string[] = [];
  private seen: number = 0;
  private value: number = 1;

  private constructor() {
    this.server = createServer((request, response) => this.serve(request, response));
  }

  public static async startAsync(): Promise<CutServerFixture> {
    const fixture = new CutServerFixture();
    fixture.server.listen(0, CutServerFixture.HOST);
    await once(fixture.server, "listening");
    return fixture;
  }

  public get origin(): string {
    const address = this.server.address();
    return `http://${CutServerFixture.HOST}:${Object.isNull(address) || Object.isString(address) ? String.empty : String(address.port)}`;
  }

  public readNew(): readonly string[] {
    return this.requests.slice(this.seen);
  }

  public passNew(count: number): void {
    this.seen += count;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const url = request.url ?? String.empty;
    let body = String.empty;
    request.setEncoding("utf8").on("data", (part: string) => body += part).on("end", () => {
      if (url !== CutServerFixture.ICON)
        this.requests.push([request.method, url, body].filter(t => t !== String.empty).join(" "));
      const target = this.readTarget(url);
      if (Object.isNull(target))
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(url.startsWith("/cut?") ? CutServerFixture.PAGE : CutServerFixture.PLAIN_PAGE);
      else
        response.writeHead(302, { Location: target }).end();
    });
  }

  private readTarget(url: string): string | null {
    if (url === "/cut-moved")
      return "/cut?id=moved&fbclid=3";
    if (url !== "/cut-needed")
      return null;
    this.value += 1;
    return `/cut-needed?fbclid=${String(this.value)}`;
  }
}
