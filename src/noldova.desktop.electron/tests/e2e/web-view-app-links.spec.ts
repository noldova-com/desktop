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

const mail = 50;
const meeting = 150;
const redirect = 250;
const missing = 350;
const settings = 450;
const write = 150;
const scripted = 250;
const kept = 350;
const blank = 450;
const frameLeft = 500;

const test = base.extend<{ server: Server }>({
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      if (request.url === "/join" || request.url === "/write")
        response.writeHead(302, { Location: request.url === "/join" ? "meetings:join?room=2" : "mailto:list@example.com" }).end();
      else
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(request.url === "/passing" ? passingPage : request.url === "/passed" ? passedPage : page(request.url === "/"));
    });
    server.listen(0);
    await once(server, "listening");
    await use(server);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});

function page(isWhole: boolean): string {
  const link = (left: number, label: string, address: string): string =>
    `<a style="position:absolute;left:${left}px;top:0;width:95px;height:30px;background:#ddd" href="${address}">${label}</a>`;
  const frame = isWhole ? `<iframe src="/frame" style="position:absolute;left:${frameLeft}px;top:0;width:200px;height:75px;border:0"></iframe>` : String.empty;
  return `<!doctype html><title>Links</title><body style="margin:0">
${link(0, "Mail", "mailto:ada@example.com")}${link(100, "Meeting", `meetings:join?room=${isWhole ? 1 : 3}`)}${link(200, "Redirect", "/join")}${link(300, "Missing", "unknown-app:open")}
${link(400, "Settings", "ms-settings:privacy")}${frame}</body>`;
}

const passingPage = `<!doctype html><title>Links</title><body style="margin:0">
<a style="position:absolute;left:0;top:0;width:95px;height:30px;background:#ddd" href="mailto:ada@example.com">Mail</a>
<a style="position:absolute;left:100px;top:0;width:95px;height:30px;background:#ddd" href="/write">Write</a>
<button style="position:absolute;left:200px;top:0;width:95px;height:30px" onclick="location.href = 'mailto:script@example.com'">Script</button>
<a style="position:absolute;left:300px;top:0;width:95px;height:30px;background:#ddd" href="mailto:frame@example.com" target="kept" onclick="document.title = 'Kept'">Kept</a>
<iframe name="kept" style="display:none"></iframe>
<iframe src="/passed" style="position:absolute;left:${frameLeft}px;top:0;width:200px;height:75px;border:0"></iframe>
<script>addEventListener("message", () => { location.href = "mailto:frame@example.com"; });</script></body>`;

const passedPage = `<!doctype html><title>Frame</title><body style="margin:0"><button style="width:190px;height:60px" onclick="parent.postMessage('go', '*')">Pass on</button></body>`;

function originOf(server: Server): string {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return `http://127.0.0.1:${address.port}`;
}

