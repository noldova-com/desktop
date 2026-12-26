/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type IncomingMessage, type Server } from "node:http";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

const names: readonly string[] = ["data", "inner"];

function readPort(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return address.port;
}

function writeWorker(name: string, own: string, other: string, kept: string): string {
  const sockets = [`${other}/socket?${name}`, `${own}/ads/socket?${name}`, `${kept}/socket?${name}`];
  return `const reach = address => fetch(address, { mode: "no-cors", credentials: "include", cache: "no-store" }).then(() => "loads", () => "blocked");
const connect = address => new Promise(resolve => { new WebSocket(address).onclose = resolve; });
const bring = address => {
  try {
    importScripts(address);
    return "brought";
  }
  catch {
    return "blocked";
  }
};
const lookAsync = async () => {
  const brought = [bring("${own}/part.js?${name}"), bring("${own}/ads/part.js?${name}")];
  const loaded = [await reach("${own}/wanted?${name}"), await reach("${own}/ads/unwanted?${name}"), await reach("${other}/cookie?${name}")];
  await Promise.all(${JSON.stringify(sockets)}.map(t => connect(t.replace("http:", "ws:"))));
  return ["${name}", ...brought, ...loaded].join(" ");
};
lookAsync().then(t => postMessage(t));`;
}

function writePage(own: string, other: string, kept: string): string {
  return `<!doctype html><title>Workers</title><p>Workers</p><script>
  globalThis.told = [];
  const hear = worker => worker.onmessage = ({ data }) => globalThis.told.push(data);
  hear(new Worker("data:text/javascript," + encodeURIComponent(${JSON.stringify(writeWorker("data", own, other, kept))} + "\\n//" + "x".repeat(40000))));
  hear(new Worker("/outer"));
  hear(new Worker("/outer-listed"));
</script><iframe src="${other}/frame"></iframe>`;
}

