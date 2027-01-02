/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";

import "@noldova/context.core";
import type { JSHandle } from "@playwright/test";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

const host = "127.0.0.1";
const row = "Save picture…";

function drawPart(type: string, data: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(named));
  return Buffer.concat([length, named, check]);
}

function drawPicture(width: number, height: number, shade: number): Buffer {
  const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0]);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  const line = Buffer.concat([Buffer.from([0]), Buffer.alloc(width, shade)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), drawPart("IHDR", header),
    drawPart("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => line)))), drawPart("IEND", Buffer.alloc(0))
  ]);
}

const [photo, drawn, made, framed, far, quiet] = [drawPicture(600, 400, 40), drawPicture(50, 50, 80), drawPicture(50, 50, 120), drawPicture(50, 50, 160), drawPicture(50, 50, 200), drawPicture(50, 50, 220)];
const place = (left: number, top: number = 0): string => `style="position:absolute;left:${left}px;top:${top}px;width:50px;height:50px;border:0"`;

let server: Server;
let folder: string;
let origin: string;
let otherOrigin: string;
let requests: string[];
let held: (() => void)[];

function readPictureRequests(): readonly string[] {
  return requests.filter(t => /^\/(?:moved|photo|framed|far|quiet)/u.test(t)).sort();
}

