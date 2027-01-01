/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";

import type { Locator, Page } from "@playwright/test";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { PinchFixture } from "./fixtures/pinch.fixture.ts";
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

type Button = "back" | "forward";

const host = "127.0.0.1";
const inPage = 60;
const inFrame = 300;
const titles = ["One", "Two", "Three"];
const paneNames: ReadonlyMap<number, string> = new Map([[0, "pages-page-1"], [2, "pages-page-saving"]]);
const besideView = 2;
const backKey = ShellKeysFixture.isMac ? "Meta+BracketLeft" : "Alt+ArrowLeft";
const forwardKey = ShellKeysFixture.isMac ? "Meta+BracketRight" : "Alt+ArrowRight";

const test = base.extend<{ server: Server }>({
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      const title = request.url?.slice(1).split("?")[0] ?? String.empty;
      const frame = title === "frame" ? String.empty
        : `<iframe src="http://localhost:${request.socket.localPort}/frame" style="position:absolute;left:200px;top:0;width:200px;height:75px;border:0"></iframe>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>${title}</title><body style="margin:0"><p style="margin:0">${title}</p>${frame}<script>
  globalThis.held = 0;
  const hold = event => {
    const isOther = event.shiftKey || event.ctrlKey;
    if (!globalThis.isHolding || (globalThis.isHolding === "other") !== isOther || (event.type === "mouseup" ? event.button < 3 : event.repeat || !/^(Arrow|Bracket)/.test(event.code)))
      return;
    event.preventDefault();
    globalThis.held += 1;
  };
  document.addEventListener("mousemove", () => globalThis.hears = true);
  document.addEventListener("mouseup", hold);
  document.addEventListener("keydown", hold);
</script>`);
    });
    server.listen(0);
    await once(server, "listening");
    await use(server);
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});

function readOrigin(server: Server): string {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return `http://${host}:${address.port}`;
}

function paneOf(mainProcess: MainProcessFixture, view: number): Locator {
  const { window } = mainProcess;
  return window.locator("nol-pages-page").filter({ has: window.locator(`[data-fixture-content=${paneNames.get(view) ?? "none"}]`) });
}

async function openAsync(mainProcess: MainProcessFixture, server: Server): Promise<void> {
  const window = mainProcess.window;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await runCommandAsync(window, "Open the page", "desktop.commands/pages.openPage");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await visitAsync(mainProcess, readOrigin(server), 0);
}

async function openBesideAsync(mainProcess: MainProcessFixture, server: Server): Promise<void> {
  const window = mainProcess.window;
  await window.locator("[data-fixture-button=pages-watch]").focus();
  await runCommandAsync(window, "Open the saving page", "desktop.commands/pages.openSaving");
  await expect(paneOf(mainProcess, besideView).locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await runCommandAsync(window, "Split the tab right", "desktop.commands/desktop.splitTabRight");
  await expect(paneOf(mainProcess, 0)).toBeVisible();
  await expect(paneOf(mainProcess, besideView)).toBeVisible();
  await visitAsync(mainProcess, readOrigin(server), besideView);
}

async function runCommandAsync(window: Page, title: string, name: string): Promise<void> {
  await CommandSearchFixture.searchAsync(window, title);
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", name);
  await window.keyboard.press("Enter");
}

async function visitAsync(mainProcess: MainProcessFixture, origin: string, view: number): Promise<void> {
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [origin, origin.replace(host, "localhost")]);
  for (const title of titles) {
    await clickPageAsync(mainProcess, view);
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view, url: `${origin}/${title}?${view}` })).toEqual({ kind: "Started", origin: null });
    await expectShownAsync(mainProcess, title, view);
  }
}

async function expectShownAsync(mainProcess: MainProcessFixture, title: string, view: number = 0): Promise<void> {
  await expect(paneOf(mainProcess, view).locator("[data-fixture-content=pages-view-0]")).toHaveText(title);
  const isShown = `document.readyState === "complete" && globalThis.held === 0 && (self !== top || document.title === "${title}") && ${ViewPressFixture.PAINTED}`;
  await expect.poll(() => readFramesAsync(mainProcess, isShown, view)).toEqual([true, true]);
}

function readFramesAsync(mainProcess: MainProcessFixture, script: string, view: number = 0): Promise<unknown[]> {
  return mainProcess.application.evaluate(async ({ webContents }, [text, index]) => {
    const shown = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index];
    return await Promise.all((shown?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript(text)));
  }, [script, view] as const);
}

