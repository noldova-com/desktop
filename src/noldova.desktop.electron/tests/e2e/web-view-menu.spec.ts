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
import { JsonReader } from "@noldova/context.json";
import type { JSHandle, Page } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

const host = "127.0.0.1";
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const menuPage = "<!doctype html><title>Menus</title><body style=\"margin:0\">"
  + "<a href=\"/next\" style=\"position:absolute;left:0;top:0;width:90px;height:24px;font-size:16px\">Next page</a>"
  + "<img src=\"/dot.png\" style=\"position:absolute;left:0;top:26px;width:60px;height:50px\">"
  + "<input id=\"field\" value=\"size\" style=\"position:absolute;left:150px;top:0;width:100px;height:24px;box-sizing:border-box;font-size:14px\">"
  + "<iframe src=\"/player\" style=\"position:absolute;left:70px;top:26px;width:260px;height:50px;border:0\"></iframe>"
  + "<iframe id=\"other\" src=\"/empty\" style=\"position:absolute;left:0;top:200px;width:60px;height:40px;border:0\"></iframe>"
  + "<p id=\"own\" style=\"position:absolute;left:100px;top:0;width:40px;height:24px;margin:0\""
  + " oncontextmenu=\"event.preventDefault(); globalThis.owned = true\">Own</p></body>";
const playerPage = "<!doctype html><title>Player</title><body style=\"margin:0\">"
  + "<audio src=\"/tone.wav\" controls preload=\"auto\" style=\"width:250px;height:50px\"></audio></body>";

let server: Server;

function tone(): Buffer {
  const samples = 8000 * 30;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(36 + samples, 4);
  header.write("WAVEfmt ", 8, "latin1");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(8000, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36, "latin1");
  header.writeUInt32LE(samples, 40);
  return Buffer.concat([header, Buffer.alloc(samples, 128)]);
}