async function openAsync(mainProcess: MainProcessFixture, server: Server, path: string = "/"): Promise<void> {
  const window = mainProcess.window;
  await mainProcess.application.evaluate(({ app, nativeImage, shell }) => {
    const opened: string[] = [];
    globalThis.openedLinks = opened;
    shell.openExternal = (url: string): Promise<void> => {
      opened.push(url);
      return Promise.resolve();
    };
    globalThis.openedAppName = "example-app";
    app.getApplicationNameForProtocol = (url: string): string => url.startsWith("unknown-app:") ? "" : `${globalThis.openedAppName}.desktop`;
    app.getApplicationInfoForProtocol = url => Promise.resolve({ name: app.getApplicationNameForProtocol(url), path: `/apps/${globalThis.openedAppName}`, icon: nativeImage.createEmpty() });
  });
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
  await window.keyboard.press("Enter");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [originOf(server)]);
  expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${originOf(server)}${path}` })).toEqual({ kind: "Started", origin: null });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-address", `${originOf(server)}${path}`);
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Links");
  await expect.poll(() => mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree ?? []).map(t => t.executeJavaScript("document.readyState")));
    return all.length > 1 && all.every(t => t === "complete");
  })).toBe(true);
}

async function pressAsync(mainProcess: MainProcessFixture, x: number, address: string | null = null): Promise<void> {
  const box = await new ViewPressFixture(mainProcess).findBoxAsync(address);
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  await mainProcess.window.mouse.click(Math.round(box.x + x), Math.round(box.y + 15));
}

function runAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return first?.executeJavaScript(code);
  }, script);
}

async function drawAsync(mainProcess: MainProcessFixture, address: string): Promise<void> {
  await mainProcess.application.evaluate(({ webContents }, url) =>
    webContents.getAllWebContents().find(t => t.getURL() === url)?.executeJavaScript("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))"), address);
}

function questions(mainProcess: MainProcessFixture): Locator {
  return mainProcess.window.locator("[data-fixture-content=pages-app-question]");
}

function readOpenedAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
  return mainProcess.application.evaluate(() => globalThis.openedLinks ?? []);
}

async function countAsync(mainProcess: MainProcessFixture, kind: string): Promise<number> {
  const events = await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null);
  return Array.isArray(events) ? events.filter(t => String(t).endsWith(` ${kind}`)).length : 0;
}

test.describe("links that open an app", () => {
  test("a pressed mail link opens at once, another app's asks for the site each time, also after a redirect", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await pressAsync(mainProcess, mail);
    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com"]);
    await expect(questions(mainProcess)).toHaveCount(0);
    await pressAsync(mainProcess, meeting);
    await expect(questions(mainProcess)).toHaveAttribute("data-origin", originOf(server));
    await expect(questions(mainProcess)).toHaveAttribute("data-app", "example-app");
    await mainProcess.checkpointAsync("web-view-app-link-question");
    expect(await readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com"]);
    await questions(mainProcess).getByRole("button", { name: "Open", exact: true }).click();
    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com", "meetings:join?room=1"]);
    await pressAsync(mainProcess, redirect);
    await expect(questions(mainProcess)).toHaveAttribute("data-app", "example-app");
    expect(await readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com", "meetings:join?room=1"]);
    await questions(mainProcess).getByRole("button", { name: "Open", exact: true }).click();

    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com", "meetings:join?room=1", "meetings:join?room=2"]);
    await expect(questions(mainProcess)).toHaveCount(0);
    await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-address", `${originOf(server)}/`);
  });

  test("an answer opens no other app than the one the question named", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await pressAsync(mainProcess, meeting);
    await expect(questions(mainProcess)).toHaveAttribute("data-app", "example-app");
    await mainProcess.application.evaluate(() => {
      globalThis.openedAppName = "other-app";
    });

    await questions(mainProcess).getByRole("button", { name: "Open", exact: true }).click();

    await expect(questions(mainProcess)).toHaveAttribute("data-app", "other-app");
    expect(await readOpenedAsync(mainProcess)).toEqual([]);
    await mainProcess.checkpointAsync("web-view-app-link-other-app");
    await questions(mainProcess).getByRole("button", { name: "Open", exact: true }).click();
    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["meetings:join?room=1"]);
  });

  test("a mail link asks unless the person pressed that very link in the page", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server, "/passing");
    for (const place of [frameLeft + mail, write, scripted]) {
      await pressAsync(mainProcess, place);
      await expect(questions(mainProcess)).toHaveAttribute("data-origin", originOf(server));
      await questions(mainProcess).getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(questions(mainProcess)).toHaveCount(0);
    }
    expect(await readOpenedAsync(mainProcess)).toEqual([]);

    await pressAsync(mainProcess, mail);
    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com"]);
    await pressAsync(mainProcess, frameLeft + mail);

    await expect(questions(mainProcess)).toHaveAttribute("data-origin", originOf(server));
    expect(await readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com"]);
    await questions(mainProcess).getByRole("button", { name: "Cancel", exact: true }).click();
    await pressAsync(mainProcess, kept);
    await expect.poll(() => runAsync(mainProcess, "document.title")).toBe("Kept");
    await pressAsync(mainProcess, frameLeft + mail);

    await expect(questions(mainProcess)).toHaveAttribute("data-origin", originOf(server));
    expect(await readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com"]);
    await questions(mainProcess).getByRole("button", { name: "Cancel", exact: true }).click();
    await pressAsync(mainProcess, blank);
    await runAsync(mainProcess, "document.querySelector('a').focus()");
    await mainProcess.application.evaluate(({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      for (const type of ["keyDown", "keyUp"] as const)
        first?.sendInputEvent({ type, keyCode: "Enter" });
    });
    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["mailto:ada@example.com", "mailto:ada@example.com"]);
    await expect(questions(mainProcess)).toHaveCount(0);
    await mainProcess.checkpointAsync("web-view-app-link-frame-press");
  });

  test("two pages that ask at the same time each get their own answer", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    const window = mainProcess.window;
    const second = window.locator("[data-fixture-content=pages-view-1]");
    const views = [String(await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view")), String(await second.getAttribute("data-view"))];
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 1, url: `${originOf(server)}/second` });
    await expect(second).toHaveText("Links");
    await pressAsync(mainProcess, meeting);
    await expect(questions(mainProcess)).toHaveAttribute("data-view", String(views[0]));

    await window.locator("[data-fixture-button=pages-show-second]").click();
    await expect(second).toBeVisible();
    await drawAsync(mainProcess, `${originOf(server)}/second`);
    await pressAsync(mainProcess, meeting, `${originOf(server)}/second`);
    await expect(questions(mainProcess)).toHaveCount(2);
    await window.locator(`[data-fixture-content=pages-app-question][data-view="${views[1]}"]`).getByRole("button", { name: "Cancel", exact: true }).click();
    const answers = window.locator("[data-fixture-content=pages-content]");
    await expect(answers).toHaveAttribute("data-app-answers", `${views[1]} cancel true `);
    await expect(questions(mainProcess)).toHaveCount(1);
    await expect(questions(mainProcess)).toHaveAttribute("data-view", String(views[0]));
    expect(await readOpenedAsync(mainProcess)).toEqual([]);
    await questions(mainProcess).getByRole("button", { name: "Open", exact: true }).click();

    await expect.poll(() => readOpenedAsync(mainProcess)).toEqual(["meetings:join?room=1"]);
    await expect(answers).toHaveAttribute("data-app-answers", `${views[1]} cancel true ${views[0]} open true `);
    await expect(questions(mainProcess)).toHaveCount(0);
    await mainProcess.checkpointAsync("web-view-app-link-two-views");
  });

  test("a link without an app says so, and a refused kind, a frame's link and an agent's click open nothing and ask nothing", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await pressAsync(mainProcess, missing);
    await expect.poll(() => countAsync(mainProcess, "RequestRefused")).toBe(1);
    await pressAsync(mainProcess, settings);
    await expect.poll(() => countAsync(mainProcess, "NavigationRefused")).toBe(1);
    await pressAsync(mainProcess, frameLeft + mail);
    await expect.poll(() => countAsync(mainProcess, "FrameNavigationRefused")).toBe(1);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.click", { view: 0, x: mail, y: 15 });
    await expect.poll(() => countAsync(mainProcess, "NavigationRefused")).toBe(2);

    expect(await readOpenedAsync(mainProcess)).toEqual([]);
    await expect(questions(mainProcess)).toHaveCount(0);
    await mainProcess.checkpointAsync("web-view-app-links-refused");
  });
});