async function placeAsync(mainProcess: MainProcessFixture, x: number, view: number = 0): Promise<IPoint> {
  const box = await paneOf(mainProcess, view).locator("webview").first().boundingBox();
  if (Object.isNull(box))
    throw new Error("The page's view has no box.");
  return { x: Math.round(box.x + x), y: Math.round(box.y + 30) };
}

async function clickPageAsync(mainProcess: MainProcessFixture, view: number = 0): Promise<void> {
  const place = await placeAsync(mainProcess, inPage, view);
  await mainProcess.window.mouse.click(place.x, place.y);
}

async function expectHearsAsync(mainProcess: MainProcessFixture, view: number = 0): Promise<void> {
  await expect.poll(async () => {
    await mainProcess.application.evaluate(async ({ webContents }, [index, ...places]) => {
      const shown = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index];
      for (const x of places)
        await shown?.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 30 });
    }, [view, inPage, inFrame] as const);
    return await readFramesAsync(mainProcess, "globalThis.hears === true", view);
  }, { message: "the page and its frame take the person's input, which the engine drops until they painted" }).toEqual([true, true]);
}

function pressInPageAsync(mainProcess: MainProcessFixture, button: Button, x: number = inPage, view: number = 0): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, [name, left, index]) => {
    const shown = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index];
    for (const type of ["mousePressed", "mouseReleased"])
      await shown?.debugger.sendCommand("Input.dispatchMouseEvent", { type, x: left, y: 30, button: name, clickCount: 1 });
  }, [button, x, view] as const);
}

function swipeInPageAsync(mainProcess: MainProcessFixture, amounts: readonly number[], x: number = inPage): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, [left = 0, ...sizes]) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    for (const size of sizes)
      shown?.sendInputEvent({ type: "mouseWheel", x: left, y: 30, deltaX: -size, deltaY: 0, hasPreciseScrollingDeltas: true, canScroll: true });
  }, [x, ...amounts]);
}

function swipeInFrameAsync(mainProcess: MainProcessFixture, amount: number): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, [x, deltaX]) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await shown?.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mouseWheel", x, y: 30, deltaX, deltaY: 0 });
  }, [inFrame, amount] as const);
}

async function swipeToArrowAsync(mainProcess: MainProcessFixture, amount: number, glyph: string): Promise<void> {
  await expect.poll(async () => {
    await swipeInPageAsync(mainProcess, [amount]);
    return mainProcess.window.locator(".nol-swipe-arrow").allTextContents();
  }, { message: "the arrow shows before the swipe ends", intervals: [10] }).toEqual([glyph]);
}

async function widenAsync(mainProcess: MainProcessFixture, scrolled: number): Promise<void> {
  await readFramesAsync(mainProcess, `if (self === top) {
    Object.assign(document.body.style, { width: "4000px", height: "50px" });
    document.querySelector("iframe").style.left = "${scrolled + 200}px";
    scrollTo(${scrolled}, 0);
  }
  globalThis.hears = false`);
  await expect.poll(() => readFramesAsync(mainProcess, `self !== top || scrollX === ${scrolled}`)).toEqual([true, true]);
  await expectHearsAsync(mainProcess);
}

async function endSwipeAsync(mainProcess: MainProcessFixture): Promise<void> {
  await readFramesAsync(mainProcess, "globalThis.swipedAt = performance.now()");
  await expect.poll(() => readFramesAsync(mainProcess, "performance.now() - globalThis.swipedAt > 400"), { message: "the next scroll is a swipe of its own" }).toEqual([true, true]);
}

async function pressInWindowAsync(mainProcess: MainProcessFixture, button: Button, place: Locator): Promise<void> {
  const box = await place.boundingBox();
  if (Object.isNull(box))
    throw new Error("The pane's part has no box.");
  const session = await mainProcess.window.context().newCDPSession(mainProcess.window);
  try {
    for (const type of ["mousePressed", "mouseReleased"] as const)
      await session.send("Input.dispatchMouseEvent", { type, x: box.x + 10, y: box.y + box.height / 2, button, clickCount: 1 });
  }
  finally {
    await session.detach();
  }
}

function pressKeyInPageAsync(mainProcess: MainProcessFixture, action: Button, isOther: boolean = false): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, [name, hasMore]) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const isMac = process.platform === "darwin";
    const keyCode = isMac ? name === "back" ? "[" : "]" : name === "back" ? "Left" : "Right";
    for (const type of ["keyDown", "keyUp"] as const)
      first?.sendInputEvent({ type, keyCode, modifiers: [isMac ? "meta" : "alt", ...hasMore ? [isMac ? "control" as const : "shift" as const] : []] });
  }, [action, isOther] as const);
}

function hearAnswersAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await first?.debugger.sendCommand("Runtime.evaluate", { expression: "new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))", awaitPromise: true });
  });
}

async function tellFromSystemAsync(mainProcess: MainProcessFixture, event: "app-command" | "swipe", value: string, x: number, y: number): Promise<void> {
  const page = await mainProcess.window.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  await mainProcess.application.evaluate(({ BrowserWindow, screen }, [name, detail, left, top]) => {
    const window = BrowserWindow.getAllWindows().find(t => t.isVisible());
    if (window === undefined)
      return;
    const bounds = window.getContentBounds();
    const read = screen.getCursorScreenPoint;
    screen.getCursorScreenPoint = () => ({ x: bounds.x + left * bounds.width, y: bounds.y + top * bounds.height });
    try {
      window.emit(name, { preventDefault: () => undefined }, detail);
    }
    finally {
      screen.getCursorScreenPoint = read;
    }
  }, [event, value, x / page.width, y / page.height] as const);
}

test.describe("a pane that moves through its own history", () => {
  test("goes one page back or forward for each press of the mouse's side buttons, over the page, another site's frame in it and the pane around it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);

    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "back");
    await expectShownAsync(mainProcess, "Two");
    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "back", inFrame);
    await expectShownAsync(mainProcess, "One");
    await pressInPageAsync(mainProcess, "forward");
    await expectShownAsync(mainProcess, "Two");
    await pressInWindowAsync(mainProcess, "forward", mainProcess.window.locator(".nol-pages-page-title"));
    await expectShownAsync(mainProcess, "Three");
    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "forward");
    await pressInWindowAsync(mainProcess, "forward", mainProcess.window.locator("[data-fixture-content=pages-address]"));
    await pressInWindowAsync(mainProcess, "back", mainProcess.window.locator("[data-fixture-content=pages-address]"));
    await expectShownAsync(mainProcess, "Two");
    await mainProcess.checkpointAsync("web-view-history-buttons");
  });

  test("stays at the first page the pane showed, since the empty page a view starts at isn't in its history", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    for (const title of ["Two", "One"]) {
      await expectHearsAsync(mainProcess);
      await pressInPageAsync(mainProcess, "back");
      await expectShownAsync(mainProcess, title);
    }

    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "back");
    if (ShellKeysFixture.isMac) {
      await swipeInPageAsync(mainProcess, [-90, -90, -90]);
      await endSwipeAsync(mainProcess);
      await expectShownAsync(mainProcess, "One");
    }
    await pressInPageAsync(mainProcess, "forward");

    await expectShownAsync(mainProcess, "Two");
    await mainProcess.checkpointAsync("web-view-history-first");
  });

  test("goes one page back or forward for a swipe with two fingers on a Mac, unless it comes back, the page scrolls sideways itself or the Mac's setting is off", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS has this swipe.");
    await openAsync(mainProcess, server);

    await expectHearsAsync(mainProcess);
    await swipeToArrowAsync(mainProcess, -90, "arrow_back");
    await expectShownAsync(mainProcess, "Two");
    await expect(mainProcess.window.locator(".nol-swipe-arrow")).toHaveCount(0);
    await expectHearsAsync(mainProcess);
    await swipeInPageAsync(mainProcess, [90, 90, 90]);
    await expectShownAsync(mainProcess, "Three");
    await expectHearsAsync(mainProcess);
    await swipeInPageAsync(mainProcess, [-90, -90, -90, 90, 90]);
    await endSwipeAsync(mainProcess);
    await readFramesAsync(mainProcess, "Object.assign(document.body.style, { width: \"4000px\", height: \"50px\" }); scrollTo(1000, 0)");
    await expect.poll(() => readFramesAsync(mainProcess, "scrollX")).toEqual([1000, expect.any(Number)]);
    await swipeInPageAsync(mainProcess, [-90, -90, -90]);
    await expect.poll(() => readFramesAsync(mainProcess, "scrollX")).toEqual([730, expect.any(Number)]);
    await endSwipeAsync(mainProcess);
    await widenAsync(mainProcess, 20);
    await swipeInPageAsync(mainProcess, [-90, -90, -90]);
    await expect.poll(() => readFramesAsync(mainProcess, "self === top ? scrollX : 0")).toEqual([0, 0]);
    await endSwipeAsync(mainProcess);
    await expectShownAsync(mainProcess, "Three");
    await readFramesAsync(mainProcess, "document.body.removeAttribute(\"style\"); scrollTo(0, 0)");
    await expectShownAsync(mainProcess, "Three");
    await swipeInPageAsync(mainProcess, [-90, -90, -90]);
    await expectShownAsync(mainProcess, "Two");
    await expectHearsAsync(mainProcess);
    await mainProcess.application.evaluate(({ systemPreferences }) => systemPreferences.registerDefaults({ AppleEnableSwipeNavigateWithScrolls: false }));
    await swipeInPageAsync(mainProcess, [-90, -90, -90]);
    await endSwipeAsync(mainProcess);
    await expectShownAsync(mainProcess, "Two");
    expect(await readFile(path.join(mainProcess.dataDirectory, "logs", "main.log"), "utf8"), "the app hears the fingers").not.toContain("doesn't hear when fingers leave");
    await mainProcess.checkpointAsync("web-view-history-swipe");
  });

  test("scrolls a magnified page to its edge for a swipe on a Mac before the next one goes back", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS has this swipe.");
    await openAsync(mainProcess, server);
    await expectHearsAsync(mainProcess);
    await PinchFixture.pinchAsync(mainProcess, 2, 120, 30);
    await expect.poll(async () => Number((await readFramesAsync(mainProcess, "visualViewport.offsetLeft"))[0])).toBeGreaterThan(40);
    await endSwipeAsync(mainProcess);

    await swipeInPageAsync(mainProcess, [-90, -90, -90]);
    await expect.poll(async () => (await readFramesAsync(mainProcess, "visualViewport.offsetLeft"))[0]).toBe(0);
    await endSwipeAsync(mainProcess);
    await expectShownAsync(mainProcess, "Three");
    await swipeInPageAsync(mainProcess, [-90, -90, -90]);

    await expectShownAsync(mainProcess, "Two");
  });

  test("goes one page back for a swipe over another site's frame on a Mac, unless the page around it can scroll on that way", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS has this swipe.");
    await openAsync(mainProcess, server);

    await expectHearsAsync(mainProcess);
    await swipeInPageAsync(mainProcess, [-90, -90, -90], inFrame);
    await expectShownAsync(mainProcess, "Two");
    await widenAsync(mainProcess, 1000);
    await swipeInPageAsync(mainProcess, [-90, -90, -90], inFrame);
    await expect.poll(() => readFramesAsync(mainProcess, "self === top ? scrollX : 730")).toEqual([730, 730]);
    await endSwipeAsync(mainProcess);
    await expectShownAsync(mainProcess, "Two");
    await widenAsync(mainProcess, 20);
    await swipeInPageAsync(mainProcess, [-90, -90, -90], inFrame);
    await expect.poll(() => readFramesAsync(mainProcess, "self === top ? scrollX : 0")).toEqual([0, 0]);
    await endSwipeAsync(mainProcess);
    await expectShownAsync(mainProcess, "Two");
    await widenAsync(mainProcess, 0);
    await swipeInPageAsync(mainProcess, [-90, -90, -90], inFrame);
    await expectShownAsync(mainProcess, "One");
    await mainProcess.checkpointAsync("web-view-history-swipe-frame");
  });

  test("goes one page back for a swipe that another site's frame hears on a Mac, and stays when the page around it can scroll on that way", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS has this swipe.");
    await openAsync(mainProcess, server);

    await expectHearsAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.wheels = 0; addEventListener(\"wheel\", () => globalThis.wheels += 1)");
    await swipeInFrameAsync(mainProcess, -10);
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.wheels"), { message: "the frame hears the scroll, not the page around it" }).toEqual([0, 1]);
    await endSwipeAsync(mainProcess);
    await swipeInFrameAsync(mainProcess, -300);
    await expectShownAsync(mainProcess, "Two");
    await widenAsync(mainProcess, 1000);
    await swipeInFrameAsync(mainProcess, -300);
    await endSwipeAsync(mainProcess);
    await expectShownAsync(mainProcess, "Two");
    await mainProcess.checkpointAsync("web-view-history-swipe-heard-in-frame");
  });

  test("leaves a press to the page or the frame that handles it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await pressInPageAsync(mainProcess, "back");
    await expectShownAsync(mainProcess, "Two");
    await expectHearsAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.isHolding = true");

    await pressInPageAsync(mainProcess, "back");
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([1, 0]);
    await pressInPageAsync(mainProcess, "back", inFrame);
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([1, 1]);
    await clickPageAsync(mainProcess);
    await pressKeyInPageAsync(mainProcess, "back");
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([2, 1]);
    await readFramesAsync(mainProcess, "globalThis.isHolding = false; globalThis.held = 0");
    await pressInPageAsync(mainProcess, "forward");

    await expectShownAsync(mainProcess, "Three");
    await mainProcess.checkpointAsync("web-view-history-held");
  });

  test("takes no other key for one of these, whichever of them the page handles", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await expectHearsAsync(mainProcess);
    await clickPageAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.isHolding = true");

    await pressKeyInPageAsync(mainProcess, "back", true);
    await pressKeyInPageAsync(mainProcess, "back");
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([1, 0]);
    await hearAnswersAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.isHolding = \"other\"; globalThis.held = 0");
    await pressKeyInPageAsync(mainProcess, "back", true);
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.held")).toEqual([1, 0]);
    await readFramesAsync(mainProcess, "globalThis.held = 0; globalThis.isHolding = false");
    await pressKeyInPageAsync(mainProcess, "back");

    await expectShownAsync(mainProcess, "Two");
    await mainProcess.checkpointAsync("web-view-history-other-keys");
  });

  test("moves the pane under the mouse and not the one with the focus beside it", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    await openBesideAsync(mainProcess, server);
    const titleOf = (view: number): Locator => paneOf(mainProcess, view).locator(".nol-pages-page-title");
    const expectBothAsync = async (first: string, beside: string): Promise<void> => {
      await expectShownAsync(mainProcess, first);
      await expectShownAsync(mainProcess, beside, besideView);
    };

    await clickPageAsync(mainProcess);
    await expectHearsAsync(mainProcess, besideView);
    await pressInPageAsync(mainProcess, "back", inPage, besideView);
    await expectBothAsync("Three", "Two");
    await clickPageAsync(mainProcess, besideView);
    await expectHearsAsync(mainProcess);
    await pressInPageAsync(mainProcess, "back");
    await expectBothAsync("Two", "Two");
    await clickPageAsync(mainProcess);
    await pressInWindowAsync(mainProcess, "back", titleOf(besideView));
    await expectBothAsync("Two", "One");
    await clickPageAsync(mainProcess, besideView);
    await pressInWindowAsync(mainProcess, "forward", titleOf(0));
    await expectBothAsync("Three", "One");
    await clickPageAsync(mainProcess);
    const { x, y } = await placeAsync(mainProcess, inPage, besideView);
    await tellFromSystemAsync(mainProcess, "swipe", "right", x, y);
    await expectBothAsync("Three", "Two");

    await pressInWindowAsync(mainProcess, "back", mainProcess.window.locator("[data-fixture-content=notes-list]"));
    await tellFromSystemAsync(mainProcess, "swipe", "left", 1, 1);
    await pressInWindowAsync(mainProcess, "forward", titleOf(besideView));
    await expectBothAsync("Three", "Three");
    await mainProcess.checkpointAsync("web-view-history-beside");
  });

  test("goes back and forward by the system's keys from the page and the pane, never on to the app's own Back, and leaves a text field its keys", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    const { window } = mainProcess;

    await clickPageAsync(mainProcess);
    await pressKeyInPageAsync(mainProcess, "back");
    await expectShownAsync(mainProcess, "Two");
    await window.locator("[data-fixture-button=pages-watch]").focus();
    await window.keyboard.press(backKey);
    await expectShownAsync(mainProcess, "One");
    await window.keyboard.press(forwardKey);
    await expectShownAsync(mainProcess, "Two");
    await window.locator("[data-fixture-content=pages-address]").focus();
    await window.keyboard.press(forwardKey);
    await window.locator("[data-fixture-button=pages-watch]").focus();
    if (!ShellKeysFixture.isMac)
      await window.keyboard.press(forwardKey);

    await expectShownAsync(mainProcess, "Three");
    await mainProcess.checkpointAsync("web-view-history-keys");
  });

  test("goes back and forward as the system tells it, for the pane under the mouse and no other place", async ({ mainProcess, server }) => {
    await openAsync(mainProcess, server);
    const { x, y } = await placeAsync(mainProcess, inPage);

    await tellFromSystemAsync(mainProcess, "swipe", "left", 1, 1);
    await tellFromSystemAsync(mainProcess, "swipe", "left", x, y);
    await expectShownAsync(mainProcess, "Two");
    await tellFromSystemAsync(mainProcess, "app-command", "browser-forward", x, y);
    if (process.platform === "win32")
      await expectShownAsync(mainProcess, "Three");
    else
      await tellFromSystemAsync(mainProcess, "swipe", "right", x, y);

    await expectShownAsync(mainProcess, "Three");
    await mainProcess.checkpointAsync("web-view-history-system");
  });
});
