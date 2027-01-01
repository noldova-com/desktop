/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";

import "@noldova/context.core";

import { ServerNotListeningException } from "./exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { DeveloperToolsFixture } from "./fixtures/developer-tools.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

test.describe("developer tools", () => {
  const command = "Open the inspecting page";

  test.beforeEach(() => {
    test.setTimeout(180000);
  });

  test("Inspect selects the pressed element, in a zoomed page and a frame of its site too, and another site's frame as a whole, and the key opens and closes the tools", async (
    { mainProcess }, testInfo) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const inspectAsync = async (x: number, y: number): Promise<void> => {
      await expect(async () => {
        if (await menus.menu.isVisible())
          await menus.closeAsync();
        expect(await menus.showAsync(x, y)).toContain("Inspect");
      }).toPass({ timeout: 20000 });
      await menus.menu.getByRole("menuitem", { name: "Inspect", exact: true }).click();
      await tools.waitUntilOpenAsync();
    };

    await inspectAsync(200, 12);
    await expect.poll(() => tools.readSelectionAsync()).toContain("id=\"field\"");
    expect(await tools.readTitlesAsync()).toHaveLength(1);
    expect(await tools.dockAsync(await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty, "Window")).toBe(true);
    await expect.poll(() => tools.readTitlesAsync()).toContain("Developer tools - Menus");
    await inspectAsync(30, 50);
    await expect.poll(() => tools.readSelectionAsync()).toContain("/dot.png");
    expect(await tools.countAsync()).toBe(1);

    const frames = [{ origin: menus.origin, selected: "id=\"plain\"" }, { origin: menus.otherOrigin, selected: "id=\"added\"" }];
    for (const { origin, selected } of frames) {
      const frame = await menus.addFrameAsync(origin);
      await expect(async () => {
        expect((await menus.askAsync(12, 12, true)).readString("frame")).toBe(frame);
      }).toPass({ timeout: 20000 });
      await inspectAsync(12, 12);
      await expect.poll(() => tools.readSelectionAsync()).toContain(selected);
    }
    await menus.readAsync("document.getElementById(\"added\").remove(); true");

    expect(await tools.pressAsync("F12")).toBe(true);
    await tools.waitUntilClosedAsync();
    await menus.zoomAsync(1.5);
    await inspectAsync(300, 18);
    await expect.poll(() => tools.readSelectionAsync()).toContain("id=\"field\"");
    await menus.zoomAsync(1);
    await testInfo.attach("developer-tools", { body: await tools.captureAsync(), contentType: "image/png" });

    await tools.pressInPageAsync("F12");
    await tools.waitUntilClosedAsync();
    await tools.pressInPageAsync("F12");
    await tools.waitUntilOpenAsync();
    await expect(window.locator("[data-fixture-content=pages-content]")).toHaveAttribute("data-tools", "true");
    await mainProcess.checkpointAsync("developer-tools-open");
    const tab = window.locator("nol-tab[data-tab-key='document/pages.page/inspecting']");
    await tab.click();
    await tab.locator(".nol-tab-close").click();
    await tools.waitUntilClosedAsync();
  });

  test("the tools stand beside their page in the app's window, behind its menus, go away with the page, and move to a window of their own and back", async ({ mainProcess }) => {
    await mainProcess.fitViewportAsync();
    const tools = new DeveloperToolsFixture(mainProcess);
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    const area = window.locator(".nol-web-view-tools");
    const expectPlaceAsync = async (): Promise<void> => {
      await expect.poll(async () => {
        const place = await area.locator(":scope > :last-child").boundingBox();
        const box = await tools.readBoxAsync();
        return Object.isNull(place) || Object.isNull(box) ? [] : [box.isShown, box.index, ...[box.x - place.x, box.y - place.y, box.x + box.width - place.x - place.width, box.y + box.height - place.y - place.height]
          .map(t => Math.abs(t) < 1)];
      }).toEqual([true, 0, true, true, true, true]);
    };

    for (const dock of ["Bottom", "Right", "Left"]) {
      expect(await tools.dockAsync(id, dock)).toBe(true);
      await tools.waitUntilOpenAsync();
      await expectPlaceAsync();
      const page = await window.locator("webview").first().boundingBox();
      const box = await area.boundingBox();
      expect(page).not.toBeNull();
      expect(box).not.toBeNull();
      if (Object.isNull(page) || Object.isNull(box))
        continue;
      expect(Math.abs(dock === "Bottom" ? page.y + page.height - box.y : dock === "Right" ? page.x + page.width - box.x : box.x + box.width - page.x), `${dock}: no gap and no overlap`).toBeLessThan(1);
    }
    expect(await tools.countAsync()).toBe(1);
    expect(await tools.readTitlesAsync()).toHaveLength(1);

    expect(await tools.dockAsync(id, "Right")).toBe(true);
    await expectPlaceAsync();
    const before = await area.boundingBox();
    expect(before).not.toBeNull();
    if (!Object.isNull(before)) {
      const y = before.y + before.height / 2;
      await window.mouse.move(before.x + 1, y);
      await window.mouse.down();
      await window.mouse.move(before.x - 59, y);
      await window.mouse.move(before.x - 79, y);
      await window.mouse.up();
      await expect.poll(async () => Math.round((await area.boundingBox())?.width ?? 0), "a quick drag of the edge over the page").toBe(Math.round(before.width + 80));
      await expectPlaceAsync();
    }

    await tools.coverAsync();
    await expect(area.locator("img")).toBeVisible();
    await expect.poll(async () => ((await tools.readBoxAsync())?.x ?? 0) < 0).toBe(true);
    await tools.uncoverAsync();
    await expect(area.locator("img")).toBeHidden();
    await expectPlaceAsync();

    expect(await tools.dockAsync(id, "Window")).toBe(true);
    await expect.poll(async () => (await tools.readBoxAsync())?.window).toBe("Developer tools - Menus");
    await expect(area).toHaveCount(0);
    expect(await menus.readAsync("document.title")).toBe("Menus");
    expect(await tools.dockAsync(id, "Bottom")).toBe(true);
    await expectPlaceAsync();
    await expect.poll(() => tools.readTitlesAsync()).toHaveLength(1);

    const tab = window.locator("nol-tab[data-tab-key='document/pages.page/inspecting']");
    await tab.click();
    await tab.locator(".nol-tab-close").click();
    await tools.waitUntilClosedAsync();
  });

  for (const scale of [1, 1.25])
    test.describe(`on a display of ${scale} pixels to a point`, () => {
      test.skip(process.platform === "darwin" && scale !== 1, "A Mac's display has a whole number of pixels to a point.");
      test.use({ mainProcessArguments: scale === 1 ? [] : [`--force-device-scale-factor=${scale}`] });

      test("a picture of the tools fills their place when they open or change their size under a dialog", async ({ mainProcess }, testInfo) => {
        await mainProcess.fitViewportAsync();
        const tools = new DeveloperToolsFixture(mainProcess);
        const window = mainProcess.window;
        await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
        await CommandSearchFixture.searchAsync(window, command);
        await window.keyboard.press("Enter");
        await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
        const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
        const area = window.locator(".nol-web-view-tools");
        const expectPictureAsync = (): Promise<void> => expect.poll(() => tools.readPictureGapsAsync()).toEqual([0, 0, 0, 0, 0, 0]);

        await tools.coverAsync();
        await expect.poll(() => tools.dockAsync(id, "Right")).toBe(true);
        await expectPictureAsync();
        expect(await tools.readShownPointsAsync()).toBe(0);
        await testInfo.attach("tools-opened-under-a-dialog", { body: await area.screenshot(), contentType: "image/png" });

        const before = await area.boundingBox();
        expect(before).not.toBeNull();
        await area.getByRole("separator").press("ArrowLeft");
        await expect.poll(async () => (await area.boundingBox())?.width ?? 0).toBeGreaterThan(before?.width ?? 0);
        await expectPictureAsync();
        expect(await tools.readShownPointsAsync()).toBe(0);

        await tools.uncoverAsync();
        await expect(area.locator("img")).toBeHidden();
        await expect.poll(async () => Math.abs(Number(await tools.readAsync("innerWidth")) - ((await tools.readBoxAsync())?.width ?? 0))).toBeLessThan(scale);
        expect((await tools.readBoxAsync())?.x).toBeGreaterThan(0);
      });
    });

  test("a picture's pixels may be rounded either way from the points of its place, and no more", () => {
    const pictures = [[378, 302], [377, 302], [750, 600], [379, 302], [376, 302], [751, 600], [302, 302]];

    expect(pictures.map(([pixels = 0, points = 0]) => DeveloperToolsFixture.readGap(pixels, points, 1.25))).toEqual([0, 0, 0, 1, 1, 1, 75]);
  });

  test("the tools show one point at most while their picture is taken under a dialog, also when the window grows, and go away after it", async (
    { mainProcess }) => {
    await mainProcess.fitViewportAsync();
    const tools = new DeveloperToolsFixture(mainProcess);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    expect(await menus.readAsync("document.title")).toBe("Menus");
    const id = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    const small = await tools.growWindowAsync(-200, -150);
    await expect.poll(() => tools.readWindowAsync()).toEqual(small);
    await tools.coverAsync();
    expect(await tools.dockAsync(id, "Right")).toBe(true);
    await expect.poll(() => tools.readPictureGapsAsync()).toEqual([0, 0, 0, 0, 0, 0]);

    await tools.holdPicturesAsync();
    await mainProcess.window.locator(".nol-web-view-tools").getByRole("separator").press("ArrowLeft");
    await expect.poll(() => tools.isPictureHeldAsync()).toBe(true);
    const before = await tools.readShownPointsAsync();
    const large = await tools.growWindowAsync(200, 150);
    await expect.poll(() => tools.readWindowAsync()).toEqual(large);
    const after = await tools.readShownPointsAsync();
    await tools.releasePicturesAsync();

    expect([before, after]).toEqual([1, 1]);
    await expect.poll(() => tools.readPictureGapsAsync()).toEqual([0, 0, 0, 0, 0, 0]);
    await expect.poll(() => tools.readShownPointsAsync()).toBe(0);
  });

  test.describe("on a display with two pixels to a point", () => {
    test.use({ mainProcessArguments: ["--force-device-scale-factor=2"] });

    test("a picture of the docked tools, as sharp as they are, takes their place under a dialog", async ({ mainProcess }) => {
      const tools = new DeveloperToolsFixture(mainProcess);
      const window = mainProcess.window;
      await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
      expect(await menus.readAsync("document.title")).toBe("Menus");
      const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
      const picture = window.locator(".nol-web-view-tools img");
      expect(await tools.dockAsync(id, "Bottom")).toBe(true);
      await tools.waitUntilOpenAsync();
      await expect.poll(async () => (await tools.readBoxAsync())?.isShown).toBe(true);

      await tools.coverAsync();
      await expect(picture).toBeVisible();
      const [across, down] = await picture.evaluate(t => t instanceof HTMLImageElement ? [t.naturalWidth / t.clientWidth, t.naturalHeight / t.clientHeight] : [0, 0]);
      expect(across).toBeCloseTo(2, 1);
      expect(down).toBeCloseTo(2, 1);
    });
  });

  test("the tools load only themselves and nothing the page may not reach, and a link opened in them is asked for as a page's", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    const requests: string[] = [];
    const port = (): number => {
      const address = server.address();
      if (Object.isNull(address) || Object.isString(address))
        throw new ServerNotListeningException();
      return address.port;
    };
    const server = createServer((request, response) => {
      requests.push(`${request.headers.host?.split(":")[0]} ${request.url}`);
      response.writeHead(200, { "Content-Type": "text/html", "Access-Control-Allow-Origin": "*" })
        .end(request.url === "/linked" ? "<!doctype html><title>Linked</title>" : !request.url?.startsWith("/mapped") ? "{}" : `<!doctype html><title>Mapped</title>
          <script>globalThis.first = 1;\n//# sourceMappingURL=/own.map</script>
          <script>globalThis.second = 2;\n//# sourceMappingURL=http://localhost:${port()}/other.map</script>`);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
      const origin = `http://127.0.0.1:${port()}`;
      const view = mainProcess.window.locator("[data-fixture-content=pages-view-0]");
      const id = await view.getAttribute("data-view") ?? String.empty;
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [origin]);
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: `${origin}/mapped` });
      await expect(view).toHaveText("Mapped");
      expect(await tools.openAsync(id)).toBe(true);
      await tools.waitUntilOpenAsync();
      await tools.pressAsync("Escape");

      const outside = await tools.readAsync(`Promise.allSettled([
        fetch("${origin}/fetched"),
        new Promise((_, fail) => { const image = new Image(); image.onerror = fail; image.src = "${origin}/image"; })
      ]).then(t => t.map(u => u.status).join())`);
      await tools.readAsync(`location.href = "${origin}/moved"; window.open("${origin}/opened"); true`);
      await expect.poll(() => menus.readDetailsAsync("NewWindowRequested")).toHaveLength(1);
      await tools.readAsync(`InspectorFrontendHost.openInNewTab("${origin}/linked"); true`);
      await expect.poll(async () => (await menus.readDetailsAsync("NewWindowRequested")).join()).toContain("/linked");
      await expect(mainProcess.window.locator("[data-fixture-content=pages-view-1]")).toHaveText("Linked");
      expect(await tools.readAsync(`new Promise(t => InspectorFrontendHost.loadNetworkResource("${origin}/host.map", "", 1, t)).then(t => t.statusCode)`)).toBe(403);
      await tools.keepRefusalsAsync();
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: `${origin}/mapped?again` });
      await expect.poll(() => tools.readAsync("refusals"), { timeout: 20000 }).toBeGreaterThan(1);

      expect(outside).toBe("rejected,rejected");
      expect(await tools.countAsync()).toBe(1);
      expect(requests.filter(t => !/mapped|favicon|opened|linked/u.test(t))).toEqual([]);
    }
    finally {
      server.close();
      server.closeAllConnections();
    }
  });

  test("an agent's right click and key open no tools, and with them open its typing reaches the page while the person's focus stays", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    await menus.readAsync("globalThis.heard = \"\"; addEventListener(\"contextmenu\", () => { heard += \"menu \"; }); "
      + "addEventListener(\"keydown\", t => { heard += `${t.key} `; }); true");

    await PageBridgeFixture.payloadAsync(window, "pages.click", { view: 0, x: 30, y: 150, button: "right" });
    await PageBridgeFixture.payloadAsync(window, "pages.press", { view: 0, key: "F12", code: "F12", nativeKeyCode: 0 });
    await expect.poll(() => menus.readAsync("heard")).toBe("menu F12 ");
    for (const pair of [{ key: "F12", code: "KeyA" }, { key: "f12", code: "F12" }, { key: "f12", code: "KeyA" }])
      await PageBridgeFixture.payloadAsync(window, "pages.press", { view: 0, ...pair, nativeKeyCode: 0 });
    await expect.poll(() => menus.readAsync("heard")).toBe("menu F12 F12 F12 F12 ");
    expect([await tools.countAsync(), await menus.menu.count()]).toEqual([0, 0]);

    expect(await tools.openAsync(id)).toBe(true);
    await tools.waitUntilOpenAsync();
    const focused = await mainProcess.application.evaluate(({ webContents }) => webContents.getFocusedWebContents()?.getURL().split(":")[0] ?? null);
    await PageBridgeFixture.payloadAsync(window, "pages.focus", { view: 0, id: "field" });
    await menus.readAsync("document.getElementById(\"field\").value = \"\"; true");
    await PageBridgeFixture.payloadAsync(window, "pages.type", { view: 0, text: "agent" });
    await expect.poll(() => menus.readAsync("document.getElementById(\"field\").value")).toBe("agent");
    expect(await PageBridgeFixture.payloadAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
    expect(await mainProcess.application.evaluate(({ webContents }) => webContents.getFocusedWebContents()?.getURL().split(":")[0] ?? null)).toBe(focused);
    expect(await tools.countAsync()).toBe(1);
  });

  test("tools closed and opened again while their fonts are read attach to the page only once and stay usable", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const id = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    expect(await menus.readAsync("document.title")).toBe("Menus");
    await tools.holdFontsAsync();

    const first = tools.openAsync(id);
    await expect.poll(() => tools.readFontCountAsync("reads")).toBeGreaterThan(0);
    await tools.closeAsync(id);
    await tools.passLaterFontsAsync();
    expect(await tools.openAsync(id)).toBe(true);
    await tools.waitUntilOpenAsync();
    await tools.releaseFontsAsync();

    expect(await first).toBe(false);
    expect([await tools.readFontCountAsync("attached"), await tools.countAsync()]).toEqual([1, 1]);
    await expect(async () => {
      await menus.readAsync("setTimeout(() => { debugger; }); true");
      await expect.poll(() => tools.readTextAsync(), { timeout: 5000 }).toContain("Debugger paused");
    }).toPass({ timeout: 30000 });
    await tools.closeAsync(id);
    await tools.waitUntilClosedAsync();
  });

  test("what a page's tools keep is there when they open again and not in the tools of another page", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    const tab = mainProcess.window.locator("nol-tab[data-tab-key='document/pages.page/inspecting']");
    const kept = "localStorage.getItem(\"kept\")";
    const showAsync = async (id: string): Promise<unknown> => {
      expect(await tools.openAsync(id)).toBe(true);
      await tools.waitUntilOpenAsync();
      return await tools.readAsync(kept);
    };

    for (const word of ["first", "second"]) {
      await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
      expect(await menus.readAsync("document.title")).toBe("Menus");
      const id = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
      expect(await showAsync(id)).toBeNull();
      await tools.readAsync(`localStorage.setItem("kept", "${word}")`);
      await tools.closeAsync(id);
      await tools.waitUntilClosedAsync();
      expect(await showAsync(id)).toBe(word);
      await tab.click();
      await tab.locator(".nol-tab-close").click();
      await tools.waitUntilClosedAsync();
    }
  });

  test("a page stopped in the tools goes on once their window closes", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const view = mainProcess.window.locator("[data-fixture-content=pages-view-0]");
    const id = await view.getAttribute("data-view") ?? String.empty;
    expect(await tools.openAsync(id)).toBe(true);
    await tools.waitUntilOpenAsync();

    await expect(async () => {
      await menus.readAsync("document.title = \"Menus\"; setTimeout(() => { debugger; document.title = \"Went on\"; }); true");
      await expect.poll(() => tools.readTextAsync(), { timeout: 5000 }).toContain("Debugger paused");
    }).toPass({ timeout: 30000 });
    await expect(view).toHaveText("Menus");
    await tools.closeAsync(id);

    await tools.waitUntilClosedAsync();
    await expect(view).toHaveText("Went on");
  });

  test("a page paused in the tools, or in a frame of another site, takes no input from an agent, then or later, and still gives its picture", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    const read = "`${heard} ${document.getElementById(\"field\").value}`";
    const sendAsync = async (text: string): Promise<string> => JSON.stringify([
      await PageBridgeFixture.payloadAsync(window, "pages.click", { view: 0, x: 170, y: 12 }),
      await PageBridgeFixture.payloadAsync(window, "pages.press", { view: 0, key: "x", code: "KeyX", nativeKeyCode: 0 }),
      await PageBridgeFixture.payloadAsync(window, "pages.type", { view: 0, text })
    ]);
    const paused = JSON.stringify([["PagePaused", "PagePaused"], ["PagePaused", "PagePaused"], "PagePaused"]);
    const frame = await menus.addFrameAsync(menus.otherOrigin);
    await menus.readAsync("globalThis.heard = \"\"; const field = document.getElementById(\"field\"); field.value = \"\"; field.focus(); "
      + "for (const name of [\"mousedown\", \"keydown\"]) addEventListener(name, () => { heard += `${name} `; }, true); true");
    expect(await tools.openAsync(id)).toBe(true);
    await tools.waitUntilOpenAsync();

    for (const place of [null, frame]) {
      await expect(async () => {
        await menus.readAsync("setTimeout(() => { debugger; }); true", place);
        await expect.poll(() => tools.readTextAsync(), { timeout: 5000 }).toContain("Debugger paused");
      }).toPass({ timeout: 30000 });
      await expect.poll(() => sendAsync("lost")).toBe(paused);
      expect(await PageBridgeFixture.payloadAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
      await tools.pressAsync("F8");
      await expect.poll(() => menus.readAsync("1", place)).toBe(1);
      expect(await menus.readAsync(read)).toBe(" ");

      await menus.readAsync("setTimeout(() => { const end = performance.now() + 1000; while (performance.now() < end); debugger; }); true", place);
      expect(await PageBridgeFixture.payloadAsync(window, "pages.type", { view: 0, text: "late" })).toBe("PagePaused");
      await tools.pressAsync("F8");
      await expect.poll(() => menus.readAsync("1", place)).toBe(1);
      expect(await menus.readAsync(read)).toBe(" ");
    }

    await expect(async () => {
      expect(await menus.readAsync(read)).not.toMatch(/lost|late/u);
      await menus.readAsync("heard = \"\"; document.getElementById(\"field\").value = \"\"; true");
      expect(await sendAsync("kept")).toBe(JSON.stringify([["Taken", "Taken"], ["Taken", "Taken"], null]));
      await expect.poll(() => menus.readAsync(read), { timeout: 5000 }).toMatch(/^mousedown keydown .*kept/u);
    }).toPass({ timeout: 30000 });
  });

  test("a step in the tools passes over what they ignore or skip, and nothing stops while they block all pauses", async ({ mainProcess }) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const id = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    await menus.readAsync("globalThis.library = (0, eval)(\"({ run: function run(call) { return call(); } })\\n//# sourceURL=ignored-library.js\"); true");
    expect(await tools.openAsync(id)).toBe(true);
    await tools.waitUntilOpenAsync();
    await tools.followStopsAsync();

    await expect(async () => {
      await menus.readAsync("setTimeout(function start() { debugger; library.run(function own() { return 1; }); }); true");
      await expect.poll(() => tools.readStopsAsync(), { timeout: 5000 }).toContain("start");
    }).toPass({ timeout: 30000 });
    await tools.commandAsync("Debugger.setBlackboxPatterns", { patterns: ["ignored-library"] });
    await tools.commandAsync("Debugger.stepOver", {});
    await expect.poll(() => tools.readStopsAsync()).toBe("start,start");
    await tools.commandAsync("Debugger.stepInto", {});
    await expect.poll(() => tools.readStopsAsync()).toBe("start,start,own");

    await tools.commandAsync("Debugger.setBlackboxPatterns", { patterns: [] });
    await tools.commandAsync("Debugger.resume", {});
    await menus.readAsync("setTimeout(function start() { debugger; library.run(function own() { return 1; }); }); true");
    await expect.poll(() => tools.readStopsAsync()).toBe("start,start,own,start");
    await tools.commandAsync("Debugger.stepOver", {});
    await expect.poll(() => tools.readStopsAsync()).toBe("start,start,own,start,start");
    await tools.stepIntoPastCallerAsync();
    await expect.poll(() => tools.readStopsAsync()).toBe("start,start,own,start,start,own");

    await tools.commandAsync("Debugger.setSkipAllPauses", { skip: true });
    await tools.commandAsync("Debugger.resume", {});
    await menus.readAsync("setTimeout(() => { debugger; globalThis.wentOn = true; }); true");
    await expect.poll(() => menus.readAsync("globalThis.wentOn === true")).toBe(true);
    expect(await tools.readStopsAsync()).toBe("start,start,own,start,start,own");
  });

  test("the tools wear the app's colors and fonts in Light and Dark, and have every variable the app sets", async ({ mainProcess }, testInfo) => {
    const tools = new DeveloperToolsFixture(mainProcess);
    const window = mainProcess.window;
    await tools.keepStylesAsync();
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    expect(await menus.readRowsAsync()).toEqual([]);
    expect(await tools.openAsync(id)).toBe(true);
    await tools.waitUntilOpenAsync();
    await tools.followModeAsync();
    const panel = "(() => { const probe = document.body.appendChild(document.createElement(\"p\")); "
      + "probe.style.color = \"var(--nol-panel, var(--sys-color-cdt-base-container))\"; "
      + "const color = getComputedStyle(probe).color; probe.remove(); return color; })()";

    for (const mode of WindowModeFixture.modes) {
      await WindowModeFixture.setAsync(window, mode);
      const shown = await window.evaluate(panel);
      await expect.poll(() => tools.readAsync(panel)).toBe(shown);
      await expect.poll(() => tools.readAsync("matchMedia(\"(prefers-color-scheme: dark)\").matches")).toBe(mode === "Dark");
      await testInfo.attach(`developer-tools-${mode.toLowerCase()}`, { body: await tools.captureAsync(), contentType: "image/png" });
    }

    const names = [...(await tools.readStylesAsync()).matchAll(/(--[a-z0-9-]+):/gu)].map(t => t[1]);
    const missing = await tools.readAsync(`(() => {
      const own = new Set();
      const walk = rules => { for (const rule of rules) { for (const name of rule.style ?? []) own.add(name); walk(rule.cssRules ?? []); } };
      for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets])
        walk(sheet.cssRules);
      return ${JSON.stringify(names)}.filter(t => !own.has(t));
    })()`);
    expect(names.length).toBeGreaterThan(50);
    expect(missing).toEqual([]);
    expect(await tools.readAsync("[...document.fonts].filter(t => t.status === \"loaded\").map(t => t.family).sort()[0] ?? null")).not.toBeNull();

    const colors = names.filter(t => t?.startsWith("--sys-color-") === true).map(String);
    for (const mode of WindowModeFixture.modes) {
      await WindowModeFixture.setAsync(window, mode);
      const shown = await window.evaluate(panel);
      await expect.poll(() => tools.readAsync("matchMedia(\"(prefers-color-scheme: dark)\").matches")).toBe(mode === "Dark");
      await expect.poll(() => tools.readAsync(panel)).toBe(shown);
      const worn = await tools.readColorsAsync(colors);
      let own = worn;
      await expect.poll(async () => {
        await tools.dropStylesAsync();
        own = await tools.readColorsAsync(colors);
        return own;
      }, `the app's styles come off the tools, ${mode}`).not.toEqual(worn);
      const translucent = DeveloperToolsFixture.findTranslucent(worn);
      expect(translucent, `what the tools draw over their content, and nothing else, is translucent, ${mode}`)
        .toEqual(DeveloperToolsFixture.findTranslucent(own));
      expect(translucent).toHaveLength(3);
    }
  });

  for (const dock of ["Bottom", "Window"])
    test(`the icon of a button in the tools stays visible under the pointer, pressed, selected and with the keyboard's focus, docked as ${dock}`, async (
      { mainProcess }, testInfo) => {
      await mainProcess.fitViewportAsync();
      const tools = new DeveloperToolsFixture(mainProcess);
      const window = mainProcess.window;
      await using menus = await WebViewMenuFixture.openAsync(mainProcess, command);
      expect(await menus.readAsync("document.title")).toBe("Menus");
      const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
      await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "min-height: 40rem"));
      expect(await tools.dockAsync(id, dock)).toBe(true);
      await tools.waitUntilOpenAsync();
      await expect.poll(() => tools.readAsync("innerHeight")).toBeGreaterThan(200);
      await tools.followModeAsync();
      await tools.openPanelAsync("network");
      const visible = 60;

      for (const mode of WindowModeFixture.modes) {
        await WindowModeFixture.setAsync(window, mode);
        await expect.poll(() => tools.readAsync("matchMedia(\"(prefers-color-scheme: dark)\").matches")).toBe(mode === "Dark");
        for (const label of ["Import HAR file", "Filter"]) {
          await tools.moveToAsync(null);
          await expect.poll(() => tools.matchesAsync(label, ":hover")).toBe(false);
          const rest = await tools.readButtonAsync(label);
          const expectVisibleAsync = async (state: string): Promise<void> => {
            await expect.poll(async () => (await tools.readButtonAsync(label)).contrast, `${label}, ${state}, ${mode}`).toBeGreaterThan(visible);
          };
          expect(rest.contrast).toBeGreaterThan(visible);

          await tools.moveToAsync(label);
          await expect.poll(async () => (await tools.readButtonAsync(label)).fill, `${label} is filled under the pointer, ${mode}`).not.toBe(rest.fill);
          await expectVisibleAsync("under the pointer");
          await testInfo.attach(`tools-${dock}-${mode}-${label}`, { body: await tools.captureAsync(), contentType: "image/png" });
          if (label === "Filter")
            for (let press = 0; press < 2; press++) {
              const isSelected = await tools.matchesAsync(label, ".toggled");
              await tools.moveToAsync(label, "mouseDown");
              await expect.poll(() => tools.matchesAsync(label, ":active")).toBe(true);
              await expectVisibleAsync("pressed");
              await tools.moveToAsync(label, "mouseUp");
              await expect.poll(() => tools.matchesAsync(label, ".toggled")).toBe(isSelected !== true);
              await expectVisibleAsync("selected or not");
            }
          await tools.moveToAsync(null);
          await tools.focusAsync(label);
          await expect.poll(() => tools.matchesAsync(label, ":focus-visible")).toBe(true);
          await expectVisibleAsync("with the keyboard's focus");
        }
      }
    });
});
