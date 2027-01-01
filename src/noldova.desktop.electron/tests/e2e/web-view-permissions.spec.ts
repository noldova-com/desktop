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
import type { Locator } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

const host = "127.0.0.1";
const ask = 50;
const look = 150;
const give = 250;
const read = 350;
const frameLeft = 400;
const blank = 450;
const held = "made-up text from before";

const test = base.extend<{ server: Server }>({
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      const headers = { "Content-Type": "text/html; charset=utf-8", ...request.url === "/sandbox" ? { "Content-Security-Policy": "sandbox allow-scripts" } : {} };
      response.writeHead(200, headers).end(page(request.url === "/framed"));
    });
    server.listen(0);
    await once(server, "listening");
    await use(server);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});

function page(isFramed: boolean): string {
  const button = (left: number, label: string, call: string): string =>
    `<button style="position:absolute;left:${left}px;top:0;width:95px;height:30px" onclick="${call}">${label}</button>`;
  const frame = isFramed ? `<iframe src="/" allow="camera; clipboard-read" style="position:absolute;left:${frameLeft}px;top:0;width:390px;height:75px;border:0"></iframe>` : String.empty;
  return `<!doctype html><title>Loading</title><body style="margin:0">
${button(0, "Ask", "ask()")}${button(100, "Look", "look()")}${button(200, "Give up", "give()")}${button(300, "Read", "read()")}${frame}
<script>
  globalThis.got = [];
  const open = () => navigator.mediaDevices.getUserMedia({ video: true }).then(t => { t.getTracks().forEach(u => u.stop()); return "camera"; }, t => t.name);
  const state = async () => (await navigator.permissions.query({ name: "camera" })).state;
  const ask = async () => { got.push(await open()); };
  const look = async () => { const seen = await state(); got.push(seen + " " + await open()); };
  const give = async () => { const seen = await state(); got.push(seen === "denied" ? "gave up" : seen + " " + await open()); };
  const read = async () => { got.push(await navigator.clipboard.readText().then(t => "read " + t, t => t.name)); };
  new PerformanceObserver((list, observer) => { if (list.getEntriesByName("first-contentful-paint").length > 0) { observer.disconnect(); document.title = "Asks"; } }).observe({ type: "paint", buffered: true });
</script></body>`;
}

function originOf(server: Server, name: string = host): string {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return `http://${name}:${address.port}`;
}

async function standInAsync(mainProcess: MainProcessFixture, answer: boolean): Promise<void> {
  await mainProcess.prepareStartsAsync(t => t.evaluate(({ systemPreferences }, isAllowed) => {
    systemPreferences.askForMediaAccess = () => Promise.resolve(isAllowed);
    systemPreferences.getMediaAccessStatus = () => isAllowed ? "granted" : "denied";
  }, answer));
}

async function loadAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
  expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: address })).toEqual({ kind: "Started", origin: null });
  await waitForPageAsync(mainProcess, address);
}

async function enterAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
  const field = mainProcess.window.locator("[data-fixture-content=pages-address]");
  await field.fill(address);
  await field.press("Enter");
  await waitForPageAsync(mainProcess, address);
}

async function moveAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
  await mainProcess.application.evaluate(async ({ webContents }, url) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await first?.mainFrame.executeJavaScript(`void setTimeout(() => location.assign(${JSON.stringify(url)}))`);
  }, address);
  await waitForPageAsync(mainProcess, address);
}

async function goBackAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
  await mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    first?.navigationHistory.goBack();
  });
  await waitForPageAsync(mainProcess, address);
}

async function waitForPageAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
  await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-address", address);
  await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Asks");
  await expect.poll(() => isFreshAsync(mainProcess)).toBe(true);
}

async function waitForViewsAsync(mainProcess: MainProcessFixture, server: Server): Promise<void> {
  await expect(mainProcess.window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [originOf(server), originOf(server, "localhost")]);
}

async function openAsync(mainProcess: MainProcessFixture, server: Server, path: string = "/", isSystemAllowed: boolean = true): Promise<void> {
  const window = mainProcess.window;
  await standInAsync(mainProcess, isSystemAllowed);
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
  await window.keyboard.press("Enter");
  await waitForViewsAsync(mainProcess, server);
  await loadAsync(mainProcess, `${originOf(server)}${path}`);
}

function isFreshAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript("document.title === \"Asks\" && globalThis.got?.length === 0")));
    return all.length > 0 && all.every(t => t === true);
  });
}

function readGotAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript("globalThis.got?.join(\",\") ?? \"none\"")));
    return all.join("|");
  });
}

function readCameraRoutesAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return String(await first?.mainFrame.executeJavaScript(`(async () => {
      const [track] = (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks();
      const connection = new RTCPeerConnection();
      const found = [track.readyState];
      const gathered = new Promise(resolve => {
        connection.onicecandidate = t => t.candidate === null ? resolve() : found.push(t.candidate.candidate);
      });
      connection.addTrack(track);
      await connection.setLocalDescription(await connection.createOffer());
      await gathered;
      connection.close();
      track.stop();
      return found.filter(t => t.length > 0).join("|");
    })()`));
  });
}

async function pressAsync(mainProcess: MainProcessFixture, x: number): Promise<void> {
  const box = await new ViewPressFixture(mainProcess).findBoxAsync(null);
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  await mainProcess.window.mouse.click(Math.round(box.x + x), Math.round(box.y + 15));
}

function questions(mainProcess: MainProcessFixture): Locator {
  return mainProcess.window.locator("[data-fixture-content=pages-question]");
}

async function answerAsync(mainProcess: MainProcessFixture, permission: string, answer: string): Promise<void> {
  await expect(questions(mainProcess)).toHaveCount(1);
  await expect(questions(mainProcess)).toContainText(permission);
  await questions(mainProcess).getByRole("button", { name: answer, exact: true }).click();
  await expect(questions(mainProcess)).toHaveCount(0);
}

async function chooseAsync(mainProcess: MainProcessFixture, choice: string): Promise<void> {
  const field = mainProcess.window.locator("[data-fixture-content=pages-permission]");
  await field.fill(choice);
  await field.press("Enter");
  await expect(field).toHaveAttribute("data-choices", choice);
}

function askInPageAsync(mainProcess: MainProcessFixture, code: string): Promise<unknown> {
  return mainProcess.application.evaluate(async ({ webContents }, asked) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return await first?.mainFrame.executeJavaScript(asked);
  }, code);
}

async function listenAsync(mainProcess: MainProcessFixture): Promise<void> {
  await mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const lines: string[] = [];
    Reflect.set(globalThis, "refusedLines", lines);
    first?.on("console-message", event => {
      const name = /^"([^"]+)" was refused: /u.exec(event.message)?.[1];
      if (name !== undefined)
        lines.push(name);
    });
  });
}

function readConsoleAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
  return mainProcess.application.evaluate(() => Reflect.get(globalThis, "refusedLines"));
}

async function keepRequestHandlersAsync(mainProcess: MainProcessFixture): Promise<void> {
  await mainProcess.application.evaluate(({ session }) => {
    const sessions: unknown = Object.getPrototypeOf(session.defaultSession);
    const handlers = new WeakMap<object, unknown>();
    Reflect.set(globalThis, "requestHandlers", handlers);
    const keep = session.defaultSession.setPermissionRequestHandler;
    Reflect.set(Object(sessions), "setPermissionRequestHandler", function (this: Electron.Session, handler: Parameters<typeof keep>[0]): void {
      handlers.set(this, handler);
      keep.call(this, handler);
    });
  });
}

function requestProtectedContentAsync(mainProcess: MainProcessFixture, isMainFrame: boolean): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, isMain) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const handler: unknown = first === undefined ? undefined : Reflect.get(globalThis, "requestHandlers").get(first.session);
    if (first === undefined || typeof handler !== "function")
      throw new Error("The page's session has no handler for requests.");
    return new Promise<unknown>(resolve => {
      handler(first, "mediaKeySystem", resolve, { requestingUrl: first.getURL(), isMainFrame: isMain });
    });
  }, isMainFrame);
}

async function countRefusalsAsync(mainProcess: MainProcessFixture): Promise<number> {
  const events = await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null);
  return Array.isArray(events) ? events.filter(t => String(t).endsWith(" RequestRefused")).length : 0;
}

