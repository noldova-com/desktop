/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

const host = "127.0.0.1";
const file = fileURLToPath(import.meta.url);

function page(frame: string | null): string {
  const inner = Object.isNull(frame) ? String.empty : `<iframe src="${frame}" style="position:absolute;left:700px;top:0;width:350px;height:75px;border:0"></iframe>
<iframe src="/files" style="position:absolute;left:540px;top:0;width:150px;height:75px;border:0"></iframe>`;
  return `<!doctype html><title>Loading</title><body style="margin:0">
<input id="field" type="file" style="position:absolute;left:0;top:0;width:180px;height:30px">
<div draggable="true" style="position:absolute;left:200px;top:0;width:100px;height:30px">Own</div>
<div id="open" style="position:absolute;left:310px;top:0;width:80px;height:30px">Open</div>${inner}
<script>
  globalThis.got = [];
  document.addEventListener("dragover", event => event.preventDefault());
  document.addEventListener("drop", event => { event.preventDefault(); got.push("drop " + event.dataTransfer.files.length); });
  document.getElementById("field").addEventListener("change", () => got.push("chosen"));
  document.getElementById("open").addEventListener("click", () => { globalThis.popUp = window.open("/files", "files", "popup,width=420,height=300"); });
  new PerformanceObserver((list, observer) => { if (list.getEntriesByName("first-contentful-paint").length > 0) { observer.disconnect(); document.title = "Files"; } }).observe({ type: "paint", buffered: true });
</script></body>`;
}

async function startServerAsync(): Promise<Server> {
  const server = createServer((request, response) => {
    const frame = request.url === "/framed" ? `http://localhost:${request.socket.localPort}/files` : null;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page(frame));
  });
  server.listen(0);
  await once(server, "listening");
  return server;
}

function portOf(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return address.port;
}

async function countRefusalsAsync(mainProcess: MainProcessFixture): Promise<number> {
  const events = await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null);
  return Array.isArray(events) ? events.filter(t => String(t).endsWith(" RequestRefused")).length : 0;
}

function readGotAsync(mainProcess: MainProcessFixture, isPopUp: boolean): Promise<string> {
  return mainProcess.application.evaluate(async ({ BrowserWindow, webContents }, wantsPopUp) => {
    const contents = wantsPopUp ? BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents
      : webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0];
    const all = await Promise.all((contents?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript("globalThis.got?.join(\",\") ?? \"none\"")));
    return all.join("|");
  }, isPopUp);
}

function watchChoosersAsync(mainProcess: MainProcessFixture, isPopUp: boolean): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow, webContents }, wantsPopUp) => {
    const contents = wantsPopUp ? BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents
      : webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0];
    const choosers: string[] = [];
    Reflect.set(globalThis, "refusedChoosers", choosers);
    contents?.debugger.on("message", (_event, method, _params, session) => {
      if (method === "Page.fileChooserOpened")
        choosers.push(session === "" ? "page" : "frame");
    });
  }, isPopUp);
}

function readChoosersAsync(mainProcess: MainProcessFixture): Promise<unknown> {
  return mainProcess.application.evaluate(() => Reflect.get(globalThis, "refusedChoosers"));
}

async function readPlaceAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<readonly [number, number]> {
  const box = await new ViewPressFixture(mainProcess).findBoxAsync(null);
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  return [Math.round(box.x + x), Math.round(box.y + y)];
}

async function pressAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<void> {
  const [left, top] = await readPlaceAsync(mainProcess, x, y);
  await mainProcess.window.mouse.click(left, top);
}

function pressInPopUpAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }, [left, top]) => {
    const contents = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents;
    for (const type of ["mouseDown", "mouseUp"] as const)
      contents?.sendInputEvent({ type, x: left, y: top, button: "left", clickCount: 1 });
  }, [x, y] as const);
}

async function dropFromOutsideAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<void> {
  const place = await readPlaceAsync(mainProcess, x, y);
  await mainProcess.application.evaluate(async ({ webContents }, [left, top, dropped]) => {
    const window = webContents.getAllWebContents().find(t => t.getType() === "webview")?.hostWebContents;
    window?.debugger.attach("1.3");
    for (const type of ["dragEnter", "dragOver", "drop"])
      await window?.debugger.sendCommand("Input.dispatchDragEvent", { type, x: left, y: top, data: { items: [], files: [dropped], dragOperationsMask: 1 } });
    window?.debugger.detach();
  }, [...place, file] as const);
}

