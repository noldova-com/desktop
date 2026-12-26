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
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

type Button = "back" | "forward";

const host = "127.0.0.1";
const inPage = 60;
const inFrame = 300;
const titles = ["One", "Two", "Three"];
const backKey = ShellKeysFixture.isMac ? "Meta+BracketLeft" : "Alt+ArrowLeft";
const forwardKey = ShellKeysFixture.isMac ? "Meta+BracketRight" : "Alt+ArrowRight";

const test = base.extend<{ server: Server }>({
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      const title = request.url?.slice(1) ?? String.empty;
      const frame = title === "frame" ? String.empty
        : `<iframe src="http://localhost:${request.socket.localPort}/frame" style="position:absolute;left:200px;top:0;width:200px;height:75px;border:0"></iframe>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>${title}</title><body style="margin:0">${frame}<script>
  globalThis.held = 0;
  const hold = event => {
    if (!globalThis.isHolding || (event.type === "mouseup" ? event.button < 3 : !event.altKey && !event.metaKey))
      return;
    event.preventDefault();
    globalThis.held += 1;
  };
  document.addEventListener("mousemove", () => globalThis.hears = true);
  document.addEventListener("mouseup", hold);
  document.addEventListener("keydown", hold);
</script>`);
    });
    server.listen(0);
    await once(server, "listening");
    await use(server);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});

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
  for (const title of titles) {
    await clickPageAsync(mainProcess);
    expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/${title}` })).toEqual({ kind: "Started", origin: null });
    await expectShownAsync(mainProcess, title);
  }
}

async function expectShownAsync(mainProcess: MainProcessFixture, title: string): Promise<void> {
  await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveText(title);
  await expect.poll(() => readFramesAsync(mainProcess, `document.readyState === "complete" && globalThis.held === 0 && (self !== top || document.title === "${title}")`)).toEqual([true, true]);
}

function readFramesAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown[]> {
  return mainProcess.application.evaluate(async ({ webContents }, text) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return await Promise.all((first?.mainFrame.framesInSubtree ?? []).map(t => t.executeJavaScript(text)));
  }, script);
}

async function placeAsync(mainProcess: MainProcessFixture, x: number): Promise<{ x: number; y: number }> {
  const box = await new ViewPressFixture(mainProcess).findBoxAsync(null);
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  return { x: Math.round(box.x + x), y: Math.round(box.y + 30) };
}

async function clickPageAsync(mainProcess: MainProcessFixture): Promise<void> {
  const place = await placeAsync(mainProcess, inPage);
  await mainProcess.window.mouse.click(place.x, place.y);
}

async function expectHearsAsync(mainProcess: MainProcessFixture): Promise<void> {
  await expect.poll(async () => {
    await mainProcess.application.evaluate(async ({ webContents }, places) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      for (const x of places)
        await first?.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 30 });
    }, [inPage, inFrame]);
    return await readFramesAsync(mainProcess, "globalThis.hears === true");
  }, { message: "the page and its frame take the mouse's input, which the engine drops until they painted" }).toEqual([true, true]);
}

function pressInPageAsync(mainProcess: MainProcessFixture, button: Button, x: number = inPage): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, [name, left]) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    for (const type of ["mousePressed", "mouseReleased"])
      await first?.debugger.sendCommand("Input.dispatchMouseEvent", { type, x: left, y: 30, button: name, clickCount: 1 });
  }, [button, x] as const);
}

async function pressInWindowAsync(mainProcess: MainProcessFixture, button: Button, selector: string): Promise<void> {
  const box = await mainProcess.window.locator(selector).boundingBox();
  if (Object.isNull(box))
    throw new Error("The pane's part has no box.");
  const session = await mainProcess.window.context().newCDPSession(mainProcess.window);
  for (const type of ["mousePressed", "mouseReleased"] as const)
    await session.send("Input.dispatchMouseEvent", { type, x: box.x + 10, y: box.y + box.height / 2, button, clickCount: 1 });
  await session.detach();
}

function pressKeyInPageAsync(mainProcess: MainProcessFixture, action: Button): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, name) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const isMac = process.platform === "darwin";
    const keyCode = isMac ? name === "back" ? "[" : "]" : name === "back" ? "Left" : "Right";
    for (const type of ["keyDown", "keyUp"] as const)
      first?.sendInputEvent({ type, keyCode, modifiers: [isMac ? "meta" : "alt"] });
  }, action);
}

function tellFromSystemAsync(mainProcess: MainProcessFixture, event: "app-command" | "swipe", value: string, x: number, y: number): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow, screen }, [name, detail, left, top]) => {
    const window = BrowserWindow.getAllWindows().find(t => t.isVisible());
    if (window === undefined)
      return;
    const bounds = window.getContentBounds();
    const read = screen.getCursorScreenPoint;
    screen.getCursorScreenPoint = () => ({ x: bounds.x + left, y: bounds.y + top });
    window.emit(name, { preventDefault: () => undefined }, detail);
    screen.getCursorScreenPoint = read;
  }, [event, value, x, y] as const);
}

test.describe("a pane that moves through its own history", () => {
  test("goes one page back or forward for each press of the mouse's side buttons, over the page, another site's frame in it and the pane around it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "back");
    await expectShownAsync(mainProcess, "Two");
    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "back", inFrame);
    await expectShownAsync(mainProcess, "One");
    await pressInPageAsync(mainProcess, "forward");
    await expectShownAsync(mainProcess, "Two");
    await pressInWindowAsync(mainProcess, "forward", ".nol-pages-page-title");
    await expectShownAsync(mainProcess, "Three");
    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "forward");
    await pressInWindowAsync(mainProcess, "forward", "[data-fixture-content=pages-address]");
    await pressInWindowAsync(mainProcess, "back", "[data-fixture-content=pages-address]");
    await expectShownAsync(mainProcess, "Two");
    await mainProcess.checkpointAsync("web-view-history-buttons");
  });

  test("leaves a press to the page or the frame that handles it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await pressInPageAsync(mainProcess, "back");
    await expectShownAsync(mainProcess, "Two");
    await expectHearsAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.isHolding = true");

    await pressInPageAsync(mainProcess, "back");
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([1, 0]);
    await pressInPageAsync(mainProcess, "back", inFrame);
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([1, 1]);
    await clickPageAsync(mainProcess);
    await pressKeyInPageAsync(mainProcess, "back");
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([2, 1]);
    await readFramesAsync(mainProcess, "globalThis.isHolding = false");
    await pressInPageAsync(mainProcess, "forward");

    await expectShownAsync(mainProcess, "Three");
    await mainProcess.checkpointAsync("web-view-history-held");
  });

  test("goes back and forward by the system's keys from the page and the pane, never on to the app's own Back, and leaves a text field its keys", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    const { window } = mainProcess;

    await clickPageAsync(mainProcess);
    await pressKeyInPageAsync(mainProcess, "back");
    await expectShownAsync(mainProcess, "Two");
    await window.locator("[data-fixture-button=pages-watch]").focus();
    await window.keyboard.press(backKey);
    await expectShownAsync(mainProcess, "One");
    await window.keyboard.press(forwardKey);
    await expectShownAsync(mainProcess, "Two");
    await window.locator("[data-fixture-content=pages-address]").focus();
    await window.keyboard.press(forwardKey);
    await window.locator("[data-fixture-button=pages-watch]").focus();
    if (!ShellKeysFixture.isMac)
      await window.keyboard.press(forwardKey);

    await expectShownAsync(mainProcess, "Three");
    await mainProcess.checkpointAsync("web-view-history-keys");
  });

  test("goes back and forward as the system tells it, for the pane under the mouse and no other place", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    const { x, y } = await placeAsync(mainProcess, inPage);

    await tellFromSystemAsync(mainProcess, "swipe", "left", 1, 1);
    await tellFromSystemAsync(mainProcess, "swipe", "left", x, y);
    await expectShownAsync(mainProcess, "Two");
    await tellFromSystemAsync(mainProcess, "app-command", "browser-forward", x, y);
    if (process.platform === "win32")
      await expectShownAsync(mainProcess, "Three");
    else
      await tellFromSystemAsync(mainProcess, "swipe", "right", x, y);

    await expectShownAsync(mainProcess, "Three");
    await mainProcess.checkpointAsync("web-view-history-system");
  });
});
