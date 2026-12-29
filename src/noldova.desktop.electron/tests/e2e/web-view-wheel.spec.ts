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

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { PinchFixture } from "./fixtures/pinch.fixture.ts";
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";

const host = "127.0.0.1";
const inPage = 60;
const inFrame = 300;
const start = 1000;
const drag = [6, 14, 22, 27, 25, 29];
const slowNotch = [1, 1, 1, 1];
const oneSentNotch = /^1\.(1|25)$/;

const test = base.extend<{ server: Server }>({
  server: async ({}, use) => {
    const server = createServer((request, response) => {
      const frame = request.url === "/frame" ? String.empty
        : `<iframe src="http://localhost:${request.socket.localPort}/frame" style="position:fixed;left:200px;top:0;width:200px;height:75px;border:0"></iframe>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Long</title><body style="margin:0;height:9000px">${frame}<script>
  addEventListener("mousemove", () => globalThis.hears = true);
  addEventListener("wheel", event => {
    globalThis.bound += event.cancelable ? 0 : 1;
    if (globalThis.isMap)
      event.preventDefault();
  }, { passive: false });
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

async function openAsync(mainProcess: MainProcessFixture, server: Server): Promise<void> {
  const { window } = mainProcess;
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  const origin = `http://${host}:${address.port}`;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
  await window.keyboard.press("Enter");
  await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, origin.replace(host, "localhost")]);
  expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/long` })).toEqual({ kind: "Started", origin: null });
  await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Long");
  await expectInputAsync(mainProcess);
}

async function expectInputAsync(mainProcess: MainProcessFixture): Promise<void> {
  await expect.poll(() => readFramesAsync(mainProcess, `scrollTo(0, ${start}); scrollY`)).toEqual([start, start]);
  await expect.poll(async () => {
    await moveAsync(mainProcess, inPage);
    await moveAsync(mainProcess, inFrame);
    return await readFramesAsync(mainProcess, "globalThis.hears === true");
  }, { message: "the page and its frame take input, which the engine drops until they painted" }).toEqual([true, true]);
}

function readFramesAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown[]> {
  return mainProcess.application.evaluate(async ({ webContents }, text) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return await Promise.all((shown?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript(text)));
  }, script);
}

function moveAsync(mainProcess: MainProcessFixture, x: number): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, left) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await shown?.debugger.sendCommand("Input.dispatchMouseEvent", { type: "mouseMoved", x: left, y: 30 });
  }, x);
}

async function holdAsync(mainProcess: MainProcessFixture, isHeld: boolean, x: number = inPage): Promise<void> {
  await moveAsync(mainProcess, x);
  await mainProcess.application.evaluate(({ webContents }, isDown) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    shown?.sendInputEvent({ type: isDown ? "keyDown" : "keyUp", keyCode: "Meta", modifiers: isDown ? ["meta"] : [] });
  }, isHeld);
  for (let round = 0; round < 4; round += 1)
    await readFramesAsync(mainProcess, "0");
}

function scrollAsync(mainProcess: MainProcessFixture, sizes: readonly number[], modifiers: readonly ("meta" | "control")[], x: number = inPage, isWheel: boolean = false): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, [all, held, left, isNotched]) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    for (const size of all)
      shown?.sendInputEvent({ type: "mouseWheel", x: left, y: 30, deltaX: 0, deltaY: size, wheelTicksY: isNotched ? Math.sign(size) : size / 40, hasPreciseScrollingDeltas: !isNotched, canScroll: true, modifiers: [...held] });
  }, [sizes, modifiers, x, isWheel] as const);
}

function resetByKeyAsync(mainProcess: MainProcessFixture, key: string = "0"): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, keyCode) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    shown?.sendInputEvent({ type: "keyDown", keyCode, modifiers: ["meta"] });
  }, key);
}

function runByPersonAsync(mainProcess: MainProcessFixture, script: string): Promise<void> {
  return mainProcess.application.evaluate(async ({ webContents }, text) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await shown?.mainFrame.executeJavaScript(`${text}; 0`, true);
  }, script);
}

async function expectScaleAsync(mainProcess: MainProcessFixture, scale: number, message: string): Promise<void> {
  await expect.poll(async () => (await readViewAsync(mainProcess)).scale, { message }).toBe(scale);
}

function zoomOutByKeyAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }) => {
    const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    shown?.sendInputEvent({ type: "keyDown", keyCode: "-", modifiers: ["control"] });
  });
}

async function pinchAsync(mainProcess: MainProcessFixture, scaleFactor: number, x: number = inPage): Promise<void> {
  await PinchFixture.pinchAsync(mainProcess, scaleFactor, x, 30, x === inFrame);
}

async function readViewAsync(mainProcess: MainProcessFixture, x: number = inPage): Promise<{ readonly scale: number; readonly x: number; readonly y: number }> {
  const [view] = await readFramesAsync(mainProcess, `(({ scale, pageLeft, pageTop }) => ({ scale: Math.round(scale * 10) / 10, x: Math.round(pageLeft + ${x} / scale), y: Math.round(pageTop + 30 / scale) }))(visualViewport)`);
  return view as { readonly scale: number; readonly x: number; readonly y: number };
}

async function expectHeldAsync(mainProcess: MainProcessFixture, scale: number, x: number = inPage): Promise<void> {
  await expect.poll(async () => {
    const view = await readViewAsync(mainProcess, x);
    const moved = Math.max(Math.abs(view.x - x), Math.abs(view.y - start - 30));
    return { scale: view.scale, moved: moved > 1 ? moved : 0 };
  }, { message: "the place under the fingers stays within a pixel" }).toEqual({ scale, moved: 0 });
}

async function beginScrollAsync(mainProcess: MainProcessFixture, distance: number): Promise<void> {
  const { window } = mainProcess;
  const place = await window.locator("webview").first().boundingBox();
  if (Object.isNull(place))
    throw new Error("The page has no place in the window.");
  const session = await window.context().newCDPSession(window);
  void session.send("Input.synthesizeScrollGesture", { x: place.x + inPage, y: place.y + 30, yDistance: distance, speed: 200, gestureSourceType: "mouse" }).catch(() => undefined);
}

async function endScrollAsync(mainProcess: MainProcessFixture): Promise<void> {
  await readFramesAsync(mainProcess, "globalThis.scrolledAt = performance.now()");
  await expect.poll(() => readFramesAsync(mainProcess, "performance.now() - globalThis.scrolledAt > 700"), { message: "the next scroll is one of its own" }).toEqual([true, true]);
}

async function expectZoomAsync(mainProcess: MainProcessFixture, zoom: string | RegExp): Promise<void> {
  await expect(mainProcess.window.locator("[data-fixture-content=pages-view-0]")).toHaveAttribute("data-zoom", zoom);
}

test.describe("a page that zooms by the wheel", () => {
  test("zooms in and out with Cmd and a mouse wheel or two fingers on a Mac, over the page and another site's frame, and doesn't scroll meanwhile", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Other systems zoom with Ctrl.");
    await openAsync(mainProcess, server);

    for (const x of [inPage, inFrame]) {
      await holdAsync(mainProcess, true, x);
      await scrollAsync(mainProcess, [40], ["meta"], x, true);
      await expectZoomAsync(mainProcess, "1.1");
      await endScrollAsync(mainProcess);
      await scrollAsync(mainProcess, drag, ["meta"], x);
      await expectZoomAsync(mainProcess, "1.5");
      await endScrollAsync(mainProcess);
      await scrollAsync(mainProcess, drag.map(t => -t), ["meta"], x);
      await expectZoomAsync(mainProcess, "1.1");
      await endScrollAsync(mainProcess);
      await scrollAsync(mainProcess, [-40], ["meta"], x, true);
      await expectZoomAsync(mainProcess, "1");
      expect(await readFramesAsync(mainProcess, "scrollY")).toEqual([start, start]);
      await holdAsync(mainProcess, false, x);
      await endScrollAsync(mainProcess);
    }
    await mainProcess.checkpointAsync("web-view-wheel-zoom");
  });

  test("zooms one step for each notch with Cmd and a mouse wheel that turns smoothly and slowly", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Other systems zoom with Ctrl.");
    await openAsync(mainProcess, server);

    await holdAsync(mainProcess, true);
    for (const [sizes, zoom] of [[slowNotch, "1.1"], [slowNotch, "1.25"], [slowNotch.map(t => -t), "1.1"]] as const) {
      await scrollAsync(mainProcess, sizes, ["meta"]);
      await expectZoomAsync(mainProcess, zoom);
      await endScrollAsync(mainProcess);
      await expectZoomAsync(mainProcess, zoom);
    }
    await holdAsync(mainProcess, false);
    expect(await readFramesAsync(mainProcess, "scrollY")).toEqual([start, start]);
    await mainProcess.checkpointAsync("web-view-wheel-slow");
  });

  test("leaves a scroll to the page without Cmd, one that began before Cmd, and one the page takes itself", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Other systems zoom with Ctrl.");
    await openAsync(mainProcess, server);

    await scrollAsync(mainProcess, drag, []);
    await expect.poll(() => readFramesAsync(mainProcess, "scrollY")).toEqual([start - 123, start]);
    await endScrollAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.bound = 0");
    await beginScrollAsync(mainProcess, 600);
    await expect.poll(async () => Number((await readFramesAsync(mainProcess, "scrollY"))[0]), { message: "the scroll begins" }).toBeLessThan(start - 123);
    await holdAsync(mainProcess, true);
    await expect.poll(() => readFramesAsync(mainProcess, "scrollY")).toEqual([start - 123 - 600, start]);
    expect((await readFramesAsync(mainProcess, "globalThis.bound"))[0], "the page can't stop a scroll that goes on").toBeGreaterThan(5);
    await expectZoomAsync(mainProcess, String.empty);
    await endScrollAsync(mainProcess);
    await readFramesAsync(mainProcess, "globalThis.isMap = true");
    await scrollAsync(mainProcess, drag, ["meta"]);
    await endScrollAsync(mainProcess);
    await expectZoomAsync(mainProcess, String.empty);
    await readFramesAsync(mainProcess, "globalThis.isMap = false");
    await scrollAsync(mainProcess, drag, ["meta"]);
    await expectZoomAsync(mainProcess, "1.25");
    await holdAsync(mainProcess, false);
    await endScrollAsync(mainProcess);
    const [before] = await readFramesAsync(mainProcess, "scrollY");
    await scrollAsync(mainProcess, drag, []);
    await expect.poll(async () => Number(before) - Number((await readFramesAsync(mainProcess, "scrollY"))[0])).toBeGreaterThan(90);
    await expectZoomAsync(mainProcess, "1.25");
    await mainProcess.checkpointAsync("web-view-wheel-scroll");
  });

  test("magnifies the page under two fingers that move apart on a Mac, over the page and another site's frame, and back to its normal size", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS magnifies.");
    await openAsync(mainProcess, server);

    for (const x of [inPage, inFrame]) {
      await pinchAsync(mainProcess, 2, x);
      await expectHeldAsync(mainProcess, 2, x);
      if (x === inPage)
        await mainProcess.checkpointAsync("web-view-magnified");
      await endScrollAsync(mainProcess);
      await pinchAsync(mainProcess, 0.2, x);
      await expectHeldAsync(mainProcess, 1, x);
      await endScrollAsync(mainProcess);
    }
    await pinchAsync(mainProcess, 3);
    await expectHeldAsync(mainProcess, 3);
    expect(await mainProcess.window.evaluate(() => visualViewport?.scale), "the window around the page stays as it is").toBe(1);
    expect(await readFramesAsync(mainProcess, "document.documentElement.getAttributeNames().length + document.getAnimations().length"), "the page sees no change").toEqual([0, 0]);
  });

  test("leaves two fingers to a page that takes them and to an agent, and starts each page at its normal size", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS magnifies.");
    await openAsync(mainProcess, server);

    await readFramesAsync(mainProcess, "globalThis.isMap = true; globalThis.turns = 0; addEventListener('wheel', () => globalThis.turns += 1)");
    await pinchAsync(mainProcess, 2);
    await expect.poll(async () => Number((await readFramesAsync(mainProcess, "globalThis.turns"))[0]), { message: "the page hears the fingers" }).toBeGreaterThan(5);
    await endScrollAsync(mainProcess);
    expect((await readViewAsync(mainProcess)).scale).toBe(1);
    await readFramesAsync(mainProcess, "globalThis.isMap = false");
    await pinchAsync(mainProcess, 2);
    await expect.poll(async () => (await readViewAsync(mainProcess)).scale).toBe(2);
    const [address] = await readFramesAsync(mainProcess, "location.href");
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: String(address).replace(host, "localhost").replace("/long", "/other") })).toEqual({ kind: "Started", origin: null });
    await expect.poll(() => readFramesAsync(mainProcess, "location.pathname")).toEqual(["/other", "/frame"]);
    await expect.poll(async () => (await readViewAsync(mainProcess)).scale).toBe(1);
    await expect.poll(async () => {
      await pinchAsync(mainProcess, 1.5);
      return (await readViewAsync(mainProcess)).scale;
    }, { message: "another site's page is magnified too" }).toBeGreaterThan(1);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: String(address) });
    await expect.poll(() => readFramesAsync(mainProcess, "location.pathname")).toEqual(["/long", "/frame"]);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.wheel", { view: 0, x: inPage, y: 30, delta: -120, modifiers: 2 });
    await endScrollAsync(mainProcess);
    expect((await readViewAsync(mainProcess)).scale, "an agent's wheel with Ctrl magnifies nothing").toBe(1);
  });

  test("zooms with Cmd, resets with Cmd and 0 and takes a click where an element shows while two fingers have magnified the page", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS magnifies.");
    await openAsync(mainProcess, server);
    await readFramesAsync(mainProcess, "if (self === top) document.body.insertAdjacentHTML('beforeend', '<button style=\"position:absolute;left:70px;top:1020px;width:40px;height:20px\" onclick=\"globalThis.isPressed = true\">Go</button>')");

    await pinchAsync(mainProcess, 2);
    await expectHeldAsync(mainProcess, 2);
    await mainProcess.application.evaluate(async ({ webContents }) => {
      const [shown] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (shown === undefined)
        return;
      const { result } = await shown.debugger.sendCommand("Runtime.evaluate", { expression: "document.querySelector('button')" });
      const { quads: [[left, top]] } = await shown.debugger.sendCommand("DOM.getContentQuads", { objectId: result.objectId });
      for (const type of ["mousePressed", "mouseReleased"])
        await shown.debugger.sendCommand("Input.dispatchMouseEvent", { type, x: left + 5, y: top + 5, button: "left", clickCount: 1 });
    });
    await expect.poll(async () => (await readFramesAsync(mainProcess, "globalThis.isPressed === true"))[0]).toBe(true);
    await holdAsync(mainProcess, true);
    await scrollAsync(mainProcess, [40], ["meta"], inPage, true);
    await expectZoomAsync(mainProcess, "1.1");
    await endScrollAsync(mainProcess);
    expect((await readViewAsync(mainProcess)).scale).toBe(2);
    await pinchAsync(mainProcess, 1.5);
    await expect.poll(async () => (await readViewAsync(mainProcess)).scale, { message: "neither the zoom nor the size so far changes how far the fingers go" }).toBe(3);
    await resetByKeyAsync(mainProcess);
    await expectZoomAsync(mainProcess, "1");
    await expect.poll(async () => (await readViewAsync(mainProcess)).scale).toBe(1);
  });

  test("takes a magnified page back to its normal size with a key of the module's own that sets the zoom to 100%", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS magnifies.");
    await openAsync(mainProcess, server);
    await pinchAsync(mainProcess, 2);
    await expectScaleAsync(mainProcess, 2, "the page is magnified");
    await endScrollAsync(mainProcess);

    await resetByKeyAsync(mainProcess, "F8");

    await expectScaleAsync(mainProcess, 1, "the module's key brings it back");
  });

  for (const { way, script, before, after, kept } of [
    { way: "a reload", script: "location.reload()", before: "0", after: "performance.getEntriesByType('navigation')[0].type === 'reload'", kept: 2 },
    { way: "a page that takes its place", script: "location.replace('/other')", before: "0", after: "location.pathname === '/other'", kept: 1 },
    { way: "going back within the site", script: "history.back()", before: "location.href = '/other'", after: "location.pathname === '/long'", kept: 2 },
    { way: "going back within the page", script: "history.back()", before: "history.pushState(null, '', '/route')", after: "location.pathname === '/long'", kept: 2 }
  ])
    test(`goes on from the size the engine gives a page after ${way}, for the fingers and for Cmd and 0`, async ({ mainProcess, server }) => {
      test.skip(!ShellKeysFixture.isMac, "Only macOS magnifies.");
      await openAsync(mainProcess, server);
      await pinchAsync(mainProcess, 2);
      await expectScaleAsync(mainProcess, 2, "the page is magnified");
      await endScrollAsync(mainProcess);
      if (before !== "0") {
        await runByPersonAsync(mainProcess, before);
        await expect.poll(async () => (await readFramesAsync(mainProcess, `!(${after})`))[0]).toBe(true);
        await expectInputAsync(mainProcess);
        await resetByKeyAsync(mainProcess);
        await expectScaleAsync(mainProcess, 1, "the next entry is at its normal size");
      }

      await runByPersonAsync(mainProcess, script);
      await expect.poll(async () => (await readFramesAsync(mainProcess, after))[0]).toBe(true);
      await expectInputAsync(mainProcess);
      await expectScaleAsync(mainProcess, kept, "the size the engine gives the page");
      await pinchAsync(mainProcess, 1.5);
      await expectScaleAsync(mainProcess, kept * 1.5, "the fingers go on from there");
      await endScrollAsync(mainProcess);
      await resetByKeyAsync(mainProcess);
      await expectScaleAsync(mainProcess, 1, "Cmd and 0 bring it back");
    });

  test("goes on from the size a page has in full screen and after it, for the fingers and for Cmd and 0", async ({ mainProcess, server }) => {
    test.skip(!ShellKeysFixture.isMac, "Only macOS magnifies.");
    await openAsync(mainProcess, server);
    await pinchAsync(mainProcess, 2);
    await expectScaleAsync(mainProcess, 2, "the page is magnified");
    await endScrollAsync(mainProcess);

    await runByPersonAsync(mainProcess, "addEventListener('click', () => void document.documentElement.requestFullscreen(), { once: true })");
    const place = await mainProcess.window.locator("webview").first().boundingBox();
    await mainProcess.window.mouse.click((place?.x ?? 0) + inPage, (place?.y ?? 0) + 30);
    await expect.poll(async () => (await readFramesAsync(mainProcess, "document.fullscreenElement !== null"))[0]).toBe(true);
    await expectScaleAsync(mainProcess, 1, "full screen shows the page at its normal size");
    await runByPersonAsync(mainProcess, "document.exitFullscreen()");
    await expect.poll(async () => (await readFramesAsync(mainProcess, "document.fullscreenElement === null"))[0]).toBe(true);
    await expect.poll(() => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(t => t.isFullScreen()))).toBe(false);
    await endScrollAsync(mainProcess);
    const { scale } = await readViewAsync(mainProcess);
    await pinchAsync(mainProcess, 1.5);
    await expectScaleAsync(mainProcess, scale * 1.5, "the fingers go on from the size the page has now");
    await endScrollAsync(mainProcess);
    await resetByKeyAsync(mainProcess);
    await expectScaleAsync(mainProcess, 1, "Cmd and 0 bring it back");
  });

  test("zooms with Ctrl and the person's wheel as the engine tells it on Windows and Linux, and not with an agent's", async ({ mainProcess, server }) => {
    test.skip(ShellKeysFixture.isMac, "A Mac zooms with Cmd.");
    await openAsync(mainProcess, server);

    await scrollAsync(mainProcess, [40], ["control"], inPage, true);
    await expectZoomAsync(mainProcess, oneSentNotch);
    await endScrollAsync(mainProcess);
    await scrollAsync(mainProcess, [-40], ["control"], inPage, true);
    await expectZoomAsync(mainProcess, "1");
    await mainProcess.checkpointAsync("web-view-wheel-ctrl");

    await readFramesAsync(mainProcess, "globalThis.turns = []; addEventListener('wheel', event => globalThis.turns.push(event.ctrlKey))");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.wheel", { view: 0, x: inPage, y: 30, delta: -120, modifiers: 2 });
    await expect.poll(() => readFramesAsync(mainProcess, "globalThis.turns"), { message: "the page hears the agent's wheel with its Ctrl" }).toEqual([[true], []]);
    await zoomOutByKeyAsync(mainProcess);
    await expectZoomAsync(mainProcess, "0.9");
  });
});
