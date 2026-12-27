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

test("a service worker from an earlier visit finds what the app leaves out gone, and the profile's script done, each time it starts again, also at the moment it stops", async ({ mainProcess }) => {
  const window = mainProcess.window;
  const worker = `const start = String(Math.random());
    const found = [typeof WebTransport, "backgroundFetch" in ServiceWorkerRegistration.prototype, globalThis.marked].join(" ");
    addEventListener("install", () => skipWaiting());
    addEventListener("activate", event => event.waitUntil(clients.claim()));
    addEventListener("fetch", event => {
      if (new URL(event.request.url).pathname === "/found")
        event.respondWith(new Response([start, found].join(" ")));
    });`;
  const register = `<!doctype html><title>Register</title><script>
    globalThis.registering = navigator.serviceWorker.register("/worker").then(() => navigator.serviceWorker.ready)
      .then(() => navigator.serviceWorker.controller ?? new Promise(t => navigator.serviceWorker.addEventListener("controllerchange", t, { once: true }))).then(() => null);
  </script>`;
  const texts = new Map([["/page", "<!doctype html><title>Page</title>"], ["/register", register], ["/worker", worker], ["/found", "site site"]]);
  const server = createServer((request, response) => response
    .writeHead(200, { "Content-Type": request.url === "/worker" ? "text/javascript" : "text/html", "Cache-Control": "no-store", ...request.url === "/worker" ? { "Content-Security-Policy": "script-src 'self'" } : {} }).end(texts.get((request.url ?? String.empty).split("?")[0] ?? String.empty) ?? String.empty));
  server.listen(0);
  await once(server, "listening");
  try {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    const own = `http://a.localhost:${address.port}`;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const earlier = await mainProcess.application.evaluate(async ({ WebContentsView, session }, url): Promise<string> => {
      const { webContents } = new WebContentsView({ webPreferences: { session: session.fromPartition("persist:pages.main"), sandbox: true, contextIsolation: true } });
      await webContents.loadURL(url);
      await webContents.executeJavaScript("registering");
      webContents.debugger.attach("1.3");
      await webContents.debugger.sendCommand("ServiceWorker.enable");
      Reflect.set(globalThis, "stopWorkers", () => webContents.debugger.sendCommand("ServiceWorker.stopAllWorkers"));
      return String(await webContents.executeJavaScript("fetch(\"/found\").then(t => t.text())"));
    }, `${own}/register`);

    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [own]);
    const restartAsync = async (name: string, settings: object, stops: number, races: number): Promise<readonly string[]> => {
      await PageBridgeFixture.payloadAsync(window, "pages.privacy", settings);
      const url = `${own}/page?${name}`;
      expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => mainProcess.application.evaluate(({ webContents }, asked) =>
        webContents.getAllWebContents().some(t => t.getType() === "webview" && t.getURL() === asked && !t.isLoading()), url)).toBe(true);
      return await mainProcess.application.evaluate(async ({ session, webContents }, counts): Promise<readonly string[]> => {
        const page = webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === counts.url);
        const { serviceWorkers } = session.fromPartition("persist:pages.main");
        const heard: string[] = [];
        for (let index = 0; index < counts.stops + counts.races; index += 1) {
          const stopping = Promise.resolve(Reflect.get(globalThis, "stopWorkers")());
          while (index < counts.stops && Object.keys(serviceWorkers.getAllRunning()).length > 0)
            await new Promise(resolve => setImmediate(resolve));
          heard.push(String(await page?.executeJavaScript("fetch(\"/found\").then(t => t.text())")));
          await stopping;
        }
        return heard;
      }, { url, stops, races });
    };
    const readFound = (answers: readonly string[]): readonly string[] => [...new Set(answers.map(t => t.split(" ").slice(1).join(" ")))];
    const script = "const hidden = pageOrigin; globalThis.marked = hidden;";

    const marked = await restartAsync("marked", { script }, 5, 10);
    const exempt = await restartAsync("exempt", { script, exemptSites: ["a.localhost"] }, 2, 2);
    const broken = await restartAsync("broken", { script: "throw new Error(\"Broken\");" }, 2, 2);
    const failed = /the profile's script failed in a worker$/;
    await expect.poll(() => mainProcess.failures.filter(t => failed.test(t)).length).toBeGreaterThanOrEqual(new Set(broken.map(t => t.split(" ")[0])).size);
    mainProcess.acceptFailures(failed);
    await mainProcess.checkpointAsync("web-view-worker-start");

    expect(earlier).toMatch(/^\S+ function true $/);
    expect(readFound(marked)).toEqual([`undefined false ${own}`]);
    expect(new Set(marked.map(t => t.split(" ")[0])).size).toBeGreaterThan(5);
    expect(readFound(exempt)).toEqual(["undefined false "]);
    expect(readFound(broken)).toEqual(["undefined false "]);
  }
  finally {
    server.closeAllConnections();
    server.close();
  }
});