test("the filter lists, the address rules and the privacy settings hold for nested and data: workers and what they load, their own scripts and sockets included, beside a page that crashed", async ({ mainProcess }) => {
  await mainProcess.stopTracingAsync();
  const window = mainProcess.window;
  const seen: string[] = [];
  const homes: string[] = [];
  const reached: string[] = [];
  const note = (request: IncomingMessage): void => {
    const cookies = (request.headers.cookie ?? String.empty).split("; ").toSorted().join(" ");
    if (request.url === "/home")
      homes.push(cookies);
    else if (request.url?.includes("?") === true)
      seen.push(`${request.url} ${cookies.includes("own=1") ? "cookie" : "-"} ${String(request.headers["sec-gpc"] ?? "-")}`);
  };
  const requestAsync = (method: string, payload: unknown): Promise<unknown> => PageBridgeFixture.payloadAsync(window, method, payload);
  const closed = createServer((request, response) => {
    reached.push(String(request.url));
    response.end();
  }).on("upgrade", (request: IncomingMessage) => {
    reached.push(String(request.url));
    request.destroy();
  });
  const server = createServer((request, response) => {
    const port = readPort(server);
    const [own, other, kept] = [`http://a.localhost:${port}`, `http://b.localhost:${port}`, `http://127.0.0.1:${readPort(closed)}`];
    const [place = String.empty, name = String.empty] = (request.url ?? String.empty).split("?");
    const texts = new Map([
      ["/page", writePage(own, other, kept)],
      ["/outer", "const inner = new Worker(\"/worker\"); inner.onmessage = event => postMessage(event.data);"],
      ["/worker", writeWorker("inner", own, other, kept)],
      ["/outer-listed", "const inner = new Worker(\"/ads/worker?script\"); inner.onmessage = event => postMessage(event.data); inner.onerror = () => postMessage(\"script blocked\");"],
      ["/ads/worker", "postMessage(\"script ran\");"],
      ["/frame", "<!doctype html><title>Frame</title><script>new Worker(\"/outer-cookie\");</script>"],
      ["/outer-cookie", "new Worker(\"/cookie?script\");"]
    ]);
    if (!texts.has(place) || place === "/ads/worker")
      note(request);
    const cookies = place === "/cookie" || place === "/home" ? { "Set-Cookie": `${place === "/home" ? "own" : name}=1; SameSite=None; Secure` } : {};
    response.writeHead(200, { "Content-Type": ["/page", "/home", "/frame", "/crashed"].includes(place) ? "text/html" : "text/javascript", "Cache-Control": "no-store", ...cookies }).end(texts.get(place) ?? String.empty);
  }).on("upgrade", (request: IncomingMessage) => {
    note(request);
    request.destroy();
  });
  for (const each of [server, closed]) {
    each.listen(0);
    await once(each, "listening");
  }
  try {
    const port = readPort(server);
    const [own, other] = [`http://a.localhost:${port}`, `http://b.localhost:${port}`];
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await requestAsync("pages.allow", [own, other]);
    const openAsync = async (url: string): Promise<void> => {
      expect(await requestAsync("pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
    };
    const openHomeAsync = async (): Promise<void> => {
      const count = homes.length;
      await openAsync(`${other}/home`);
      await expect.poll(() => homes.length).toBe(count + 1);
    };
    const lookAsync = async (query: string): Promise<readonly unknown[]> => {
      seen.length = 0;
      const url = `${own}/page?${query}`;
      await openAsync(url);
      const readAsync = (): Promise<unknown> => mainProcess.application.evaluate(({ webContents }, address): Promise<unknown> | undefined =>
        webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === address)?.executeJavaScript("globalThis.told?.toSorted()"), url);
      await expect.poll(readAsync, { message: "each worker says what it could load", timeout: 15_000 }).toHaveLength(names.length + 1);
      await expect.poll(() => seen.filter(t => t.startsWith("/cookie?script"))).toHaveLength(1);
      return [await readAsync(), seen.toSorted()];
    };

    expect(await requestAsync("pages.navigate", { view: 1, url: `${own}/crashed` })).toEqual({ kind: "Started", origin: null });
    const crashAsync = (): Promise<boolean> => mainProcess.application.evaluate(({ webContents }, url) => {
      const page = webContents.getAllWebContents().find(t => t.getURL() === url && !t.isLoading());
      page?.forcefullyCrashRenderer();
      return page !== undefined;
    }, `${own}/crashed`);
    await expect.poll(crashAsync).toBe(true);
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-event", "Crashed");

    await openHomeAsync();
    await requestAsync("pages.privacy", { thirdPartyCookies: "Block", globalPrivacyControl: true });
    await requestAsync("pages.filter", { blocked: ["/ads/"], cut: [], isFiltered: true });
    const guarded = await lookAsync("guarded");
    await openHomeAsync();
    await requestAsync("pages.filter", { blocked: [], cut: [], isFiltered: false });
    await requestAsync("pages.privacy", {});
    const open = await lookAsync("open");
    await openHomeAsync();
    await mainProcess.checkpointAsync("worker-requests");

    const list = (places: readonly string[], format: (place: string) => string): readonly string[] =>
      places.flatMap(place => names.map(name => `${place}?${name} ${format(place)}`)).toSorted();
    expect(guarded).toEqual([
      [...names.map(t => `${t} brought blocked loads blocked loads`), "script blocked"],
      [...list(["/part.js", "/wanted", "/cookie", "/socket"], () => "- 1"), "/cookie?script - 1"].toSorted()
    ]);
    expect(open).toEqual([
      [...names.map(t => `${t} brought brought loads loads loads`), "script ran"],
      [...list(["/ads/part.js", "/ads/socket", "/ads/unwanted", "/cookie", "/part.js", "/socket", "/wanted"], t => t === "/cookie" || t === "/socket" ? "cookie -" : "- -"), "/ads/worker?script - -", "/cookie?script cookie -"].toSorted()
    ]);
    expect(homes, "only the open round's workers set another site's cookies").toEqual([String.empty, "own=1", [...names.map(t => `${t}=1`), "own=1", "script=1"].toSorted().join(" ")]);
    expect(reached).toEqual([]);
  }
  finally {
    for (const each of [server, closed]) {
      each.closeAllConnections();
      each.close();
    }
  }
});