async function openPageAsync(mainProcess: MainProcessFixture): Promise<string> {
  const window = mainProcess.window;
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The test server is not listening on a port.");
  const origin = `http://${host}:${address.port}`;
  const view = window.locator("[data-fixture-content=pages-view-0]");
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await window.keyboard.press("Enter");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin]);
  await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/menus` });
  await expect(view).toHaveText("Menus");
  const loaded = "document.querySelector(\"iframe\").contentDocument.querySelector(\"audio\")?.readyState ?? 0";
  await expect.poll(() => readAsync(mainProcess, loaded)).toBeGreaterThan(0);
  return await view.getAttribute("data-view") ?? String.empty;
}

function readAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return first === undefined ? null : first.executeJavaScript(code);
  }, script);
}

function pressAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, point) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      throw new Error("The window has no web view.");
    first.focus();
    for (const type of ["mouseDown", "mouseUp"] as const)
      first.sendInputEvent({ type, x: point.x, y: point.y, button: "right", clickCount: 1 });
  }, { x, y });
}

function listenAsync(window: Page): Promise<JSHandle<unknown[]>> {
  return window.evaluateHandle(() => {
    const events: unknown[] = [];
    globalThis.desktop?.onWebViewEvent(t => {
      events.push(t);
    });
    return events;
  });
}

async function readMenusAsync(events: JSHandle<unknown[]>): Promise<JsonReader[]> {
  const kept = (await events.jsonValue()).map(t => JsonReader.fromValue(t));
  return kept.filter(t => t.readString("kind") === "ContextMenu").map(t => t.readObject("details").readObject("menu"));
}

async function askAsync(mainProcess: MainProcessFixture, events: JSHandle<unknown[]>, x: number, y: number): Promise<JsonReader> {
  const count = (await readMenusAsync(events)).length;
  await pressAsync(mainProcess, x, y);
  await expect.poll(async () => (await readMenusAsync(events)).length).toBe(count + 1);
  const menu = (await readMenusAsync(events)).at(-1);
  if (Object.isUndefined(menu))
    throw new Error("The view sent no menu.");
  const edge = await mainProcess.window.evaluate(() => {
    const box = document.querySelector("webview")?.getBoundingClientRect();
    return { x: box?.x ?? Number.NaN, y: box?.y ?? Number.NaN };
  });
  expect(Math.abs(menu.readInteger("x") - edge.x - x)).toBeLessThanOrEqual(1);
  expect(Math.abs(menu.readInteger("y") - edge.y - y)).toBeLessThanOrEqual(1);
  return menu;
}

function actAsync(window: Page, view: string, action: string): Promise<boolean> {
  return PageBridgeFixture.evaluateAsync(window, (t, [id, name]) => t.actOnWebViewMenu("pages", id, name), [view, action] as const);
}

test.describe("web view menus", () => {
  test.beforeEach(async () => {
    const pages = new Map([["/menus", menuPage], ["/player", playerPage], ["/empty", "<!doctype html><title>Empty</title>"]]);
    const sound = tone();
    server = createServer((request, response) => {
      const page = pages.get(request.url ?? String.empty);
      if (!Object.isUndefined(page))
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
      else if (request.url === "/dot.png")
        response.writeHead(200, { "Content-Type": "image/png" }).end(image);
      else if (request.url === "/tone.wav")
        response.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": sound.length }).end(sound);
      else
        response.writeHead(404).end();
    });
    server.listen(0, host);
    await once(server, "listening");
  });

  test.afterEach(async ({ mainProcess }) => {
    mainProcess.acceptFailures(/^main: ALSA lib /u);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });

  test("a right click tells the window what is there, its actions run on that page, and a page's own menu sends none", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const view = await openPageAsync(mainProcess);
    const events = await listenAsync(window);
    const readField = (): Promise<unknown> => readAsync(mainProcess, "document.getElementById(\"field\").value");

    const link = await askAsync(mainProcess, events, 20, 10);
    expect(link.readString("link")).toMatch(/\/next$/u);
    expect(link.readString("linkText")).toBe("Next page");
    expect(link.readBoolean("isEditable")).toBe(false);
    expect(link.readStringArray("actions")).not.toContain("Inspect");
    expect(await actAsync(window, view, "Inspect")).toBe(false);

    const picture = await askAsync(mainProcess, events, 30, 50);
    expect([picture.readString("media"), picture.readStringArray("actions").includes("CopyImage")]).toEqual(["Image", true]);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.clear());
    expect(await actAsync(window, view, "CopyImage")).toBe(true);
    await expect.poll(() => mainProcess.application.evaluate(async ({ clipboard }) =>
      (await clipboard.read()).some(t => t.types.includes("image/png")))).toBe(true);

    await pressAsync(mainProcess, 115, 10);
    await expect.poll(() => readAsync(mainProcess, "globalThis.owned === true")).toBe(true);

    expect((await askAsync(mainProcess, events, 162, 12)).readBoolean("isEditable")).toBe(true);
    expect(await actAsync(window, view, "SelectAll")).toBe(true);
    const length = "document.getElementById(\"field\").selectionEnd - document.getElementById(\"field\").selectionStart";
    await expect.poll(() => readAsync(mainProcess, length)).toBe(4);
    const selected = await askAsync(mainProcess, events, 162, 12);
    expect(selected.readString("selection")).toBe("size");
    expect(await actAsync(window, view, "Cut")).toBe(true);
    await expect.poll(readField).toBe(String.empty);
    expect((await askAsync(mainProcess, events, 162, 12)).readStringArray("actions")).toContain("Paste");
    expect(await actAsync(window, view, "Paste")).toBe(true);
    await expect.poll(readField).toBe("size");
    expect(await readMenusAsync(events)).toHaveLength(5);
  });

  test("a menu on a password field tells neither its text nor its spelling", async ({ mainProcess }) => {
    await openPageAsync(mainProcess);
    const events = await listenAsync(mainProcess.window);
    const typed = "wrold dummy";
    const fill = `const field = document.getElementById("field"); field.value = ${JSON.stringify(typed)}; field.focus(); field.select()`;

    await readAsync(mainProcess, `(() => { ${fill}; })()`);
    const plain = await askAsync(mainProcess, events, 162, 12);
    await readAsync(mainProcess, `(() => { document.getElementById("field").type = "password"; ${fill}; })()`);
    const secret = await askAsync(mainProcess, events, 162, 12);
    const beside = await askAsync(mainProcess, events, 30, 50);

    expect([plain.readString("selection"), plain.readBoolean("isEditable")]).toEqual([typed, true]);
    expect(secret.toJson()).toMatchObject({ isEditable: true, selection: "", linkText: "", suggestions: [] });
    expect(secret.toJson()).not.toHaveProperty("word");
    expect(JSON.stringify(secret.toJson())).not.toMatch(/wrold|dummy/u);
    expect([beside.readString("media"), beside.readString("selection")]).toEqual(["Image", ""]);
  });

  test("a menu ends when its frame loads again, is replaced or navigates within itself, and not when another frame navigates", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const view = await openPageAsync(mainProcess);
    const events = await listenAsync(window);
    const player = "document.querySelector(\"iframe\").contentWindow";
    const other = "document.getElementById(\"other\").contentWindow";
    const isReady = (frame: string): Promise<unknown> =>
      readAsync(mainProcess, `${frame}.isOld !== true && ${frame}.location.href !== "about:blank" && ${frame}.document.readyState === "complete"`
        + ` && (${frame}.document.querySelector("audio")?.readyState ?? 1) > 0`);

    for (const [frame, change, isKept] of [
      [player, `${player}.location.reload()`, false],
      [player, "const old = document.querySelector(\"iframe\"); const next = old.cloneNode(); old.replaceWith(next)", false],
      [player, `${player}.history.pushState(null, "", "#next"); ${player}.isOld = false`, false],
      [other, `${other}.location.reload()`, true],
      [other, `${other}.location.href = "/player"`, true]
    ] as const) {
      const menu = await askAsync(mainProcess, events, 170, 51);
      expect(menu.readStringArray("actions")).toContain("MuteMedia");
      await readAsync(mainProcess, `(() => { ${frame}.isOld = true; ${change}; })()`);
      await expect.poll(() => isReady(frame)).toBe(true);

      expect([change, await actAsync(window, view, "MuteMedia")]).toEqual([change, isKept]);

      expect(await readAsync(mainProcess, `${player}.document.querySelector("audio").muted`)).toBe(isKept);
      await readAsync(mainProcess, `${player}.document.querySelector("audio").muted = false`);
    }
  });

  test("a menu on a sound in a frame of the same origin plays, mutes and loops it in a zoomed page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const view = await openPageAsync(mainProcess);
    const events = await listenAsync(window);
    await PageBridgeFixture.evaluateAsync(window, (t, id) => t.zoomWebView("pages", id, 1.25), view);
    await expect.poll(() => readAsync(mainProcess, "devicePixelRatio")).toBeGreaterThan(1.2);
    const readPlayer = (name: string): Promise<unknown> =>
      readAsync(mainProcess, `document.querySelector("iframe").contentDocument.querySelector("audio").${name}`);

    for (const [action, opposite, property, value] of [
      ["LoopMedia", "StopLoopingMedia", "loop", true], ["StopLoopingMedia", "LoopMedia", "loop", false],
      ["MuteMedia", "UnmuteMedia", "muted", true], ["UnmuteMedia", "MuteMedia", "muted", false],
      ["PlayMedia", "PauseMedia", "paused", false], ["PauseMedia", "PlayMedia", "paused", true]
    ] as const) {
      const menu = await askAsync(mainProcess, events, 200, 56);
      const actions = menu.readStringArray("actions");
      expect([menu.readString("media"), actions.includes(action), actions.includes(opposite)]).toEqual(["Audio", true, false]);
      expect(menu.readString("frame")).toMatch(/\/player$/u);

      expect(await actAsync(window, view, action)).toBe(true);

      await expect.poll(() => readPlayer(property)).toBe(value);
    }
  });
});