test.describe("what a page may use", () => {
  test.use({ mainProcessArguments: ["--use-fake-device-for-media-stream"] });

  test("a page that asks reaches the person, also when it looks first, and one that only looks reads no until the person allowed it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await pressAsync(mainProcess, look);
    await expect(questions(mainProcess)).toHaveAttribute("data-origin", originOf(server));
    await expect(questions(mainProcess)).toHaveAttribute("data-from-press", "true");
    await mainProcess.checkpointAsync("web-view-permissions");
    await answerAsync(mainProcess, "Camera", "Dismiss");
    await expect.poll(() => readGotAsync(mainProcess)).toBe("denied NotAllowedError");
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("denied NotAllowedError,gave up");
    await pressAsync(mainProcess, ask);
    await answerAsync(mainProcess, "Camera", "AllowOnce");
    await expect.poll(() => readGotAsync(mainProcess)).toBe("denied NotAllowedError,gave up,camera");
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("denied NotAllowedError,gave up,camera,granted camera");
    await loadAsync(mainProcess, `${originOf(server, "localhost")}/`);
    await loadAsync(mainProcess, `${originOf(server)}/`);
    await pressAsync(mainProcess, give);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("gave up");
    await expect(questions(mainProcess)).toHaveCount(0);
  });

  test("what the person chose for a site holds after a load and a restart, and a blocked site isn't asked about", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await chooseAsync(mainProcess, `${originOf(server)} Camera Allow`);
    await loadAsync(mainProcess, `${originOf(server)}/again`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("granted camera");
    await mainProcess.restartAsync();
    await waitForViewsAsync(mainProcess, server);
    await expect(mainProcess.window.locator("[data-fixture-content=pages-permission]")).toHaveAttribute("data-choices", `${originOf(server)} Camera Allow`);
    await loadAsync(mainProcess, `${originOf(server)}/`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("granted camera");
    await chooseAsync(mainProcess, `${originOf(server)} Camera Block`);
    await waitForPageAsync(mainProcess, `${originOf(server)}/`);
    await pressAsync(mainProcess, ask);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError");
    await expect(questions(mainProcess)).toHaveCount(0);
  });

  test("a page that uses the camera gets no local address in its connection candidates", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await chooseAsync(mainProcess, `${originOf(server)} Camera Allow`);

    expect(await readCameraRoutesAsync(mainProcess)).toBe("live");
  });

  test("neither a frame of the allowed site nor a page without a site of its own gets the camera", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server, "/framed");
    await chooseAsync(mainProcess, `${originOf(server)} Camera Allow`);

    await pressAsync(mainProcess, frameLeft + ask);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("|NotAllowedError");
    await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(1);
    await loadAsync(mainProcess, `${originOf(server)}/sandbox`);
    await pressAsync(mainProcess, look);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("denied SecurityError");
    await expect(questions(mainProcess)).toHaveCount(0);
  });

  test("a page reads the clipboard only after the person's press and yes, and never once an agent controls it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await mainProcess.application.evaluate(({ clipboard }, text) => clipboard.writeText(text), held);

    await pressAsync(mainProcess, read);
    await expect(questions(mainProcess)).toContainText("ClipboardRead");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError");
    await expect(questions(mainProcess)).toHaveCount(0);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: false });
    await pressAsync(mainProcess, read);
    await answerAsync(mainProcess, "ClipboardRead", "AllowOnce");

    await expect.poll(() => readGotAsync(mainProcess)).toBe(`NotAllowedError,read ${held}`);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.click", { view: 0, x: read, y: 15 });
    await expect.poll(() => readGotAsync(mainProcess)).toBe(`NotAllowedError,read ${held},NotAllowedError`);
    await expect(questions(mainProcess)).toHaveCount(0);
  });

  test("while an agent controls a page, it gets nothing, an earlier yes stays out of that page, and a page with the camera takes no agent", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await chooseAsync(mainProcess, `${originOf(server)} Camera Allow`);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });

    await pressAsync(mainProcess, ask);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError");
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    await expect(questions(mainProcess)).toHaveCount(0);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: false });
    await pressAsync(mainProcess, give);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError,gave up");
    await moveAsync(mainProcess, `${originOf(server)}/moved`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("gave up");
    await pressAsync(mainProcess, ask);
    await answerAsync(mainProcess, "Camera", "Allow");
    await expect.poll(() => readGotAsync(mainProcess)).toBe("gave up,camera");
    const refused = await PageBridgeFixture.answerAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
    expect(refused.hasField("payload")).toBe(false);
    await loadAsync(mainProcess, `${originOf(server)}/again`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("gave up");
    await enterAsync(mainProcess, `${originOf(server)}/typed`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("granted camera");
    await goBackAsync(mainProcess, `${originOf(server)}/again`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("gave up");
    await enterAsync(mainProcess, `${originOf(server)}/again`);
    await pressAsync(mainProcess, give);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("gave up");
    await loadAsync(mainProcess, `${originOf(server)}/last`);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });

    await pressAsync(mainProcess, ask);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("NotAllowedError");
  });

  test("the person hears of what they pressed for, but never of lasting storage, and only its console tells what a page asks for by itself or on an agent's click", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await listenAsync(mainProcess);

    await askInPageAsync(mainProcess, "void addEventListener('click', () => navigator.storage.persist().then(t => got.push(String(t))), { once: true })");
    await pressAsync(mainProcess, blank);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("false");
    await expect.poll(() => readConsoleAsync(mainProcess)).toEqual(["persistent-storage"]);
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    await askInPageAsync(mainProcess, "void addEventListener('click', () => Notification.requestPermission().then(t => got.push(t)), { once: true })");
    await pressAsync(mainProcess, blank);
    await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(1);
    await loadAsync(mainProcess, `${originOf(server)}/again`);
    expect(await askInPageAsync(mainProcess, "Notification.requestPermission()")).toBe("denied");
    await expect.poll(() => readConsoleAsync(mainProcess)).toEqual(["persistent-storage", "notifications"]);
    await askInPageAsync(mainProcess, "void addEventListener('click', () => navigator.wakeLock.request('screen').catch(t => got.push(t.name)), { once: true })");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.click", { view: 0, x: blank, y: 15 });
    await expect.poll(() => readConsoleAsync(mainProcess)).toEqual(["persistent-storage", "notifications", "screen-wake-lock"]);

    expect(await countRefusalsAsync(mainProcess)).toBe(1);
  });

  test("an engine's request for protected content asks the person, holds no device, and is refused for a frame and a blocked site", async ({ mainProcess, server }) => {
    await keepRequestHandlersAsync(mainProcess);
    await openAsync(mainProcess, server);

    const [first] = await Promise.all([requestProtectedContentAsync(mainProcess, true), answerAsync(mainProcess, "ProtectedContent", "Dismiss")]);
    expect(first).toBe(false);
    expect(await requestProtectedContentAsync(mainProcess, true)).toBe(false);
    await pressAsync(mainProcess, blank);
    const [second] = await Promise.all([requestProtectedContentAsync(mainProcess, true), answerAsync(mainProcess, "ProtectedContent", "AllowOnce")]);
    expect(second).toBe(true);
    expect(await requestProtectedContentAsync(mainProcess, false)).toBe(false);
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true })).not.toBeNull();
    expect(await requestProtectedContentAsync(mainProcess, true)).toBe(false);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: false });
    await chooseAsync(mainProcess, `${originOf(server)} ProtectedContent Block`);

    expect(await requestProtectedContentAsync(mainProcess, true)).toBe(false);
    await expect(questions(mainProcess)).toHaveCount(0);
  });

  test("a yes of the person doesn't stand above a no of macOS or Windows", async ({ mainProcess, server }) => {
    const hasSwitch = process.platform !== "linux";
    await openAsync(mainProcess, server, "/", false);

    await pressAsync(mainProcess, ask);
    await answerAsync(mainProcess, "Camera", "AllowOnce");

    await expect.poll(() => readGotAsync(mainProcess)).toBe(hasSwitch ? "NotAllowedError" : "camera");
    await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(hasSwitch ? 1 : 0);
  });
});