async function openGalleryAsync(mainProcess: MainProcessFixture, menus: WebViewMenuFixture): Promise<void> {
  const window = mainProcess.window;
  await mainProcess.application.evaluate(({ app }, downloads) => app.setPath("downloads", downloads), folder);
  await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "min-height: 15rem"));
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [menus.origin, menus.otherOrigin, origin, otherOrigin]);
  await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/gallery` });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Gallery");
  await expect.poll(() => menus.readAsync("[...document.images].map(t => t.naturalWidth).join()")).toBe("600,50,50,50,50,50,50");
  await expect.poll(() => menus.readAsync("[...document.images].map(t => t.naturalWidth).join()", `${otherOrigin}/frame`)).toBe("50");
  await expect.poll(() => menus.readAsync("innerHeight")).toBeGreaterThan(220);
  await new ViewPressFixture(mainProcess).expectPaintedAsync(0);
}

function answerDialogAsync(mainProcess: MainProcessFixture, answer: string | null): Promise<JSHandle<(string | undefined)[]>> {
  return mainProcess.application.evaluateHandle(({ webContents }, chosen) => {
    const offered: (string | undefined)[] = [];
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    first?.session.on("will-download", (_event, item) => {
      if (item.getURLChain()[0]?.includes("#noldova-save-") !== true)
        return;
      offered.push(item.getSaveDialogOptions().defaultPath);
      if (chosen === null)
        item.cancel();
      else
        item.setSavePath(`${chosen}-${offered.length}.png`);
    });
    return offered;
  }, answer);
}

async function saveAsync(mainProcess: MainProcessFixture, menus: WebViewMenuFixture, x: number, y: number, id: number, state: string): Promise<readonly string[]> {
  const rows = await menus.showAsync(x, y);
  await mainProcess.checkpointAsync(`web-view-picture-menu-${id}`);
  await menus.menu.getByRole("menuitem", { name: row, exact: true }).click();
  await expect(mainProcess.window.locator(`[data-fixture-content=pages-download-${id}]`)).toHaveAttribute("data-state", state);
  return rows;
}

test.describe("web view pictures", () => {
  test.beforeEach(async ({ mainProcess }) => {
    requests = [];
    held = [];
    folder = path.join(mainProcess.root, "downloads");
    await mkdir(folder);
    server = createServer((request, response) => {
      requests.push(`${request.url ?? String.empty} ${request.headers.referer ?? "none"} ${request.headers.cookie ?? "none"}`);
      const sendPicture = (bytes: Buffer): unknown => response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" }).end(bytes);
      if (request.url === "/gallery")
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "guest=1" }).end("<!doctype html><title>Gallery</title><body style=\"margin:0;background:white\">"
          + `<img src="/moved" ${place(0)}><img src="data:image/png;base64,${drawn.toString("base64")}" ${place(60)}><img id="made" ${place(120)}>`
          + `<iframe src="${otherOrigin}/frame" ${place(180)}></iframe>`
          + `<img src="${otherOrigin}/far" ${place(60, 60)}><img src="${otherOrigin}/quiet" referrerpolicy="no-referrer" ${place(120, 60)}><img src="/once" ${place(180, 60)}><img src="/held" ${place(0, 120)}><canvas width="50" height="50" ${place(0, 60)}></canvas>`
          + "<script>fetch(\"/made\").then(t => t.blob()).then(t => { document.getElementById(\"made\").src = URL.createObjectURL(t); });"
          + "document.querySelector(\"canvas\").getContext(\"2d\").fillRect(0, 0, 50, 50);</script></body>");
      else if (request.url === "/frame")
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><body style="margin:0"><img src="/framed.php" ${place(0)}></body>`);
      else if (request.url === "/moved")
        response.writeHead(302, { Location: "/photo?size=2" }).end();
      else if (request.url === "/photo?size=2")
        sendPicture(photo);
      else if (request.url === "/made")
        sendPicture(made);
      else if (request.url === "/framed.php")
        sendPicture(framed);
      else if (request.url === "/far")
        sendPicture(far);
      else if (request.url === "/quiet")
        sendPicture(quiet);
      else if (request.url === "/once" && requests.filter(t => t.startsWith("/once ")).length > 1)
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Sign in</title>");
      else if (request.url === "/held" && requests.filter(t => t.startsWith("/held ")).length > 1)
        held.push(() => void sendPicture(far));
      else if (request.url === "/once" || request.url === "/held")
        sendPicture(far);
      else
        response.writeHead(404).end();
    });
    server.listen(0, host);
    await once(server, "listening");
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The test server is not listening on a port.");
    origin = `http://${host}:${address.port}`;
    otherOrigin = `http://localhost:${address.port}`;
  });

  test.afterEach(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });

  test("a picture of the page, one in another site's frame, one the page holds itself and one opened as the page are saved where the person says, also in a view that saves without asking", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the saving page");
    await openGalleryAsync(mainProcess, menus);
    const chosen = path.join(mainProcess.root, "chosen");
    const offered = await answerDialogAsync(mainProcess, chosen);
    const pagesOwn = readPictureRequests();
    requests = [];

    await menus.clickAsync(20, 80);
    await expect.poll(async () => (await menus.readMenusAsync()).length).toBe(1);
    const drawing = (await menus.readMenusAsync())[0];
    await expect(menus.menu).toHaveCount(0);
    const rows = [
      await saveAsync(mainProcess, menus, 20, 20, 1, "Completed"), await saveAsync(mainProcess, menus, 80, 20, 2, "Completed"),
      await saveAsync(mainProcess, menus, 140, 20, 3, "Completed"), await saveAsync(mainProcess, menus, 200, 20, 4, "Completed"),
      await saveAsync(mainProcess, menus, 80, 80, 5, "Completed"), await saveAsync(mainProcess, menus, 140, 80, 6, "Completed")
    ];
    const asked = readPictureRequests();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: `${origin}/photo?size=2` });
    await expect.poll(() => menus.readAsync("location.pathname + String(document.images[0]?.naturalWidth)")).toBe("/photo600");
    await new ViewPressFixture(mainProcess).expectPaintedAsync(0);
    const middle = String(await menus.readAsync("(t => `${Math.round(t.x + t.width / 2)} ${Math.round(t.y + t.height / 2)}`)(document.images[0].getBoundingClientRect())")).split(" ").map(Number);
    rows.push(await saveAsync(mainProcess, menus, middle[0] ?? Number.NaN, middle[1] ?? Number.NaN, 7, "Completed"));

    expect(rows).toEqual([
      [row, "Copy picture", "Copy picture address"], [row, "Copy picture"], [row, "Copy picture"], [row, "Copy picture address"],
      [row, "Copy picture", "Copy picture address"], [row, "Copy picture", "Copy picture address"], [row, "Copy picture", "Copy picture address"]
    ]);
    expect([drawing?.readString("media"), drawing?.readStringArray("actions").includes("SaveImage")]).toEqual(["Canvas", false]);
    const names = (await offered.jsonValue()).map(t => path.relative(folder, t ?? String.empty));
    expect(names.map((t, index) => index === 2 ? path.extname(t) : t)).toEqual(["photo.png", "download.png", ".png", "framed.png", "far.png", "quiet.png", "photo.png"]);
    const saved = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(t => readFile(`${chosen}-${t}.png`)));
    expect(saved.map((t, index) => t.equals([photo, drawn, made, framed, far, quiet, photo][index] ?? Buffer.alloc(0)))).toEqual([true, true, true, true, true, true, true]);
    expect(pagesOwn).toEqual([
      `/far ${origin}/ none`, `/framed.php ${otherOrigin}/frame none`, `/moved ${origin}/gallery guest=1`, `/photo?size=2 ${origin}/gallery guest=1`, "/quiet none none"
    ]);
    expect(asked).toEqual([
      `/far ${origin}/ none`, `/framed.php ${otherOrigin}/ none`, `/moved ${origin}/ guest=1`, `/photo?size=2 ${origin}/ guest=1`, "/quiet none none"
    ]);
    expect(await readdir(folder)).toEqual([]);
    await mainProcess.checkpointAsync("web-view-pictures");
  });

  test("a picture the site answers with a page, and one the page has given up, are saved nowhere and listed as failed", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the saving page");
    await openGalleryAsync(mainProcess, menus);
    const offered = await answerDialogAsync(mainProcess, path.join(mainProcess.root, "chosen"));

    await menus.readAsync("URL.revokeObjectURL(document.getElementById('made').src)");
    await saveAsync(mainProcess, menus, 200, 80, 1, "Failed");
    await saveAsync(mainProcess, menus, 140, 20, 2, "Failed");

    expect((await offered.jsonValue()).filter(t => t !== undefined && t.length > 0)).toEqual([]);
    expect(await readdir(folder)).toEqual([]);
    expect((await readdir(mainProcess.root)).filter(t => t.startsWith("chosen"))).toEqual([]);
  });

  for (const isPagesFirst of [false, true])
    test(`a download the page starts for the picture's address stays the page's own, its answer ${isPagesFirst ? "before" : "after"} the saved one's`, async ({ mainProcess }) => {
      await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the saving page");
      await openGalleryAsync(mainProcess, menus);
      const offered = await answerDialogAsync(mainProcess, path.join(mainProcess.root, "chosen"));

      await menus.showAsync(20, 140);
      await menus.menu.getByRole("menuitem", { name: row, exact: true }).click();
      await expect.poll(() => held.length).toBe(1);
      await menus.readAsync("{ const link = document.createElement('a'); link.href = '/held'; link.download = 'own.png'; link.click(); }");
      await expect.poll(() => held.length).toBe(2);
      const answers = isPagesFirst ? held.toReversed() : held;
      for (const [index, answer] of answers.entries()) {
        answer();
        await expect(mainProcess.window.locator(`[data-fixture-content=pages-download-${index + 1}]`)).toHaveAttribute("data-state", "Completed");
      }

      expect((await offered.jsonValue()).length).toBe(1);
      expect(await readdir(folder)).toEqual(["own.png"]);
      expect((await readFile(path.join(mainProcess.root, "chosen-1.png"))).equals(far)).toBe(true);
    });

  test("a picture whose dialog is cancelled leaves no file, and one that can't be written there says so as a download does", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the saving page");
    await openGalleryAsync(mainProcess, menus);
    const closed = path.join(mainProcess.root, "closed");
    await writeFile(closed, "a file, not a folder");

    await answerDialogAsync(mainProcess, null);
    await saveAsync(mainProcess, menus, 20, 20, 1, "Cancelled");
    await mainProcess.application.evaluate(({ webContents }) => {
      const session = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.session;
      const [last] = session?.listeners("will-download").slice(-1) ?? [];
      if (last !== undefined)
        session?.removeListener("will-download", last as () => void);
    });
    await answerDialogAsync(mainProcess, path.join(closed, "picture"));
    await saveAsync(mainProcess, menus, 20, 20, 2, "Paused");
    await expect(mainProcess.window.locator("[data-fixture-content=pages-download-2]")).toHaveAttribute("data-failure", "Stopped");

    expect(await readdir(folder)).toEqual([]);
    expect(await readFile(closed, "utf8")).toBe("a file, not a folder");
  });
});
