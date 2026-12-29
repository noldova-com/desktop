/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { promisify } from "node:util";

import "@noldova/context.core";
import type { Locator, Page } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { LiveFolderFixture } from "./fixtures/live-folder.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

const host = "127.0.0.1";
const half = 262_144;
const body = Buffer.from(Array.from({ length: half * 2 }, (_, index) => index % 251));
const engineFilePattern = process.platform === "win32" ? /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/u : /^\.[A-Za-z0-9.-]+\.[A-Za-z0-9]{6}$/u;

function saveInPage(): void {
  document.getElementById("save")?.addEventListener("click", () => {
    if ("showSaveFilePicker" in globalThis)
      return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["edited"]));
    link.download = "report.txt";
    link.click();
  });
}

const linksPage = "<!doctype html><title>Files</title><a id=\"report\" href=\"/report.txt\" download>Report</a>"
  + "<a id=\"slow\" href=\"/slow.bin\" download>Slow</a><button id=\"save\">Save</button><script>(" + saveInPage.toString() + ")();</script>";

let server: Server;
let ranges: string[];
let held: ServerResponse[];
let folder: string;
let origin: string;

function answerSlow(range: string | undefined, response: ServerResponse): void {
  ranges.push(range ?? "whole");
  const start = Number(/^bytes=(\d+)-/u.exec(range ?? String.empty)?.[1] ?? 0);
  const headers = { "Content-Type": "application/octet-stream", "Accept-Ranges": "bytes", ETag: "\"slow-1\"", "Content-Length": body.length - start };
  if (start > 0) {
    response.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${body.length - 1}/${body.length}` }).end(body.subarray(start));
    return;
  }
  response.writeHead(200, headers).write(body.subarray(0, half));
  held.push(response);
}

function download(window: Page, id: string): Locator {
  return window.locator(`[data-fixture-content=pages-download-${id}]`);
}

function press(window: Page, id: string, name: string): Promise<void> {
  return download(window, id).getByRole("button", { name, exact: true, includeHidden: true }).dispatchEvent("click");
}

async function openPageAsync(mainProcess: MainProcessFixture, command: string): Promise<void> {
  const window = mainProcess.window;
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The test server is not listening on a port.");
  origin = `http://${host}:${address.port}`;
  await mainProcess.application.evaluate(({ app }, downloads) => app.setPath("downloads", downloads), folder);
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, command);
  await window.keyboard.press("Enter");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin]);
  await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/files` });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Files");
}

function followAsync(mainProcess: MainProcessFixture, id: string): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, link) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      throw new Error("The window has no web view.");
    await first.executeJavaScript(`document.getElementById(${JSON.stringify(link)}).click()`);
  }, id);
}

async function startSlowAsync(mainProcess: MainProcessFixture): Promise<void> {
  await followAsync(mainProcess, "slow");
  await expect(download(mainProcess.window, "1")).toHaveAttribute("data-state", "Progressing");
  await expect.poll(() => held.length).toBe(1);
  await expect.poll(async () => (await readdir(folder)).map(t => t.startsWith(".download-"))).toEqual([true]);
}

async function breakAsync(response: ServerResponse | undefined): Promise<void> {
  if (response === undefined)
    throw new Error("The server holds no such download.");
  const isClosed = once(response, "close");
  response.socket?.resetAndDestroy();
  await isClosed;
}

function permitAsync(window: Page, permit: string): Promise<unknown> {
  return PageBridgeFixture.payloadAsync(window, "pages.permit", { view: 0, permit });
}

async function goToAsync(window: Page, route: string): Promise<void> {
  const field = window.locator("[data-fixture-content=pages-address]");
  await field.fill(`${origin}${route}`);
  await field.dispatchEvent("change");
}

async function readNamesAsync(): Promise<readonly string[]> {
  return (await new LiveFolderFixture().filesAsync(folder)).map(t => path.basename(t)).sort();
}

async function locateEngineFolderAsync(mainProcess: MainProcessFixture): Promise<string> {
  return path.join(await mainProcess.application.evaluate(({ app }) => app.getPath("sessionData")), "downloads");
}

async function runSystemAsync(program: string, args: readonly string[]): Promise<string> {
  return (await promisify(execFile)(path.join(process.env["SystemRoot"] ?? String.empty, "System32", program), [...args])).stdout;
}

async function readAccessAsync(target: string, root: string): Promise<string> {
  const saved = path.join(root, "access.txt");
  await runSystemAsync("icacls.exe", [target, "/save", saved]);
  return readFile(saved, "utf16le");
}

async function readAccessListAsync(target: string): Promise<string> {
  return (await promisify(execFile)("/bin/ls", ["-led", target])).stdout;
}

async function openToGuestsAsync(engine: string, root: string): Promise<void> {
  if (process.platform === "darwin") {
    await mkdir(path.dirname(engine), { recursive: true });
    await promisify(execFile)("/bin/chmod", ["+a", "group:everyone allow list,search,file_inherit,directory_inherit", path.dirname(engine)]);
    await mkdir(engine);
    expect(await readAccessListAsync(engine)).toContain("group:everyone inherited allow");
  }
  if (process.platform !== "win32")
    return;
  await mkdir(engine, { recursive: true });
  await runSystemAsync("icacls.exe", [path.dirname(engine), "/grant", "*S-1-5-32-546:(OI)(CI)(RX)"]);
  expect(await readAccessAsync(engine, root)).toContain(";BG)");
}

async function expectAccessOfFolderAsync(file: string, root: string): Promise<void> {
  if (process.platform !== "win32")
    return;
  const beside = path.join(path.dirname(file), "beside.txt");
  await writeFile(beside, "beside");
  const [actual, expected] = [await readAccessAsync(file, root), await readAccessAsync(beside, root)].map(t => t.match(/\([^)]*\)/gu));
  await rm(beside);
  expect(actual).not.toBeNull();
  expect(actual).toEqual(expected);
}

async function expectPrivateAsync(engine: string, root: string): Promise<void> {
  if (process.platform !== "win32") {
    expect((await stat(engine)).mode & 0o777).toBe(0o700);
    if (process.platform === "darwin")
      expect(await readAccessListAsync(engine)).not.toContain(" allow ");
    return;
  }
  const access = await readAccessAsync(engine, root);
  const person = /S-1-[0-9-]+/u.exec(await runSystemAsync("whoami.exe", ["/user", "/fo", "csv", "/nh"]))?.[0] ?? String.empty;
  const administrator = (await runSystemAsync("WindowsPowerShell\\v1.0\\powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "[System.Security.AccessControl.RawSecurityDescriptor]::new('O:LA').Owner.Value"])).trim();
  const allowed = [...access.matchAll(/\(A;[^)]*;([^;)]+)\)/gu)].map(t => t[1] ?? String.empty).map(t => t === "LA" ? administrator : t);
  expect(access).toContain("D:P");
  expect(person).not.toBe(String.empty);
  expect(administrator).toMatch(/^S-1-5-21-[0-9-]+-500$/u);
  expect(allowed).toContain(person);
  expect(allowed.filter(t => ![person, "SY", "BA"].includes(t))).toEqual([]);
}

async function expectMarkAsync(file: string): Promise<void> {
  if (process.platform === "darwin")
    expect((await promisify(execFile)("/usr/bin/xattr", ["-p", "com.apple.quarantine", file])).stdout.trim()).toMatch(/^0081;[0-9a-f]+;[^;]+;$/u);
  if (process.platform === "win32")
    expect(await readFile(`${file}:Zone.Identifier`, "utf8")).toContain("ZoneId=3");
}

test.describe("web view downloads", () => {
  test.beforeEach(async ({ mainProcess }) => {
    ranges = [];
    held = [];
    folder = path.join(mainProcess.root, "downloads");
    await mkdir(folder);
    server = createServer((request, response) => {
      if (request.url?.startsWith("/files") === true)
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(linksPage);
      else if (request.url === "/report.txt")
        response.writeHead(200, { "Content-Type": "text/plain" }).end("report");
      else if (request.url === "/moved")
        response.writeHead(302, { Location: "/attached.txt" }).end();
      else if (request.url === "/attached.txt")
        response.writeHead(200, { "Content-Type": "text/plain", "Content-Disposition": "attachment" }).end("attached");
      else if (request.url === "/slow.bin")
        answerSlow(request.headers.range, response);
      else
        response.writeHead(404).end();
    });
    server.listen(0, host);
    await once(server, "listening");
  });

  test.afterEach(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });

  test("a page's file links save to the downloads folder under free names, marked as from the web, and the module opens one and shows it in its folder, while a site that saves with its own code gets a download too, which leaves the file of that name as it is", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the saving page");
    const asked = await mainProcess.application.evaluateHandle(({ shell }) => {
      const calls: string[] = [];
      shell.showItemInFolder = (fullPath: string): void => {
        calls.push(`show ${fullPath}`);
      };
      shell.openPath = (fullPath: string): Promise<string> => {
        calls.push(`open ${fullPath}`);
        return Promise.resolve("");
      };
      return calls;
    });

    await followAsync(mainProcess, "report");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Completed");
    await followAsync(mainProcess, "report");
    await expect(download(window, "2")).toHaveAttribute("data-state", "Completed");
    await press(window, "1", "Open");
    await expect(download(window, "1")).toHaveAttribute("data-acts", "open true ");
    await press(window, "2", "Show");
    await expect(download(window, "1")).toHaveAttribute("data-acts", "open true show true ");
    await press(window, "2", "Cancel");
    await expect(download(window, "1")).toHaveAttribute("data-acts", "open true show true cancel false ");

    const first = await download(window, "1").getAttribute("data-path") ?? String.empty;
    const second = await download(window, "2").getAttribute("data-path") ?? String.empty;
    expect([first, second]).toEqual([path.join(folder, "report.txt"), path.join(folder, "report (1).txt")]);
    await expect.poll(async () => (await readdir(folder)).sort()).toEqual(["report (1).txt", "report.txt"]);
    expect([await readFile(first, "utf8"), await readFile(second, "utf8")]).toEqual(["report", "report"]);
    await followAsync(mainProcess, "save");
    await expect(download(window, "3")).toHaveAttribute("data-state", "Completed");
    await expect(download(window, "3")).toHaveAttribute("data-path", path.join(folder, "report (2).txt"));
    expect([await readFile(first, "utf8"), await readFile(path.join(folder, "report (2).txt"), "utf8")]).toEqual(["report", "edited"]);
    const calls = await asked.jsonValue();
    expect(calls.map(t => [t.slice(0, 5), path.basename(t)])).toEqual([["open ", "report.txt"], ["show ", "report (1).txt"]]);
    await expectMarkAsync(first);
    await expectAccessOfFolderAsync(first, mainProcess.root);
    await mainProcess.checkpointAsync("web-view-downloads");
  });

  test("an asked download offers the downloads folder with the page's file name, and saves where the person chose", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const chosen = path.join(mainProcess.root, "chosen.txt");
    await openPageAsync(mainProcess, "Open the asking page");
    const offered = await mainProcess.application.evaluateHandle(({ webContents }, answer) => {
      const paths: (string | undefined)[] = [];
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      first?.session.on("will-download", (_event, item) => {
        paths.push(item.getSaveDialogOptions().defaultPath);
        item.setSavePath(answer);
      });
      return paths;
    }, chosen);

    await followAsync(mainProcess, "report");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Completed");

    expect(await offered.jsonValue()).toEqual([path.join(folder, "report.txt")]);
    await expect(download(window, "1")).toHaveAttribute("data-path", chosen);
    expect(await readFile(chosen, "utf8")).toBe("report");
    await expectAccessOfFolderAsync(chosen, mainProcess.root);
    expect(await readdir(folder)).toEqual([]);
  });

  test("a download is paused and resumed, and one whose connection dropped resumes from where it stopped, to the whole file beside one another program made meanwhile", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the saving page");
    const readReceivedAsync = async (): Promise<number> => Number(await download(window, "1").getAttribute("data-received"));
    await startSlowAsync(mainProcess);
    await expect.poll(readReceivedAsync).toBe(half);
    await press(window, "1", "Pause");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Paused");
    await expect(download(window, "1")).not.toHaveAttribute("data-failure");
    await press(window, "1", "Resume");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Progressing");
    held[0]?.write(body.subarray(half, half * 1.5));
    await expect.poll(readReceivedAsync).toBe(half * 1.5);

    await writeFile(path.join(folder, "slow.bin"), "another program's");
    held[0]?.socket?.resetAndDestroy();
    await expect(download(window, "1")).toHaveAttribute("data-state", "Paused");
    await expect(download(window, "1")).toHaveAttribute("data-failure", "Stopped");
    await expect(download(window, "1")).toHaveAttribute("data-resumes", "true");
    await press(window, "1", "Resume");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Completed");

    expect([ranges.length, ranges[0], /^bytes=[1-9]\d*-/u.test(ranges[1] ?? String.empty)]).toEqual([2, "whole", true]);
    await expect(download(window, "1")).toHaveAttribute("data-path", path.join(folder, "slow (1).bin"));
    await expect.poll(async () => (await readdir(folder)).sort()).toEqual(["slow (1).bin", "slow.bin"]);
    expect((await readFile(path.join(folder, "slow (1).bin"))).equals(body)).toBe(true);
    expect(await readFile(path.join(folder, "slow.bin"), "utf8")).toBe("another program's");
  });

  test("a cancelled download leaves no file", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the saving page");
    await startSlowAsync(mainProcess);

    await press(window, "1", "Cancel");

    await expect(download(window, "1")).toHaveAttribute("data-state", "Cancelled");
    await expect.poll(() => readdir(folder)).toEqual([]);
  });

  test("cancelling a paused download whose connection broke leaves the one that runs alone, and no file of its own", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the waiting page");
    await permitAsync(window, "Allow");
    for (let round = 0; round < 3; round += 1) {
      const paused = String(round * 3 + 1);
      const running = String(round * 3 + 3);
      await goToAsync(window, "/slow.bin");
      await expect(download(window, paused)).toHaveAttribute("data-received", String(half));
      await press(window, paused, "Pause");
      await expect(download(window, paused)).toHaveAttribute("data-state", "Paused");
      await breakAsync(held[round * 2]);
      await goToAsync(window, "/attached.txt");
      await expect(download(window, String(round * 3 + 2))).toHaveAttribute("data-state", "Completed");
      await goToAsync(window, "/slow.bin");
      await expect(download(window, running)).toHaveAttribute("data-received", String(half));

      await press(window, paused, "Cancel");
      await expect(download(window, paused)).toHaveAttribute("data-state", "Cancelled");
      held[round * 2 + 1]?.end(body.subarray(half));

      await expect(download(window, running)).toHaveAttribute("data-state", "Completed");
      const saved = await readFile(path.join(folder, round === 0 ? "slow.bin" : `slow (${round}).bin`));
      expect(saved.equals(body)).toBe(true);
    }
    await expect.poll(async () => (await readdir(folder)).sort()).toEqual(["attached (1).txt", "attached (2).txt", "attached.txt", "slow (1).bin", "slow (2).bin", "slow.bin"]);
  });

  test("quitting the app during a download leaves no file", async ({ mainProcess }) => {
    await openPageAsync(mainProcess, "Open the saving page");
    await startSlowAsync(mainProcess);

    expect(await mainProcess.closeAsync(true)).toBe(0);

    expect(await readdir(folder)).toEqual([]);
  });

  test("a download nobody pressed for waits without a file under its name, and is saved once the person allows it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the waiting page");
    await permitAsync(window, "Allow");

    await followAsync(mainProcess, "report");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Waiting");
    await expect.poll(readNamesAsync).toEqual(["waiting"]);
    await press(window, "1", "Allow");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Completed");

    await expect(download(window, "1")).toHaveAttribute("data-path", path.join(folder, "report.txt"));
    await expect.poll(() => readdir(folder)).toEqual(["report.txt"]);
    expect(await readFile(path.join(folder, "report.txt"), "utf8")).toBe("report");
    await expectMarkAsync(path.join(folder, "report.txt"));
    await press(window, "1", "Remove");
    await expect(download(window, "1")).toHaveCount(0);
    expect(await readdir(folder)).toEqual(["report.txt"]);
  });

  test("a waiting download goes when the person cancels it, and when its view shows another page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the waiting page");
    await permitAsync(window, "Allow");

    await followAsync(mainProcess, "report");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Waiting");
    await press(window, "1", "Cancel");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Cancelled");
    await followAsync(mainProcess, "slow");
    await expect(download(window, "2")).toHaveAttribute("data-state", "Waiting");
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/files?next` });

    await expect(download(window, "2")).toHaveAttribute("data-state", "Cancelled");
    await expect.poll(() => readdir(folder)).toEqual([]);
  });

  test("an address the person asked for saves the file it leads to, through a redirect too, without waiting", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the waiting page");
    await permitAsync(window, "Allow");

    await goToAsync(window, "/moved");

    await expect(download(window, "1")).toHaveAttribute("data-state", "Completed");
    await expect(download(window, "1")).toHaveAttribute("data-path", path.join(folder, "attached.txt"));
    expect(await readFile(path.join(folder, "attached.txt"), "utf8")).toBe("attached");
  });

  test("the runtime part decides too: nothing before its permit, and one that runs goes on after it refuses", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await openPageAsync(mainProcess, "Open the waiting page");
    await goToAsync(window, "/attached.txt");
    await expect.poll(async () => JSON.stringify(await PageBridgeFixture.payloadAsync(window, "pages.events", null))).toContain("RequestRefused");
    await permitAsync(window, "Wait");
    await followAsync(mainProcess, "report");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Waiting");
    expect(ranges).toEqual([]);

    await permitAsync(window, "Refuse");
    await expect(download(window, "1")).toHaveAttribute("data-state", "Cancelled");
    await permitAsync(window, "Allow");
    await goToAsync(window, "/slow.bin");
    await expect(download(window, "2")).toHaveAttribute("data-state", "Progressing");
    await expect.poll(() => PageBridgeFixture.payloadAsync(window, "pages.running", null)).toEqual([1]);
    await permitAsync(window, "Refuse");
    held[0]?.end(body.subarray(half));

    await expect(download(window, "2")).toHaveAttribute("data-state", "Completed");
    await expect.poll(() => PageBridgeFixture.payloadAsync(window, "pages.running", null)).toEqual([1, 0]);
    expect((await readFile(path.join(folder, "slow.bin"))).equals(body)).toBe(true);
  });

  test("a refused download never touches the downloads folder, and leaves nothing in the app's own, which only the person can read", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const engine = await locateEngineFolderAsync(mainProcess);
    await openToGuestsAsync(engine, mainProcess.root);
    await openPageAsync(mainProcess, "Open the waiting page");
    await permitAsync(window, "Refuse");
    const seen = await mainProcess.application.evaluateHandle(({ webContents }, folders) => {
      const names: string[][] = [];
      const files = process.getBuiltinModule("node:fs");
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      first?.session.on("will-download", () => {
        const limit = Date.now() + 20000;
        let found = folders.map(t => files.readdirSync(t).join());
        while (found.every(t => t === "") && Date.now() < limit)
          found = folders.map(t => files.readdirSync(t).join());
        names.push(found);
      });
      return names;
    }, [folder, engine]);

    for (const link of ["report", "slow"])
      await followAsync(mainProcess, link);

    const engineFile: unknown = expect.stringMatching(engineFilePattern);
    await expect.poll(() => seen.jsonValue()).toEqual([[String.empty, engineFile], [String.empty, engineFile]]);
    await expect.poll(() => readdir(engine)).toEqual([]);
    expect(await readdir(folder)).toEqual([]);
    await expectPrivateAsync(engine, mainProcess.root);
  });

  test("a file saved to another drive is whole there under its name, and one the person cancels leaves nothing on either", async ({ mainProcess }) => {
    test.skip(process.platform !== "linux", "Only Linux has a second drive on every machine, its shared memory.");
    const window = mainProcess.window;
    const drive = await mkdtemp("/dev/shm/desktop-downloads-");
    try {
      folder = drive;
      await openPageAsync(mainProcess, "Open the saving page");
      const engine = await locateEngineFolderAsync(mainProcess);
      expect((await stat(engine)).dev).not.toBe((await stat(drive)).dev);

      await startSlowAsync(mainProcess);
      held[0]?.end(body.subarray(half));
      await expect(download(window, "1")).toHaveAttribute("data-state", "Completed");
      await followAsync(mainProcess, "slow");
      await expect(download(window, "2")).toHaveAttribute("data-state", "Progressing");
      await press(window, "2", "Cancel");
      await expect(download(window, "2")).toHaveAttribute("data-state", "Cancelled");

      await expect.poll(() => readdir(drive)).toEqual(["slow.bin"]);
      expect((await readFile(path.join(drive, "slow.bin"))).equals(body)).toBe(true);
      await expect.poll(() => readdir(engine)).toEqual([]);
    }
    finally {
      await rm(drive, { recursive: true, force: true });
    }
  });
});
