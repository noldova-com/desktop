/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";

import "@noldova/context.core";
import type { Locator, Page, TestInfo } from "@playwright/test";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import type { ITabSwitchArea, ITabSwitchRecord, ITabSwitchRecorder } from "./fixtures/page-globals.d.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";

interface ISwitch {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

interface IRecorderStart {
  readonly url: string;
  readonly style: string;
}

interface ISettledQuery {
  readonly key: string;
  readonly from: number;
}

interface IRecorderPlace {
  readonly placed: ITabSwitchArea;
  readonly inner: number;
}

const SWITCHES: number = 10;
const PREVIEW_SWITCHES: number = 20;
const HOLD_LIMIT: number = 60_000;
const host = "127.0.0.1";
const stillPage = "<!doctype html><title>Still</title><body style=\"margin:0;background:rgb(32,96,160);color:white;font:48px sans-serif\">"
  + "<p style=\"margin:24px\">Still</p></body>";
const stillStyle = "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; "
  + "scroll-behavior: auto !important; scrollbar-width: none !important; } "
  + "[data-fixture-content^=notes-wrapping] { display: none !important; }";
const pageKey = "document/pages.page/1";
const noteKey = "document/notes.note/2";
const lazyKey = "document/notes.note/1";

async function startServerAsync(): Promise<Server> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(stillPage);
  });
  server.listen(0, host);
  await once(server, "listening");
  return server;
}

function portOf(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The test server is not listening on a port.");
  return address.port;
}

async function stopServerAsync(server: Server): Promise<void> {
  server.closeAllConnections();
  server.close();
  await once(server, "close");
}

function startRecorderAsync(mainProcess: MainProcessFixture, start: IRecorderStart): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, { url, style }) => {
    const shell = webContents.getAllWebContents().find(t => t.getURL() === url);
    if (Object.isUndefined(shell))
      throw new Error(`No web contents shows ${url}.`);
    await shell.insertCSS(style);
    const recorder: ITabSwitchRecorder = { area: null, width: 0, tick: 0, distinct: [], images: [], frames: [], atRest: new Map() };
    shell.beginFrameSubscription(false, image => {
      const at = performance.timeOrigin + performance.now();
      if (Object.isNull(recorder.area) || recorder.width === 0)
        return;
      const scale = image.getSize().width / recorder.width;
      const inset = 2;
      const cropped = image.crop({
        x: Math.ceil((recorder.area.x + inset) * scale), y: Math.ceil((recorder.area.y + inset) * scale),
        width: Math.floor((recorder.area.width - 2 * inset) * scale), height: Math.floor((recorder.area.height - 2 * inset) * scale)
      });
      const bitmap = cropped.toBitmap();
      let index = recorder.distinct.findIndex(t => t.equals(bitmap));
      if (index < 0 && recorder.distinct.length < 64) {
        index = recorder.distinct.push(bitmap) - 1;
        recorder.images.push(() => cropped.toPNG());
      }
      recorder.frames.push({ at, index });
    });
    globalThis.tabSwitchFrames = recorder;
  }, start);
}

function placeRecorderAsync(mainProcess: MainProcessFixture, place: IRecorderPlace): Promise<void> {
  return mainProcess.application.evaluate((_electron, { placed, inner }) => {
    const recorder = globalThis.tabSwitchFrames;
    if (Object.isUndefined(recorder))
      throw new Error("The tab switch recorder isn't started.");
    recorder.area = placed;
    recorder.width = inner;
  }, place);
}

function nowAsync(mainProcess: MainProcessFixture): Promise<number> {
  return mainProcess.application.evaluate(() => performance.timeOrigin + performance.now());
}

