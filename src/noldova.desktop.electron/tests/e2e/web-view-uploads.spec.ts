/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { once } from "node:events";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import type { JSHandle } from "@playwright/test";
import "@noldova/context.core";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

const host = "127.0.0.1";
const single = 50;
const several = 150;
const folder = 250;
const frameLeft = 400;
const sandboxLeft = 150;
const given = "{\"origin\":\"http://127.0.0.1\"}";

const test = base.extend<{ folder: string; server: Server }>({
  mainProcessArguments: async ({}, use) => {
    await BuildVariantFixture.changeDeclarationsAsync(t => t.replace(/"webViews":\s*\{/, "$&\"fileUploads\": true,"));
    await use([]);
  },
  folder: async ({}, use) => {
    const root = await mkdtemp(path.join(tmpdir(), "web-view-uploads-"));
    await mkdir(path.join(root, "Trip", "Day 1"), { recursive: true });
    await writeFile(path.join(root, "one.txt"), "one");
    await writeFile(path.join(root, "two.txt"), "two");
    await writeFile(path.join(root, "Trip", "plan.txt"), "plan");
    await writeFile(path.join(root, "Trip", "Day 1", "map.txt"), "map");
    await use(root);
    await rm(root, { recursive: true, force: true });
  },
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      const held = request.url === "/framed" ? "files" : "holder";
      const frame = request.url === "/files" ? String.empty
        : `<iframe src="http://localhost:${request.socket.localPort}/${held}" style="position:absolute;left:${frameLeft}px;top:0;width:350px;height:75px;border:0"></iframe>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(request.url === "/holder" ? holder() : page(frame));
    });
    server.listen(0);
    await once(server, "listening");
    await use(server);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});

function page(frame: string): string {
  return `<!doctype html><title>Loading</title><body style="margin:0">
<input type="file" accept=".txt,image/*" style="position:absolute;left:0;top:0;width:95px;height:30px">
<input type="file" multiple style="position:absolute;left:100px;top:0;width:95px;height:30px">
<input type="file" webkitdirectory style="position:absolute;left:200px;top:0;width:95px;height:30px">${frame}
<script>
  globalThis.got = [];
  for (const type of ["change", "cancel"])
    document.addEventListener(type, async event => {
      const files = await Promise.all([...event.target.files].map(async t => (t.webkitRelativePath || t.name) + "=" + await t.text()));
      got.push(type + " " + files.sort().join(","));
    });
  document.addEventListener("dragover", event => event.preventDefault());
  document.addEventListener("drop", event => { event.preventDefault(); got.push("drop " + [...event.dataTransfer.files].map(t => t.name).join(",")); });
  new PerformanceObserver((list, observer) => { if (list.getEntriesByName("first-contentful-paint").length > 0) { observer.disconnect(); document.title = "Files"; } }).observe({ type: "paint", buffered: true });
</script></body>`;
}

function holder(): string {
  const field = `<input type="file" webkitdirectory style="position:absolute;left:0;top:0;width:95px;height:30px"><script>globalThis.got = []; document.addEventListener("cancel", () => got.push("cancel"));</script>`;
  const frame = (left: number, sandbox: string): string => `<iframe ${sandbox} srcdoc='${field}' style="position:absolute;left:${left}px;top:0;width:145px;height:75px;border:0"></iframe>`;
  return `<!doctype html><body style="margin:0">${frame(0, String.empty)}${frame(sandboxLeft, "sandbox=\"allow-scripts\"")}</body>`;
}

async function openAsync(mainProcess: MainProcessFixture, server: Server, route: string = "framed", got: string = "|"): Promise<void> {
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
  expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/${route}` })).toEqual({ kind: "Started", origin: null });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Files");
  await expect.poll(() => readGotAsync(mainProcess)).toBe(got);
  await expect.poll(() => areFieldsPaintedAsync(mainProcess), { message: "A frame's button was never painted, so a press could miss it." }).toBe(true);
}

function answerAsync(mainProcess: MainProcessFixture, filePaths: readonly string[], response: number = 1): Promise<void> {
  return mainProcess.application.evaluate(({ dialog }, [paths, answer]) => {
    const asked: string[] = [];
    Reflect.set(globalThis, "askedFor", asked);
    Reflect.set(dialog, "showOpenDialog", async (_window: unknown, options: unknown) => {
      asked.push(JSON.stringify(options));
      return { canceled: paths.length === 0, filePaths: [...paths] };
    });
    Reflect.set(dialog, "showMessageBox", async (_window: unknown, options: Electron.MessageBoxOptions) => {
      asked.push(options.message);
      return { response: answer, checkboxChecked: false };
    });
  }, [filePaths, response] as const);
}

