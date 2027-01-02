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

const [photo, drawn, made, framed] = [drawPicture(600, 400, 40), drawPicture(50, 50, 80), drawPicture(50, 50, 120), drawPicture(50, 50, 160)];
const place = (left: number): string => `style="position:absolute;left:${left}px;top:0;width:50px;height:50px;border:0"`;

let server: Server;
let folder: string;
let origin: string;
let otherOrigin: string;
let requests: string[];

async function openGalleryAsync(mainProcess: MainProcessFixture, menus: WebViewMenuFixture): Promise<void> {
  const window = mainProcess.window;
  await mainProcess.application.evaluate(({ app }, downloads) => app.setPath("downloads", downloads), folder);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [menus.origin, menus.otherOrigin, origin, otherOrigin]);
  await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/gallery` });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Gallery");
  await expect.poll(() => menus.readAsync("[...document.images].map(t => t.naturalWidth).join()")).toBe("600,50,50");
  await expect.poll(() => menus.readAsync("document.images[0].complete && document.images[0].naturalWidth", `${otherOrigin}/frame`)).toBe(50);
  await new ViewPressFixture(mainProcess).expectPaintedAsync(0);
}

function answerDialogAsync(mainProcess: MainProcessFixture, answer: string | null): Promise<JSHandle<(string | undefined)[]>> {
  return mainProcess.application.evaluateHandle(({ webContents }, chosen) => {
    const offered: (string | undefined)[] = [];
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    first?.session.on("will-download", (_event, item) => {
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
    folder = path.join(mainProcess.root, "downloads");
    await mkdir(folder);
    server = createServer((request, response) => {
      requests.push(`${request.url ?? String.empty} ${request.headers.referer ?? "none"} ${request.headers.cookie ?? "none"}`);
      const sendPicture = (bytes: Buffer): unknown => response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" }).end(bytes);
      if (request.url === "/gallery")
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "guest=1" }).end("<!doctype html><title>Gallery</title><body style=\"margin:0;background:white\">"
          + `<img src="/moved" ${place(0)}><img src="data:image/png;base64,${drawn.toString("base64")}" ${place(60)}><img id="made" ${place(120)}>`
          + `<iframe src="${otherOrigin}/frame" ${place(180)}></iframe>`
          + "<script>fetch(\"/made\").then(t => t.blob()).then(t => { document.getElementById(\"made\").src = URL.createObjectURL(t); });</script></body>");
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
    requests = [];

    const rows = [
      await saveAsync(mainProcess, menus, 20, 20, 1, "Completed"), await saveAsync(mainProcess, menus, 80, 20, 2, "Completed"),
      await saveAsync(mainProcess, menus, 140, 20, 3, "Completed"), await saveAsync(mainProcess, menus, 200, 20, 4, "Completed")
    ];
    const asked = requests.filter(t => !t.startsWith("/favicon.ico"));
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: `${origin}/photo?size=2` });
    await expect.poll(() => menus.readAsync("location.pathname + String(document.images[0]?.naturalWidth)")).toBe("/photo600");
    await new ViewPressFixture(mainProcess).expectPaintedAsync(0);
    const middle = String(await menus.readAsync("(t => `${Math.round(t.x + t.width / 2)} ${Math.round(t.y + t.height / 2)}`)(document.images[0].getBoundingClientRect())")).split(" ").map(Number);
    rows.push(await saveAsync(mainProcess, menus, middle[0] ?? Number.NaN, middle[1] ?? Number.NaN, 5, "Completed"));

    expect(rows).toEqual([
      [row, "Copy picture", "Copy picture address"], [row, "Copy picture"], [row, "Copy picture"], [row, "Copy picture address"], [row, "Copy picture", "Copy picture address"]
    ]);
    const names = (await offered.jsonValue()).map(t => path.relative(folder, t ?? String.empty));
    expect(names.map((t, index) => index === 2 ? path.extname(t) : t)).toEqual(["photo.png", "download.png", ".png", "framed.png", "photo.png"]);
    const saved = await Promise.all([1, 2, 3, 4, 5].map(t => readFile(`${chosen}-${t}.png`)));
    expect(saved.map((t, index) => t.equals([photo, drawn, made, framed, photo][index] ?? Buffer.alloc(0)))).toEqual([true, true, true, true, true]);
    expect(asked).toEqual([`/moved ${origin}/gallery guest=1`, `/photo?size=2 ${origin}/gallery guest=1`, `/framed.php ${otherOrigin}/frame none`]);
    expect(await readdir(folder)).toEqual([]);
    await mainProcess.checkpointAsync("web-view-pictures");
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
