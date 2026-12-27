/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test("a page an agent has, its own workers, also one it starts later or from its own memory, and a frame of another site in it load from the site and not from the service worker a profile still holds, also when that worker answered the page before", async ({ mainProcess }) => {
  const window = mainProcess.window;
  const said: string[] = [];
  const write = (by: string): string => `<!doctype html><title>${by}</title><script>
    globalThis.sayAsync = async name => {
      const answer = await (await fetch("/data", { cache: "no-store" })).text();
      await fetch("/said", { method: "POST", body: [name, ${JSON.stringify(by)}, answer].join(" ") });
    };
    void sayAsync(location.search);
    globalThis.helper = location.search === "?person" ? new Worker("/helper") : null;
  </script>`;
  const helper = `const inner = location.search ? null : new Worker("/helper?inner");
    onmessage = async ({ data }) => {
      inner?.postMessage(data);
      const answer = await (await fetch("/data", { cache: "no-store" })).text();
      await fetch("/said", { method: "POST", body: [data, location.search ? "inner" : "outer", answer].join(" ") });
    };`;
  const worker = `addEventListener("install", () => skipWaiting());
    addEventListener("activate", event => event.waitUntil(clients.claim()));
    addEventListener("fetch", event => {
      const place = new URL(event.request.url).pathname;
      if (place === "/page")
        event.respondWith(new Response(${JSON.stringify(write("worker"))}, { headers: { "Content-Type": "text/html" } }));
      if (place === "/data")
        event.respondWith(new Response("worker"));
    });`;
  const register = `<!doctype html><script>
    globalThis.registering = navigator.serviceWorker.register("/worker").then(() => navigator.serviceWorker.ready)
      .then(() => "ready", t => String(t)).then(t => fetch("/said", { method: "POST", body: location.search + " " + t })).then(() => null);
  </script>`;
  const server = createServer((request, response) => {
    const [place = String.empty, query = String.empty] = (request.url ?? String.empty).split("?");
    const own = `http://127.0.0.1:${request.socket.localPort}`;
    const texts = new Map([
      ["/page", write("site")],
      ["/data", "site"],
      ["/worker", worker],
      ["/helper", helper],
      ["/register", register],
      ["/around", `<!doctype html><title>Around</title><iframe src="${own}/${query}"></iframe>`]
    ]);
    let body = String.empty;
    request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
      if (place === "/said")
        said.push(body);
      response.writeHead(200, { "Content-Type": place === "/worker" || place === "/helper" ? "text/javascript" : "text/html", "Cache-Control": "no-store" }).end(texts.get(place) ?? String.empty);
    });
  });
  server.listen(0);
  await once(server, "listening");
  try {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    const [own, other] = [`http://127.0.0.1:${address.port}`, `http://localhost:${address.port}`];
    const hearAsync = async (count: number): Promise<readonly string[]> => {
      await expect.poll(() => said.length, { message: "the page says who answered it", timeout: 15_000 }).toBe(count);
      return said.splice(0);
    };
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await mainProcess.application.evaluate(async ({ WebContentsView, session }, addresses) => {
      const view = new WebContentsView({ webPreferences: { session: session.fromPartition("persist:pages.main"), sandbox: true, contextIsolation: true } });
      for (const each of addresses) {
        await view.webContents.loadURL(each);
        await view.webContents.mainFrame.framesInSubtree.at(-1)?.executeJavaScript("registering");
      }
    }, [`${own}/register?alone`, `${other}/around?register`]);
    const registered = await hearAsync(2);

    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [own, other]);
    const openAsync = async (url: string): Promise<readonly string[]> => {
      expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
      return await hearAsync(1);
    };
    const controlAsync = (isControlled: boolean): Promise<unknown> => PageBridgeFixture.payloadAsync(window, "pages.control", { view: 0, isControlled });
    const runAsync = async (url: string, script: string, count: number): Promise<readonly string[]> => {
      await mainProcess.application.evaluate(({ webContents }, asked): Promise<unknown> | undefined =>
        webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === asked.url)?.executeJavaScript(asked.script), { url, script });
      return (await hearAsync(count)).toSorted();
    };

    const persons = [await openAsync(`${other}/around?page`), await openAsync(`${own}/page?person`)];
    const inMemory = `{ const source = ${JSON.stringify(`fetch("${own}/data", { cache: "no-store" }).then(t => t.text()).then(t => fetch("${own}/said", { method: "POST", body: "memory " + t }));`)};
      globalThis.made = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" }))); } null`;
    const madeBefore = await runAsync(`${own}/page?person`, inMemory, 1);
    const before = await runAsync(`${own}/page?person`, "helper.postMessage(\"before\")", 2);
    await controlAsync(true);
    const taken = await runAsync(`${own}/page?person`, "sayAsync(\"again\")", 1);
    const after = await runAsync(`${own}/page?person`, "helper.postMessage(\"after\")", 2);
    const madeAfter = await runAsync(`${own}/page?person`, inMemory, 1);
    const agentsPage = await openAsync(`${own}/page?agent`);
    const agentsWorkers = await runAsync(`${own}/page?agent`, "globalThis.helper = new Worker(\"/helper\"); helper.postMessage(\"agent\")", 2);
    const agentsMade = await runAsync(`${own}/page?agent`, inMemory, 1);
    const agents = [agentsPage, await openAsync(`${other}/around?page`)];
    await controlAsync(false);
    const givenBack = await openAsync(`${own}/page?back`);
    await mainProcess.checkpointAsync("web-view-kept-workers");

    expect(registered.toSorted()).toEqual([" ready", "?alone ready"]);
    expect(persons).toEqual([[" worker worker"], ["?person worker worker"]]);
    expect(before).toEqual(["before inner worker", "before outer worker"]);
    expect(taken).toEqual(["again worker site"]);
    expect(after).toEqual(["after inner site", "after outer site"]);
    expect([madeBefore, madeAfter, agentsMade]).toEqual([["memory worker"], ["memory site"], ["memory site"]]);
    expect(agentsWorkers).toEqual(["agent inner site", "agent outer site"]);
    expect(agents).toEqual([["?agent site site"], [" site site"]]);
    expect(givenBack).toEqual(["?back worker worker"]);
  }
  finally {
    server.closeAllConnections();
    server.close();
  }
});
