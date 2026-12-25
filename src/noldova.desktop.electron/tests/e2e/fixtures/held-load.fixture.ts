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

export class HeldLoadFixture implements AsyncDisposable {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly NEXT: string = "<!doctype html><title>Next</title><script>addEventListener(\"keyup\", () => navigator.sendBeacon(\"/up-in-next-page\"));</script>";

  private readonly server: Server;
  private readonly requests: string[] = [];
  private readonly held: ServerResponse[] = [];

  private constructor() {
    this.server = createServer((request, response) => this.serve(request, response));
  }

  public static async startAsync(): Promise<HeldLoadFixture> {
    const fixture = new HeldLoadFixture();
    fixture.server.listen(0, HeldLoadFixture.HOST);
    await once(fixture.server, "listening");
    return fixture;
  }

  public get origin(): string {
    return `http://${HeldLoadFixture.HOST}:${this.port}`;
  }

  public get frameOrigin(): string {
    return `http://localhost:${this.port}`;
  }

  public has(request: string): boolean {
    return this.requests.includes(request);
  }

  public release(): void {
    for (const response of this.held.splice(0))
      HeldLoadFixture.answer(response, HeldLoadFixture.NEXT);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  private get port(): string {
    const address = this.server.address();
    return Object.isNull(address) || Object.isString(address) ? String.empty : String(address.port);
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const url = request.url ?? String.empty;
    this.requests.push(url);
    if (url === "/next")
      this.held.push(response);
    else
      HeldLoadFixture.answer(response, url === "/leaving" ? this.leavingPage() : "<!doctype html><title>Frame</title>");
  }

  private leavingPage(): string {
    return `<!doctype html><title>Loading</title><p>Leaving</p><input autofocus><iframe src="${this.frameOrigin}/frame"></iframe><script>
      const field = document.querySelector("input");
      field.addEventListener("keydown", event => { if (event.key === "Enter") location.assign("/next"); });
      field.addEventListener("keyup", () => navigator.sendBeacon("/up-in-field"));
      const frame = new Promise(resolve => document.querySelector("iframe").addEventListener("load", resolve));
      new PerformanceObserver((list, observer) => {
        if (list.getEntriesByName("first-contentful-paint").length === 0)
          return;
        observer.disconnect();
        void frame.then(() => { field.focus(); document.title = "Leaving"; });
      }).observe({ type: "paint", buffered: true });
    </script>`;
  }

  private static answer(response: ServerResponse, page: string): void {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(page);
  }
}