function dropAsync(mainProcess: MainProcessFixture, isPopUp: boolean, x: number, y: number): Promise<void> {
  return mainProcess.application.evaluate(async ({ BrowserWindow, webContents }, [wantsPopUp, left, top, dropped]) => {
    const contents = wantsPopUp ? BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents
      : webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0];
    for (const type of ["dragEnter", "dragOver", "drop"])
      await contents?.debugger.sendCommand("Input.dispatchDragEvent", { type, x: left, y: top, data: { items: [], files: [dropped], dragOperationsMask: 1 } });
  }, [isPopUp, x, y, file] as const);
}

function startOwnDragAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    const started = new Promise<boolean>(resolve => first.debugger.on("message", (_event, method) => {
      if (method === "Input.dragIntercepted")
        resolve(true);
    }));
    await first.debugger.sendCommand("Input.setInterceptDrags", { enabled: true });
    await first.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mousePressed", x: 210, y: 15, button: "left", clickCount: 1 });
    for (const x of [220, 240, 260])
      await first.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 15, button: "left", buttons: 1 });
    return await started;
  });
}

function endOwnDragAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await first?.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mouseReleased", x: 260, y: 15, button: "left", clickCount: 1 });
    await first?.debugger.sendCommand("Input.setInterceptDrags", { enabled: false });
  });
}

async function openAsync(mainProcess: MainProcessFixture, server: Server): Promise<void> {
  const window = mainProcess.window;
  const origin = `http://${host}:${portOf(server)}`;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
  await window.keyboard.press("Enter");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, `http://localhost:${portOf(server)}`]);
  expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/framed` })).toEqual({ kind: "Started", origin: null });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Files");
  await expect.poll(() => readGotAsync(mainProcess, false)).toBe("||");
}

async function closePopUpAsync(mainProcess: MainProcessFixture): Promise<void> {
  await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.close());
  await expect.poll(() => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(t => t.getParentWindow() !== null))).toBe(false);
}

function readPopUpTitleAsync(mainProcess: MainProcessFixture): Promise<string | null> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents.getTitle() ?? null);
}

test.describe("files for a web view", () => {
  test("a view refuses a file chooser and a dropped file in its page and in frames of its own and another site, and tells its module", async ({ mainProcess }) => {
    const server = await startServerAsync();
    try {
      await openAsync(mainProcess, server);
      await watchChoosersAsync(mainProcess, false);

      for (const [x, y] of [[500, 50], [50, 15], [640, 60], [800, 60], [750, 15]] as const) {
        const before = await countRefusalsAsync(mainProcess);
        await dropFromOutsideAsync(mainProcess, x, y);
        await expect.poll(() => countRefusalsAsync(mainProcess)).toBeGreaterThan(before);
        await pressAsync(mainProcess, 500, 50);
        await pressAsync(mainProcess, 800, 60);
      }
      await pressAsync(mainProcess, 50, 15);
      await expect.poll(() => readChoosersAsync(mainProcess)).toEqual(["page"]);
      const before = await countRefusalsAsync(mainProcess);
      await pressAsync(mainProcess, 750, 15);
      await expect.poll(() => readChoosersAsync(mainProcess)).toEqual(["page", "frame"]);
      await expect.poll(() => countRefusalsAsync(mainProcess)).toBeGreaterThan(before);

      expect(await readGotAsync(mainProcess, false)).toBe("||");
      await mainProcess.checkpointAsync("web-view-files-refused");
    }
    finally {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  });

  test("a view lets a page's own drag through, and refuses the next file from outside", async ({ mainProcess }) => {
    const server = await startServerAsync();
    try {
      await openAsync(mainProcess, server);

      expect(await startOwnDragAsync(mainProcess)).toBe(true);
      await dropAsync(mainProcess, false, 500, 50);
      await expect.poll(() => readGotAsync(mainProcess, false)).toBe("drop 1||");
      expect(await countRefusalsAsync(mainProcess)).toBe(0);
      await endOwnDragAsync(mainProcess);
      await dropFromOutsideAsync(mainProcess, 500, 50);

      await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(1);
      expect(await readGotAsync(mainProcess, false)).toBe("drop 1||");
    }
    finally {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  });

  test("a pop-up refuses a file chooser and a dropped file", async ({ mainProcess }) => {
    const server = await startServerAsync();
    try {
      await openAsync(mainProcess, server);
      expect(await new ViewPressFixture(mainProcess).pressAsync(null, 350, 15, "left")).toBe(true);
      await expect.poll(() => readPopUpTitleAsync(mainProcess)).toBe("Files");
      await watchChoosersAsync(mainProcess, true);

      await dropAsync(mainProcess, true, 250, 150);
      await dropAsync(mainProcess, true, 50, 15);
      await pressInPopUpAsync(mainProcess, 50, 15);

      await expect.poll(() => readChoosersAsync(mainProcess)).toEqual(["page"]);
      expect(await readGotAsync(mainProcess, true)).toBe(String.empty);
      await closePopUpAsync(mainProcess);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(1);
    }
    finally {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  });
});
