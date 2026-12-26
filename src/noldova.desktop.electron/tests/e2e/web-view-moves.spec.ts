/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Page } from "@playwright/test";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;
const pageKey = "document/pages.page/keeping";
const firstNote = "document/notes.note/1";
const secondNote = "document/notes.note/2";
const fill = `globalThis.isSame = true;
  document.getElementById("note").focus();
  document.execCommand("insertText", false, "half filled");
  scrollTo(0, 700);
  document.title`;
const read = "({ isSame: globalThis.isSame === true, text: document.getElementById('note')?.value, scroll: Math.round(scrollY), focused: document.activeElement?.id })";
const kept = { isSame: true, text: "half filled", scroll: 700, focused: "note" };
const film = `(async () => {
  const canvas = document.createElement("canvas");
  const paint = canvas.getContext("2d");
  const painting = setInterval(() => {
    paint.fillStyle = "rgb(" + Date.now() % 255 + " 0 0)";
    paint.fillRect(0, 0, 300, 150);
  }, 20);
  const sound = new AudioContext();
  const tone = sound.createOscillator();
  const output = sound.createMediaStreamDestination();
  tone.connect(output);
  tone.start();
  const recorder = new MediaRecorder(new MediaStream([...canvas.captureStream(30).getTracks(), ...output.stream.getTracks()]), { mimeType: "video/webm" });
  const parts = [];
  recorder.ondataavailable = t => {
    if (parts.push(t.data) === 15)
      recorder.stop();
  };
  const ended = new Promise(resolve => recorder.onstop = resolve);
  recorder.start(100);
  await ended;
  clearInterval(painting);
  await sound.close();
  const video = document.createElement("video");
  video.loop = true;
  video.src = URL.createObjectURL(new Blob(parts, { type: "video/webm" }));
  globalThis.film = video;
  globalThis.stops = [];
  for (const name of ["pause", "emptied", "error"])
    video.addEventListener(name, () => stops.push(name));
  document.body.prepend(video);
  await video.play();
  return stops.length;
})()`;

function pressAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, code): Promise<unknown> => {
    const [page] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (page === undefined)
      throw new Error("The window has no web view.");
    return page.executeJavaScript(code, true);
  }, script);
}

function isHeardAsync(mainProcess: MainProcessFixture): Promise<boolean | undefined> {
  return mainProcess.application.evaluate(({ webContents }) =>
    webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.isCurrentlyAudible());
}

async function dropAsync(window: Page, key: string, groupKey: string, direction: string, keys: readonly string[]): Promise<void> {
  await TabDragFixture.dragOntoPlateAsync(window, key, groupKey, direction);
  await window.mouse.up();
  await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, key))).toEqual(keys);
}

test.describe("a web page whose tab moves", () => {
  let sessions: WebViewSessionsFixture;
  let requests: string[];

  test.beforeEach(async ({ mainProcess }) => {
    requests = [];
    sessions = await WebViewSessionsFixture.startAsync(mainProcess, request => {
      requests.push(request.url ?? String.empty);
      return false;
    });
  });

  test.afterEach(async ({ mainProcess }) => {
    mainProcess.acceptFailures(unprotected);
    await sessions.stopAsync();
  });

  const openAsync = async (mainProcess: MainProcessFixture): Promise<Page> => {
    const window = mainProcess.window;
    await mainProcess.useViewportAsync(1280, 720);
    await sessions.showTwoPagesAsync();
    expect(await sessions.runAsync(fill)).toBe("Second");
    await expect.poll(() => sessions.runAsync(read)).toEqual(kept);
    requests = [];
    return window;
  };

  test("goes on running with its typed text, scroll and focus in a new group, back in another group as its group's last tab, while another tab splits its group, and through quick moves, and the site gets no request", async ({ mainProcess }) => {
    const window = await openAsync(mainProcess);
    const checkAsync = async (step: string): Promise<void> => {
      await expect.poll(() => sessions.runAsync(read), step).toEqual(kept);
      await expect.poll(async () => {
        const [page, group] = [await window.locator("webview").first().boundingBox(), await TabDragFixture.groupOf(window, pageKey).boundingBox()];
        if (Object.isNull(page) || Object.isNull(group))
          return false;
        return page.x >= group.x && page.x + page.width <= group.x + group.width && await sessions.runAsync("innerWidth") === Math.round(page.width);
      }, `${step}: the page fills its group`).toBe(true);
      await expect(window.locator(".nol-tab-content-place")).toHaveCount(0);
      expect(requests, step).toEqual([]);
    };

    await dropAsync(window, pageKey, firstNote, "Right", [pageKey]);
    await checkAsync("split");
    await mainProcess.checkpointAsync("web-view-moved");
    await dropAsync(window, pageKey, firstNote, "Center", [firstNote, secondNote, pageKey]);
    await checkAsync("last tab to another group");
    await dropAsync(window, firstNote, pageKey, "Left", [firstNote]);
    await checkAsync("another tab splits before it");
    await dropAsync(window, pageKey, firstNote, "Left", [pageKey]);
    await checkAsync("split before the others");
    await dropAsync(window, pageKey, secondNote, "Bottom", [pageKey]);
    await checkAsync("below another group");
    for (let round = 0; round < 3; round++) {
      await TabDragFixture.dragOntoPlateAsync(window, pageKey, firstNote, "Center");
      await window.mouse.up();
      await TabDragFixture.dragOntoPlateAsync(window, pageKey, secondNote, "Center");
      await window.mouse.up();
    }
    await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, pageKey))).toEqual([secondNote, pageKey]);
    await checkAsync("quick moves");
    await sessions.runAsync<null>("history.back(), null");
    await expect(sessions.title).toHaveText("First");
  });

  test("goes on playing its video with sound", async ({ mainProcess }) => {
    const window = await openAsync(mainProcess);
    await pressAsync(mainProcess, film);
    await expect.poll(() => isHeardAsync(mainProcess)).toBe(true);
    await sessions.runAsync<null>("stops.length = 0, null");
    const before = await sessions.runAsync<number>("film.getVideoPlaybackQuality().totalVideoFrames");

    await dropAsync(window, pageKey, firstNote, "Right", [pageKey]);
    await dropAsync(window, pageKey, firstNote, "Center", [firstNote, secondNote, pageKey]);

    await expect.poll(() => sessions.runAsync<number>("film.getVideoPlaybackQuality().totalVideoFrames")).toBeGreaterThan(before + 10);
    expect(await sessions.runAsync("({ paused: film.paused, stops })")).toEqual({ paused: false, stops: [] });
    expect(await isHeardAsync(mainProcess)).toBe(true);
    expect(requests).toEqual([]);
  });

  test("loads again with its typed text and scroll where the engine can't move an element in place", async ({ mainProcess }) => {
    await mainProcess.window.addInitScript(() => {
      Reflect.deleteProperty(Element.prototype, "moveBefore");
    });
    await mainProcess.window.reload();
    const window = await openAsync(mainProcess);
    await expect.poll(() => mainProcess.application.evaluate(({ webContents }) => {
      const history = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory;
      const state = history?.getAllEntries()[history.getActiveIndex()]?.pageState;
      return Buffer.from(state ?? "", "base64").includes(Buffer.from("half filled", "utf16le"));
    })).toBe(true);

    await dropAsync(window, pageKey, firstNote, "Right", [pageKey]);

    await expect.poll(() => sessions.runAsync(read)).toEqual({ ...kept, isSame: false, focused: expect.anything() });
    expect(requests).toContain("/second");
  });
});
