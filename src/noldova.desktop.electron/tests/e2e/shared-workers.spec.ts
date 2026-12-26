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
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

test("a web view has no shared workers, in its page, a frame of another site, a pop-up and a worker, also in a session kept only in memory, while the page's own workers and the app's window run", async ({ mainProcess }) => {
  const window = mainProcess.window;
  const told: string[] = [];
  const tell = (name: string): string => `void fetch("/told", { method: "POST", body: "${name} " + typeof SharedWorker + " " + typeof Worker });`;
  const server = createServer((request, response) => {
    const frame = `<iframe src="http://localhost:${request.socket.localPort}/frame"></iframe>`;
    const pages = new Map([
      ["/page", `${tell("page")} new Worker("/worker"); addEventListener("mousedown", () => { globalThis.popUp = window.open("/pop-up", "named", "width=300,height=200"); });</script>${frame}`],
      ["/frame", `${tell("frame")} new Worker("/frame-worker");</script>`],
      ["/pop-up", `${tell("pop-up")}</script>`],
      ["/memory", `${tell("memory")} new Worker("/memory-worker");</script>`]
    ]);
    let body = String.empty;
    request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
      const path = request.url ?? String.empty;
      if (path === "/told")
        told.push(body);
      const page = pages.get(path);
      response.writeHead(200, { "Content-Type": Object.isUndefined(page) ? "text/javascript" : "text/html" })
        .end(Object.isUndefined(page) ? path.endsWith("worker") ? tell(path.slice(1)) : String.empty : `<!doctype html><title>Shared</title><body style="margin:0;height:100vh"><script>${page}`);
    });
  });
  server.listen(0);
  await once(server, "listening");
  try {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    const origin = `http://127.0.0.1:${address.port}`;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, `http://localhost:${address.port}`]);
    expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/page` })).toEqual({ kind: "Started", origin: null });
    await expect.poll(() => told.toSorted()).toEqual(["frame", "frame-worker", "page", "worker"].map(t => `${t} undefined function`));

    await expect(async () => {
      expect(await new ViewPressFixture(mainProcess).pressAsync(null, 30, 250, "left")).toBe(true);
      await expect.poll(() => told, { timeout: 2000 }).toContain("pop-up undefined function");
    }).toPass({ timeout: 15_000 });
    expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/).length).toBeGreaterThan(0);
    await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.close());
    await expect.poll(() => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(t => t.getParentWindow() !== null))).toBe(false);
    await mainProcess.application.evaluate(async ({ BrowserWindow }, url) => {
      const other = new BrowserWindow({ show: false, webPreferences: { partition: "in-memory" } });
      await other.loadURL(url);
    }, `${origin}/memory`);
    await expect.poll(() => told.filter(t => t.startsWith("memory")).toSorted()).toEqual(["memory undefined function", "memory-worker undefined function"]);
    await mainProcess.application.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows().find(t => t.webContents.getURL() === url)?.destroy(), `${origin}/memory`);

    expect(await window.evaluate(() => `${typeof SharedWorker} ${typeof Worker}`)).toBe("undefined function");
    await mainProcess.checkpointAsync("shared-workers");
  }
  finally {
    server.closeAllConnections();
    server.close();
  }
});