async function settledAsync(mainProcess: MainProcessFixture, address: string, query: ISettledQuery): Promise<boolean> {
  const isSettled = await mainProcess.application.evaluate((_electron, { key, from }) => {
    const recorder = globalThis.tabSwitchFrames;
    if (Object.isUndefined(recorder))
      throw new Error("The tab switch recorder isn't started.");
    const [first, second] = recorder.frames.filter(t => t.at >= from).slice(-2);
    if (Object.isUndefined(first) || Object.isUndefined(second) || first.index < 0 || first.index !== second.index)
      return false;
    const known = recorder.atRest.get(key);
    if (Object.isUndefined(known))
      recorder.atRest.set(key, second.index);
    return Object.isUndefined(known) || known === second.index;
  }, query);
  if (!isSettled)
    await mainProcess.application.evaluate(async ({ webContents }, url) => {
      const recorder = globalThis.tabSwitchFrames;
      const shell = webContents.getAllWebContents().find(t => t.getURL() === url);
      if (Object.isUndefined(recorder) || Object.isUndefined(shell))
        throw new Error(`The tab switch recorder isn't started, or no web contents shows ${url}.`);
      recorder.tick++;
      await shell.executeJavaScript(`document.documentElement.style.outline = "1px solid rgb(${String(recorder.tick % 2)}, 0, 0)"; `
        + "document.documentElement.style.outlineOffset = \"-1px\"; true");
    }, address);
  return isSettled;
}

function readRecordAsync(mainProcess: MainProcessFixture): Promise<ITabSwitchRecord> {
  return mainProcess.application.evaluate(() => {
    const recorder = globalThis.tabSwitchFrames;
    if (Object.isUndefined(recorder))
      throw new Error("The tab switch recorder isn't started.");
    const record: ITabSwitchRecord = {
      frames: recorder.frames,
      atRest: [...recorder.atRest.entries()].map(([name, index]) => ({ name, index })),
      images: recorder.images.map(t => t().toString("base64"))
    };
    return record;
  });
}

function imageOf(record: ITabSwitchRecord, index: number): Buffer {
  const image = record.images.at(index);
  if (Object.isUndefined(image))
    throw new Error(`The recorder kept no image ${String(index)}.`);
  return Buffer.from(image, "base64");
}

async function recordAsync(window: Page, mainProcess: MainProcessFixture, name: string, key: string): Promise<void> {
  await window.mouse.move(0, 0);
  const box = await window.locator(`[data-tab-content="${key}"]`).boundingBox();
  if (Object.isNull(box))
    throw new Error(`The tab content of ${key} has no box.`);
  await window.evaluate(limit => {
    globalThis.desktopTabHoldLimit = limit;
  }, HOLD_LIMIT);
  await startRecorderAsync(mainProcess, { url: window.url(), style: stillStyle });
  const placed: ITabSwitchArea = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  await placeRecorderAsync(mainProcess, { placed, inner: await window.evaluate(() => innerWidth) });
  const since = await nowAsync(mainProcess);
  await expect.poll(() => settledAsync(mainProcess, window.url(), { key: name, from: since }), { message: `the window presents ${name} at rest`, timeout: 30_000 })
    .toBe(true);
}

async function switchAsync(window: Page, mainProcess: MainProcessFixture, target: Locator, name: string, key: string, content: string, switches: ISwitch[]): Promise<void> {
  const address = window.url();
  const start = await nowAsync(mainProcess);
  await target.dispatchEvent("click");
  await expect(TabDragFixture.tab(window, key)).toHaveAttribute("aria-selected", "true");
  await expect(window.locator(`[data-tab-content="${key}"] [data-fixture-content=${content}]`)).toBeVisible();
  const drawn = await nowAsync(mainProcess);
  await expect.poll(() => settledAsync(mainProcess, address, { key: name, from: drawn }), { message: `the window presents ${name} at rest`, timeout: 30_000 })
    .toBe(true);
  switches.push({ name, start, end: await nowAsync(mainProcess) });
}