function answerOnceAskedTwiceAsync(mainProcess: MainProcessFixture, filePath: string): Promise<void> {
  return mainProcess.application.evaluate(({ dialog, webContents }, chosen) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const asked: string[] = [];
    Reflect.set(globalThis, "askedFor", asked);
    const twice = new Promise<void>(resolve => {
      let choosers = 0;
      first?.debugger.on("message", (_event, method) => {
        choosers += method === "Page.fileChooserOpened" ? 1 : 0;
        if (choosers === 2)
          resolve();
      });
    });
    Reflect.set(dialog, "showOpenDialog", async (_window: unknown, options: unknown) => {
      asked.push(JSON.stringify(options));
      await twice;
      return { canceled: false, filePaths: [chosen] };
    });
  }, filePath);
}

function readAskedAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
  return mainProcess.application.evaluate(() => Reflect.get(globalThis, "askedFor"));
}

function readGotAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript("globalThis.got?.join(\";\") ?? \"none\"")));
    return all.join("|");
  });
}

function areFieldsPaintedAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const all = await Promise.all((first?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t =>
      t.executeJavaScript("document.querySelector(\"input\") === null || performance.getEntriesByName(\"first-contentful-paint\").length > 0")));
    return all.length > 0 && all.every(t => t === true);
  });
}

async function countRefusalsAsync(mainProcess: MainProcessFixture): Promise<number> {
  const events = await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null);
  return Array.isArray(events) ? events.filter(t => String(t).endsWith(" RequestRefused")).length : 0;
}

function keepEventsAsync(mainProcess: MainProcessFixture): Promise<JSHandle<string[]>> {
  return mainProcess.window.evaluateHandle(() => {
    const kept: string[] = [];
    globalThis.desktop?.onWebViewEvent(t => {
      kept.push(JSON.stringify(t));
    });
    return kept;
  });
}

async function readGivenAsync(events: JSHandle<string[]>): Promise<readonly string[]> {
  return (await events.jsonValue()).map(t => JSON.parse(t)).filter(t => t.kind === "FilesGiven").map(t => JSON.stringify(t.details).replace(/:\d+"/, "\""));
}

async function placeAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<readonly [number, number]> {
  const box = await new ViewPressFixture(mainProcess).findBoxAsync(null);
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  return [Math.round(box.x + x), Math.round(box.y + y)];
}

async function pressAsync(mainProcess: MainProcessFixture, x: number): Promise<void> {
  const [left, top] = await placeAsync(mainProcess, x, 15);
  await mainProcess.window.mouse.click(left, top);
}

async function dropAsync(mainProcess: MainProcessFixture, dropped: string): Promise<void> {
  const place = await placeAsync(mainProcess, 300, 60);
  await mainProcess.application.evaluate(async ({ webContents }, [left, top, file]) => {
    const window = webContents.getAllWebContents().find(t => t.getType() === "webview")?.hostWebContents;
    window?.debugger.attach("1.3");
    for (const type of ["dragEnter", "dragOver", "drop"])
      await window?.debugger.sendCommand("Input.dispatchDragEvent", { type, x: left, y: top, data: { items: [], files: [file], dragOperationsMask: 1 } });
    window?.debugger.detach();
  }, [...place, dropped] as const);
}

