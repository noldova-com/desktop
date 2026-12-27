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

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

const host = "127.0.0.1";
const text = 50;
const picture = 150;
const raw = 250;
const tell = 350;
const frameLeft = 400;
const kept = "made-up text from before";

const test = base.extend<{ server: Server }>({
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      const frame = request.url === "/inner" ? String.empty
        : `<iframe src="http://localhost:${request.socket.localPort}/inner" allow="clipboard-write" style="position:absolute;left:${frameLeft}px;top:0;width:390px;height:75px;border:0"></iframe>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page(request.url === "/inner" ? "frame" : "page", frame));
    });
    server.listen(0);
    await once(server, "listening");
    await use(server);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});

function page(name: string, frame: string): string {
  const button = (left: number, label: string, call: string): string =>
    `<button style="position:absolute;left:${left}px;top:0;width:95px;height:30px" onclick="${call}">${label}</button>`;
  return `<!doctype html><title>Loading</title><body style="margin:0">
${button(0, "Text", "copyText()")}${button(100, "Picture", "copyPicture()")}${button(200, "Raw", "copyRaw()")}${button(300, "Tell", "tell()")}
<script>
  globalThis.got = [];
  const note = copied => copied.then(() => got.push("copied"), t => got.push(t.name));
  const copyText = () => note(navigator.clipboard.writeText("made-up text of the ${name}"));
  const copyPicture = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    note(navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise(resolve => canvas.toBlob(resolve)) })]));
  };
  const copyRaw = () => note(navigator.clipboard.write([new ClipboardItem({ "web text/made-up": new Blob(["made-up"], { type: "web text/made-up" }) })]));
  const tell = () => parent.postMessage("copy", "*");
  let unpainted = ${frame === String.empty ? 1 : 2};
  const notePaint = () => {
    unpainted -= 1;
    if (unpainted === 0)
      document.title = "Copies";
    if (parent !== globalThis)
      parent.postMessage("painted", "*");
  };
  addEventListener("message", t => {
    if (t.data === "painted") {
      notePaint();
      return;
    }
    focus();
    copyText();
  });
  new PerformanceObserver((list, observer) => { if (list.getEntriesByName("first-contentful-paint").length > 0) { observer.disconnect(); notePaint(); } }).observe({ type: "paint", buffered: true });
</script>${frame}</body>`;
}

async function openAsync(mainProcess: MainProcessFixture, server: Server): Promise<void> {
  const window = mainProcess.window;
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  const origin = `http://${host}:${address.port}`;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
  await window.keyboard.press("Enter");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, `http://localhost:${address.port}`]);
  expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/` })).toEqual({ kind: "Started", origin: null });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Copies");
  await expect.poll(() => readGotAsync(mainProcess)).toBe("|");
  await mainProcess.application.evaluate(({ clipboard }, held) => clipboard.writeText(held), kept);
}

function readGotAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript("globalThis.got?.join(\",\") ?? \"none\"")));
    return all.join("|");
  });
}

function readStatesAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript("navigator.permissions.query({ name: \"clipboard-write\" }).then(u => u.state)")));
    return all.join("|");
  });
}

function readClipboardAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(async ({ clipboard }) => (await clipboard.read()).some(t => t.types.includes("image/png")) ? "a picture" : clipboard.readText());
}

async function pressAsync(mainProcess: MainProcessFixture, x: number): Promise<void> {
  const box = await new ViewPressFixture(mainProcess).findBoxAsync(null);
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  await mainProcess.window.mouse.click(Math.round(box.x + x), Math.round(box.y + 15));
}

async function countRefusalsAsync(mainProcess: MainProcessFixture): Promise<number> {
  const events = await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null);
  return Array.isArray(events) ? events.filter(t => String(t).endsWith(" RequestRefused")).length : 0;
}

test.describe("what a page copies", () => {
  test("a copy button copies text and a picture, also in another site's frame, and no raw format", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await pressAsync(mainProcess, text);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("copied|");
    expect(await readClipboardAsync(mainProcess)).toBe("made-up text of the page");
    await pressAsync(mainProcess, picture);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("copied,copied|");
    expect(await readClipboardAsync(mainProcess)).toBe("a picture");
    await pressAsync(mainProcess, frameLeft + text);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("copied,copied|copied");
    expect(await readClipboardAsync(mainProcess)).toBe("made-up text of the frame");
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    await pressAsync(mainProcess, raw);
    await mainProcess.window.locator("[data-fixture-content=pages-question]", { hasText: "ClipboardRead" }).getByRole("button", { name: "Block" }).click();

    await expect.poll(() => readGotAsync(mainProcess)).toBe("copied,copied,NotAllowedError|copied");
    expect(await readClipboardAsync(mainProcess)).toBe("made-up text of the frame");
    await mainProcess.checkpointAsync("web-view-copy");
  });

  test("a page copies nothing after a press in a frame, an agent's click, or while an agent controls it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    expect(await readStatesAsync(mainProcess)).toBe("granted|granted");
    await pressAsync(mainProcess, frameLeft + tell);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError|");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.click", { view: 0, x: text, y: 15 });
    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError,NotAllowedError|");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
    await pressAsync(mainProcess, text);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError,NotAllowedError,NotAllowedError|");
    expect(await readClipboardAsync(mainProcess)).toBe(kept);
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
  });
});