async function expectNoOtherFrameAsync(mainProcess: MainProcessFixture, testInfo: TestInfo, switches: readonly ISwitch[], names: readonly string[]): Promise<void> {
  const record = await readRecordAsync(mainProcess);
  const restIndexes = new Set(record.atRest.map(t => t.index));
  const others = [...new Set(record.frames.filter(t => !restIndexes.has(t.index)).map(t => t.index))];
  for (const index of others.filter(t => t >= 0).slice(0, 5))
    await writeFile(testInfo.outputPath(`frame-${String(index)}.png`), imageOf(record, index));
  for (const rest of record.atRest)
    await writeFile(testInfo.outputPath(`${rest.name}-at-rest.png`), imageOf(record, rest.index));
  const rests = record.atRest.map(t => `${t.name} at rest: frame-${String(t.index)}`);
  const timelines = switches.map(t => `${t.name}: ${record.frames.filter(f => f.at >= t.start && f.at <= t.end)
    .map(f => `${String(Math.round(f.at - t.start))} ms frame-${String(f.index)}`).join(", ")}`);
  await writeFile(testInfo.outputPath("switches.txt"), [...rests, ...timelines].join("\n"));
  await testInfo.attach("switches.txt", { path: testInfo.outputPath("switches.txt"), contentType: "text/plain" });
  const first = switches.at(0);
  const last = switches.at(-1);
  if (Object.isUndefined(first) || Object.isUndefined(last))
    throw new Error("The test made no switch.");

  expect([record.atRest.map(t => t.name).sort(), restIndexes.size]).toEqual([names, names.length]);
  expect(switches.map(t => `${t.name}: ${String(record.frames.filter(f => f.at >= t.start && f.at <= t.end && !restIndexes.has(f.index)).length)} `
    + "frames of neither tab"))
    .toEqual(switches.map(t => `${t.name}: 0 frames of neither tab`));
  expect(record.frames.filter(t => t.at >= first.start && t.at <= last.end && !restIndexes.has(t.index)).length).toBe(0);
}

test.describe("tab switch frames", () => {
  test("switching between a web view's document and a note in one group, and to a note never shown before, "
    + "never presents a frame of the group's tab area that shows neither tab at rest", async ({ mainProcess }, testInfo) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    const switches: ISwitch[] = [];
    try {
      const origin = `http://${host}:${String(portOf(server))}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-view", /./);
      expect(await TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, pageKey))).toEqual(expect.arrayContaining([noteKey, lazyKey]));
      await expect(window.locator(`[data-tab-content="${lazyKey}"]`)).toHaveCount(0);
      await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin]);
      expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/still` })).toEqual({ kind: "Started", origin: null });
      await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Still");
      await recordAsync(window, mainProcess, "page", pageKey);

      await switchAsync(window, mainProcess, TabDragFixture.tab(window, lazyKey), "lazy", lazyKey, "notes-note-1", switches);
      await switchAsync(window, mainProcess, TabDragFixture.tab(window, pageKey), "page", pageKey, "pages-view-0", switches);
      for (let index = 0; index < SWITCHES; index++) {
        await switchAsync(window, mainProcess, TabDragFixture.tab(window, noteKey), "note", noteKey, "notes-note-2", switches);
        await switchAsync(window, mainProcess, TabDragFixture.tab(window, pageKey), "page", pageKey, "pages-view-0", switches);
      }
    }
    finally {
      await stopServerAsync(server);
    }

    await expectNoOtherFrameAsync(mainProcess, testInfo, switches, ["lazy", "note", "page"]);
    await mainProcess.checkpointAsync("tab-switch-frames-page");
  });

  test("a preview that the next one replaces, 20 times in a row, never leaves a frame that shows neither of them at rest", async ({ mainProcess }, testInfo) => {
    const window = mainProcess.window;
    const switches: ISwitch[] = [];
    const keyOf = (week: number): string => `document/notes.note/week-${String(week)}`;
    const itemOf = (week: number): Locator => window.locator(".nol-notes-list-item", { hasText: new RegExp(`^Meeting notes, week ${String(week)}$`, "u") });
    const contentOf = (week: number): string => `notes-note-week-${String(week)}`;
    await itemOf(1).click();
    await expect(window.locator(`[data-tab-content="${keyOf(1)}"] [data-fixture-content=${contentOf(1)}]`)).toBeVisible();
    await recordAsync(window, mainProcess, "week 01", keyOf(1));

    for (let week = 2; week <= PREVIEW_SWITCHES + 1; week++)
      await switchAsync(window, mainProcess, itemOf(week), `week ${String(week).padStart(2, "0")}`, keyOf(week), contentOf(week), switches);

    await expectNoOtherFrameAsync(mainProcess, testInfo, switches, Array.from({ length: PREVIEW_SWITCHES + 1 }, (_, index) => `week ${String(index + 1).padStart(2, "0")}`));
    await expect(window.locator("[data-tab-content^='document/notes.note/week-']")).toHaveCount(1);
    await mainProcess.checkpointAsync("tab-switch-frames-preview");
  });
});