test.describe("files a person gives a page of a module that takes them", () => {
  test("a page gets the files the person chose, also in another site's frame, and learns of a cancel", async ({ mainProcess, folder: root, server }) => {
    await openAsync(mainProcess, server);
    const events = await keepEventsAsync(mainProcess);
    const one = path.join(root, "one.txt");
    const two = path.join(root, "two.txt");

    await answerAsync(mainProcess, [one]);
    await pressAsync(mainProcess, single);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("change one.txt=one|");
    const [asked] = await readAskedAsync(mainProcess);
    expect(asked).toContain("{\"properties\":[\"openFile\"],\"filters\":[{\"name\":\"Files this page accepts\",\"extensions\":[\"txt\",\"jpg\"");
    await answerAsync(mainProcess, [one, two]);
    await pressAsync(mainProcess, several);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("change one.txt=one;change one.txt=one,two.txt=two|");
    expect(await readAskedAsync(mainProcess)).toEqual(["{\"properties\":[\"openFile\",\"multiSelections\"]}"]);
    await answerAsync(mainProcess, [two]);
    await pressAsync(mainProcess, frameLeft + single);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("change one.txt=one;change one.txt=one,two.txt=two|change two.txt=two");
    await answerAsync(mainProcess, []);
    await pressAsync(mainProcess, single);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("change one.txt=one;change one.txt=one,two.txt=two;cancel one.txt=one|change two.txt=two");
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    expect(await readGivenAsync(events)).toEqual([given, given, given]);
    expect(JSON.stringify(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null))).not.toContain("FilesGiven");
    await mainProcess.checkpointAsync("web-view-uploads");
  });

  test("a double click on a page's button opens one window for choosing files, and refuses nothing", async ({ mainProcess, folder: root, server }) => {
    await openAsync(mainProcess, server);
    const events = await keepEventsAsync(mainProcess);
    await answerOnceAskedTwiceAsync(mainProcess, path.join(root, "one.txt"));

    const [x, y] = await placeAsync(mainProcess, single, 15);
    await mainProcess.window.mouse.dblclick(x, y);

    await expect.poll(() => readGotAsync(mainProcess)).toBe("change one.txt=one|");
    expect(await readAskedAsync(mainProcess)).toHaveLength(1);
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    await expect.poll(() => readGivenAsync(events)).toEqual([given]);
  });

  test("a page gets a folder's files only after the person's yes, and none of a folder with a link out of it", async ({ mainProcess, folder: root, server }) => {
    await openAsync(mainProcess, server);
    const events = await keepEventsAsync(mainProcess);
    const trip = path.join(root, "Trip");

    await answerAsync(mainProcess, [trip]);
    await pressAsync(mainProcess, folder);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("cancel |");
    expect(await readAskedAsync(mainProcess)).toEqual(["{\"properties\":[\"openDirectory\"]}", expect.stringMatching(/^Upload all files in “Trip” to 127\.0\.0\.1:\d+\?$/)]);
    await answerAsync(mainProcess, [trip], 0);
    await pressAsync(mainProcess, folder);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("cancel ;change Trip/Day 1/map.txt=map,Trip/plan.txt=plan|");
    await mkdir(path.join(root, "Other"));
    await symlink(path.join(root, "Other"), path.join(trip, "Out"), "junction");
    await answerAsync(mainProcess, [trip], 0);
    await pressAsync(mainProcess, folder);

    await expect.poll(async () => (await readGotAsync(mainProcess)).split(";").length).toBe(3);
    expect(await readGivenAsync(events)).toEqual([given]);
    expect(await readAskedAsync(mainProcess)).toEqual(["{\"properties\":[\"openDirectory\"]}", "“Trip” can’t be uploaded"]);
  });

  test("the question names the site of a frame without an address, and a frame without a site gets no folder", async ({ mainProcess, folder: root, server }) => {
    await openAsync(mainProcess, server, "nested", "|none||");
    await answerAsync(mainProcess, [path.join(root, "Trip")]);

    await pressAsync(mainProcess, frameLeft + single);
    await expect.poll(() => readAskedAsync(mainProcess)).toEqual(["{\"properties\":[\"openDirectory\"]}", expect.stringMatching(/^Upload all files in “Trip” to localhost:\d+\?$/)]);
    await expect.poll(() => readGotAsync(mainProcess)).toBe("|none|cancel|");
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    await answerAsync(mainProcess, [path.join(root, "Trip")]);
    const events = await keepEventsAsync(mainProcess);
    await pressAsync(mainProcess, frameLeft + sandboxLeft + single);

    await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(1);
    await expect.poll(async () => (await events.jsonValue()).filter(t => t.includes("\"folderWithoutSite\"")).length).toBe(1);
    expect(await readAskedAsync(mainProcess)).toEqual([]);
  });

  test("a page's script and an agent's click open no chooser, and an agent's page takes no dropped file", async ({ mainProcess, folder: root, server }) => {
    await openAsync(mainProcess, server);
    const events = await keepEventsAsync(mainProcess);
    await answerAsync(mainProcess, [path.join(root, "one.txt")]);

    await mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]
      ?.executeJavaScript("document.querySelector('input').click()", true));
    await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(1);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.click", { view: 0, x: single, y: 15 });
    await expect.poll(() => countRefusalsAsync(mainProcess)).toBeGreaterThan(1);
    const before = await countRefusalsAsync(mainProcess);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
    await dropAsync(mainProcess, path.join(root, "one.txt"));
    await expect.poll(() => countRefusalsAsync(mainProcess)).toBeGreaterThan(before);
    expect(await readGotAsync(mainProcess)).toBe("|");
    expect(await readGivenAsync(events)).toEqual([]);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: false });
    await dropAsync(mainProcess, path.join(root, "one.txt"));

    await expect.poll(() => readGotAsync(mainProcess)).toBe("drop one.txt|");
    expect(await readAskedAsync(mainProcess)).toEqual([]);
  });

  test("a page gets a dropped file and no dropped folder", async ({ mainProcess, folder: root, server }) => {
    await openAsync(mainProcess, server);
    const events = await keepEventsAsync(mainProcess);

    await dropAsync(mainProcess, path.join(root, "one.txt"));
    await expect.poll(() => readGotAsync(mainProcess)).toBe("drop one.txt|");
    expect(await countRefusalsAsync(mainProcess)).toBe(0);
    await dropAsync(mainProcess, path.join(root, "Trip"));

    await expect.poll(() => countRefusalsAsync(mainProcess)).toBe(1);
    expect(await readGotAsync(mainProcess)).toBe("drop one.txt|");
    expect(await readGivenAsync(events)).toEqual([given]);
  });
});
