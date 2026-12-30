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
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ShownPageRecorderFixture } from "./fixtures/shown-page-recorder.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { TabSwitchRecorderFixture } from "./fixtures/tab-switch-recorder.fixture.ts";

const SWITCHES: number = 10;
const PREVIEW_SWITCHES: number = 20;
const host = "127.0.0.1";
const stillPage = "<!doctype html><title>Still</title><body style=\"margin:0;background:rgb(32,96,160);color:white;font:48px sans-serif\">"
  + "<p style=\"margin:24px\">Still</p></body>";
const pageKey = "document/pages.page/1";
const noteKey = "document/notes.note/2";
const lazyKey = "document/notes.note/1";
const feedKey = "document/notes.feed/messages";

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

test.describe("tab switch frames", () => {
  test("switching between a web view's document and a note in one group, and to a note never shown before, "
    + "never presents a frame of the group's tab area that shows neither tab at rest", async ({ mainProcess }, testInfo) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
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
      const recorder = await TabSwitchRecorderFixture.startAsync(mainProcess, "page", pageKey);

      await recorder.switchAsync(TabDragFixture.tab(window, lazyKey), "lazy", lazyKey, "notes-note-1");
      await recorder.switchAsync(TabDragFixture.tab(window, pageKey), "page", pageKey, "pages-view-0");
      for (let index = 0; index < SWITCHES; index++) {
        await recorder.switchAsync(TabDragFixture.tab(window, noteKey), "note", noteKey, "notes-note-2");
        await recorder.switchAsync(TabDragFixture.tab(window, pageKey), "page", pageKey, "pages-view-0");
      }
      await recorder.expectNoOtherFrameAsync(testInfo, ["lazy", "note", "page"]);
    }
    finally {
      await stopServerAsync(server);
    }

    await mainProcess.checkpointAsync("tab-switch-frames-page");
  });

  test("a preview that the next one replaces, 20 times in a row, never leaves a frame that shows neither of them at rest", async ({ mainProcess }, testInfo) => {
    const window = mainProcess.window;
    const keyOf = (week: number): string => `document/notes.note/week-${String(week)}`;
    const itemOf = (week: number): Locator => window.locator(".nol-notes-list-item", { hasText: new RegExp(`^Meeting notes, week ${String(week)}$`, "u") });
    const contentOf = (week: number): string => `notes-note-week-${String(week)}`;
    await itemOf(1).click();
    await expect(window.locator(`[data-tab-content="${keyOf(1)}"] [data-fixture-content=${contentOf(1)}]`)).toBeVisible();
    const recorder = await TabSwitchRecorderFixture.startAsync(mainProcess, "week 01", keyOf(1));

    for (let week = 2; week <= PREVIEW_SWITCHES + 1; week++)
      await recorder.switchAsync(itemOf(week), `week ${String(week).padStart(2, "0")}`, keyOf(week), contentOf(week));

    await recorder.expectNoOtherFrameAsync(testInfo, Array.from({ length: PREVIEW_SWITCHES + 1 }, (_, index) => `week ${String(index + 1).padStart(2, "0")}`));
    await expect(window.locator("[data-tab-content^='document/notes.note/week-']")).toHaveCount(1);
    await mainProcess.checkpointAsync("tab-switch-frames-preview");
  });

  test.describe("with documents of two kinds", () => {
    test.use({ mainProcessDataFiles: { "modules/notes/feed": String.empty } });

    test("each note keeps the preceding page in view until its own data arrives", async ({ mainProcess }) => {
      const window = mainProcess.window;
      await expect(window.locator(`[data-tab-content="${feedKey}"] nol-notes-feed`)).toBeVisible();
      await window.evaluate(() => {
        globalThis.requestedNotes = [];
        globalThis.waitForNote = instance => new Promise(resolve => {
          globalThis.requestedNotes?.push(instance);
          globalThis.releaseNote = resolve;
        });
      });
      const recorder = await ShownPageRecorderFixture.startAsync(window, feedKey);
      const frames = [`${feedKey} shows ${feedKey}`];
      await expect.poll(() => recorder.readAsync()).toEqual(frames);
      for (const [key, previous] of [[lazyKey, feedKey], [noteKey, lazyKey]] as const) {
        await TabDragFixture.tab(window, key).click();
        frames.push(`${key} shows ${previous}`);
        await expect.poll(() => recorder.readAsync()).toEqual(frames);
        await expect.poll(() => window.evaluate(() => globalThis.requestedNotes?.at(-1))).toBe(key.split("/").at(-1));
        await window.evaluate(() => globalThis.releaseNote?.());
        frames.push(`${key} shows ${key}`);
        await expect.poll(() => recorder.readAsync()).toEqual(frames);
      }
      expect(await window.evaluate(() => globalThis.requestedNotes)).toEqual(["1", "2"]);
      await mainProcess.checkpointAsync("tab-switch-frames-ready");
    });

    test("a document's first tab keeps the page that was left until its own renders, and its second shows its page in the frame that selects it", async ({ mainProcess }) => {
      const window = mainProcess.window;
      await expect(window.locator(`[data-tab-content="${feedKey}"] nol-notes-feed`)).toBeVisible();
      await expect(window.locator("[data-tab-content^='document/notes.note/']")).toHaveCount(0);
      const recorder = await ShownPageRecorderFixture.startAsync(window, feedKey);
      const showsAsync = async (key: string): Promise<void> => {
        await TabDragFixture.tab(window, key).click();
        await expect.poll(async () => (await recorder.readAsync()).at(-1)).toBe(`${key} shows ${key}`);
      };
      await expect.poll(() => recorder.readAsync()).toEqual([`${feedKey} shows ${feedKey}`]);

      await showsAsync(lazyKey);
      const first = await recorder.takeAsync();
      await expect.poll(() => recorder.readAsync()).toEqual([`${lazyKey} shows ${lazyKey}`]);
      await showsAsync(noteKey);
      const second = await recorder.takeAsync();

      expect(first.filter(t => t !== `${lazyKey} shows ${feedKey}`)).toEqual([`${feedKey} shows ${feedKey}`, `${lazyKey} shows ${lazyKey}`]);
      expect(second).toEqual([`${lazyKey} shows ${lazyKey}`, `${noteKey} shows ${noteKey}`]);
      await mainProcess.checkpointAsync("tab-switch-frames-first");
    });
  });
});
