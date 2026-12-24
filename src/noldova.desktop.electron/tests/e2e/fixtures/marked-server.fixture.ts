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

export class MarkedServerFixture implements AsyncDisposable {
  private static readonly HOST: string = "127.0.0.1";

  private readonly server: Server;
  private readonly seen: Map<string, string> = new Map();
  private readonly paused: Map<string, () => void> = new Map();
  private readonly workers: Map<string, string> = new Map();
  private frameCount: number = 0;
  private frameWorker: "started" | "skipped" | "forbidden" | "unanswered" = "started";

  private constructor() {
    this.server = createServer((request, response) => this.serve(request, response));
  }

  public static async startAsync(): Promise<MarkedServerFixture> {
    const fixture = new MarkedServerFixture();
    fixture.server.listen(0, MarkedServerFixture.HOST);
    await once(fixture.server, "listening");
    return fixture;
  }

  public get places(): ReadonlyMap<string, string> {
    return this.seen;
  }

  public originOf(site: string): string {
    const address = this.server.address();
    return `http://${site}.localhost:${Object.isNull(address) || Object.isString(address) ? String.empty : String(address.port)}`;
  }

  public clear(): void {
    this.seen.clear();
  }

  public startFrameWorkers(way: "started" | "skipped" | "forbidden" | "unanswered"): void {
    this.frameWorker = way;
  }

  public workerAddressOf(name: string): string {
    return this.workers.get(name) ?? String.empty;
  }

  public release(site: string): void {
    this.paused.get(this.originOf(site))?.();
    this.paused.delete(this.originOf(site));
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const url = new URL(request.url ?? String.empty, `http://${request.headers.host ?? String.empty}`);
    const kind = url.pathname.slice("/marked-".length);
    const name = url.searchParams.get("name") ?? String.empty;
    const port = String(request.socket.localPort);
    const read = "[self.markedPage, typeof hidden, typeof pageOrigin].join(\" \")";
    const tell = (place: string, value: string = read): string => `fetch("http://a.localhost:${port}/marked-place?name=${place}&value=" + encodeURIComponent(${value}), { mode: "no-cors" });`;
    const held = (code: string): string => `URL.createObjectURL(new Blob([${JSON.stringify(code)}]))`;
    const script = (place: string): string => `<script>${tell(place)}</script>`;
    if (kind === "place") {
      this.seen.set(name, url.searchParams.get("value") ?? String.empty);
      response.writeHead(204).end();
      return;
    }
    if (kind === "moved") {
      const last = url.searchParams.get("last");
      response.writeHead(302, { Location: `${this.originOf(name)}/${Object.isNull(last) ? "marked-page" : `marked-moved?name=${last}`}` }).end();
      return;
    }
    if (kind === "paused") {
      this.paused.set(url.origin, () => response.writeHead(302, { Location: "/marked-page" }).end());
      this.seen.set(kind, String.empty);
      return;
    }
    if (kind === "held") {
      this.seen.set(kind, String.empty);
      return;
    }
    if (kind === "empty") {
      this.seen.set(kind, String.empty);
      response.writeHead(204).end();
      return;
    }
    if (kind === "file") {
      this.seen.set(kind, String.empty);
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=\"marked.bin\"" }).end("marked");
      return;
    }
    if (kind === "worker" && url.searchParams.has("frame") && this.frameWorker === "unanswered")
      return;
    if (kind === "worker") {
      response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(tell(name) + (name === "worker" ? `new Worker(${held(`postMessage(${read})`)}).onmessage = event => ${tell("nestedWorker", "event.data")}` : String.empty));
      return;
    }
    const worker = `${name}Worker`;
    if (kind === "frame") {
      this.frameCount += 1;
      this.workers.set(worker, `${url.origin}/marked-worker?name=${worker}&frame=${this.frameCount}`);
    }
    const inner = kind === "frame"
      ? `<script>const startWorker = () => { self.keptWorker = new Worker(${JSON.stringify(this.workerAddressOf(worker))}); self.keptWorker.onerror = () => { ${tell(`${worker}Failed`, "\"error\"")} }; };
        addEventListener("securitypolicyviolation", event => { ${tell(`${worker}Failed`, "event.effectiveDirective")} });
        addEventListener("message", event => { if (event.data === ${JSON.stringify(this.workerAddressOf(worker))}) startWorker(); else if (event.data === null) { ${tell(`${name}Again`)} } });
        ${this.frameWorker === "started" ? "startWorker();" : String.empty}</script>`
      : `<iframe src="/marked-frame?name=sameFrame"></iframe><iframe src="http://b.localhost:${port}/marked-frame?name=otherFrame"></iframe><iframe srcdoc='${script("textFrame")}'></iframe>
        <script>new Worker("/marked-worker?name=worker"); new Worker(${held(tell("blobWorker"))}); new SharedWorker(${held(`onconnect = event => event.ports[0].postMessage(${read})`)}).port.onmessage = event => ${tell("sharedWorker", "event.data")}</script>`;
    const policy = kind === "frame" && this.frameWorker === "forbidden" ? { "Content-Security-Policy": "worker-src 'none'" } : {};
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...policy }).end(`<!doctype html><title>Marked</title>${script(kind === "frame" ? name : "page")}${inner}`);
  }
}
