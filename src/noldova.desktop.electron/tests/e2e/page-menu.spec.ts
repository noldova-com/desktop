/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

test.describe("page menus", () => {
  test("a right click in a page opens a menu with what can be done there, which stays once the button is up", async ({ mainProcess }) => {
    const firstCheck = process.platform === "win32" ? 60000 : 20000;
    test.setTimeout(firstCheck * 2 + 90000);
    const isMac = process.platform === "darwin";
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await menus.openGardenAsync();
    const words = "document.getElementById(\"words\").firstChild";
    const clear = "document.activeElement.blur(); getSelection().removeAllRanges(); true";
    const readSelectionAsync = async (): Promise<string> => (await menus.readMenusAsync()).at(-1)?.readString("selection") ?? String.empty;

    await menus.readAsync(clear);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.clear());
    const text = await menus.askAsync(136, 50, true);
    expect([text.readString("selection"), await menus.showAsync(200, 160)]).toEqual([isMac ? "Roses" : String.empty, ["Copy page address"]]);
    await menus.closeAsync();

    for (const mode of WindowModeFixture.modes) {
      await WindowModeFixture.setAsync(window, mode);
      for (const [name, select, x, y, rows, selection] of [
        ["link", clear, 40, 20, isMac ? ["Copy link address", "Copy"] : ["Copy link address"], isMac ? "Plants for the shade" : String.empty],
        ["picture", clear, 50, 80, ["Copy link address", "Copy picture", "Copy picture address"], String.empty],
        ["selection", `getSelection().setBaseAndExtent(${words}, 0, ${words}, 5); true`, 136, 50, ["Copy"], "Roses"],
        ["page", clear, 200, 160, ["Copy page address"], String.empty]
      ] as const) {
        await menus.readAsync(select);
        const shown = await menus.showAsync(x, y);
        await mainProcess.checkpointAsync(`page-menu-${name}-${mode.toLowerCase()}`);
        expect([name, shown, await readSelectionAsync()]).toEqual([name, rows, selection]);
        await menus.closeAsync();
      }

      let offered: readonly string[] = [];
      await expect(async () => {
        if (await menus.menu.isVisible())
          await menus.closeAsync();
        await menus.readAsync("document.getElementById(\"field\").focus(); document.getElementById(\"field\").select()");
        await menus.typeAsync("Over the wrold ");
        offered = await menus.showAsync(204, 89);
        expect((await menus.readMenusAsync()).at(-1)?.toJson()).toMatchObject({ word: "wrold", suggestions: expect.arrayContaining([expect.any(String)]) });
      }).toPass({ timeout: firstCheck });
      await mainProcess.checkpointAsync(`page-menu-field-${mode.toLowerCase()}`);
      expect(offered).toEqual(expect.arrayContaining(["Add to dictionary", "Paste", "Select all"]));
      expect(offered.indexOf("Add to dictionary")).toBeGreaterThan(0);
      await menus.closeAsync();
    }
  });

  test("Paste from the menu reaches a field in the page and in a frame of its own or another site, and the focus stays in the page", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("XY"));
    await menus.readAsync("document.getElementById(\"field\").focus(); document.getElementById(\"field\").select()");
    expect(await menus.showAsync(162, 12)).toEqual(["Cut", "Copy", "Paste", "Select all"]);

    await menus.menu.getByRole("menuitem", { name: "Paste", exact: true }).click();

    await expect.poll(() => menus.readAsync("document.getElementById(\"field\").value")).toBe("XY");
    await expect(menus.menu).toHaveCount(0);
    expect(await menus.readFocusAsync()).toBe(`${menus.origin}/menus`);

    for (const origin of [menus.origin, menus.otherOrigin]) {
      const frame = await menus.addFrameAsync(origin);
      await expect(async () => {
        expect((await menus.askAsync(12, 12, true)).readString("frame")).toBe(frame);
      }).toPass({ timeout: 20000 });
      await menus.readAsync("document.getElementById(\"plain\").select()", frame);
      await menus.showAsync(12, 12);

      await menus.menu.getByRole("menuitem", { name: "Paste", exact: true }).click();

      await expect.poll(() => menus.readAsync("document.getElementById(\"plain\").value", frame)).toBe("XY");
      expect([origin, await menus.readFocusAsync()]).toEqual([origin, frame]);
    }
  });

  test("after Escape typing goes on in the menu's field, in the page and in a frame of its own or another site", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await menus.readAsync("document.getElementById(\"field\").focus(); document.getElementById(\"field\").select()");
    await menus.showAsync(162, 12);
    await menus.closeAsync();
    await mainProcess.window.keyboard.type("k");
    await expect.poll(() => menus.readAsync("document.getElementById(\"field\").value")).toBe("k");

    for (const origin of [menus.origin, menus.otherOrigin]) {
      const frame = await menus.addFrameAsync(origin);
      await expect(async () => {
        expect((await menus.askAsync(12, 12, true)).readString("frame")).toBe(frame);
      }).toPass({ timeout: 20000 });
      await menus.readAsync("document.getElementById(\"plain\").select()", frame);
      await menus.showAsync(12, 12);
      await menus.closeAsync();
      await expect.poll(() => menus.readFocusAsync()).toBe(frame);
      await expect.poll(() => menus.readAsync("document.activeElement?.id", frame)).toBe("plain");
      await mainProcess.window.keyboard.type("k");

      await expect.poll(() => menus.readAsync("document.getElementById(\"plain\").value", frame)).toBe("k");
    }
  });

  test("an agent's right click opens no menu, and an open one closes once an agent takes the page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await menus.openGardenAsync();
    await menus.readAsync("globalThis.asked = 0; addEventListener(\"contextmenu\", () => { globalThis.asked += 1; }); true");
    await menus.askAsync(200, 160);
    const before = (await menus.readMenusAsync()).length;

    await PageBridgeFixture.payloadAsync(window, "pages.click", { view: 0, x: 40, y: 20, button: "right" });

    await expect.poll(() => menus.readAsync("globalThis.asked")).toBe(2);
    expect(await menus.showAsync(200, 160)).toEqual(["Copy page address"]);
    expect((await menus.readMenusAsync()).length).toBe(before + 1);

    await PageBridgeFixture.payloadAsync(window, "pages.control", { view: 0, isControlled: true });
    await expect(menus.menu).toHaveCount(0);

    expect(await menus.showAsync(200, 160)).toEqual(["Copy page address"]);
    await PageBridgeFixture.payloadAsync(window, "pages.control", { view: 0, isControlled: false });
    await expect(menus.menu).toHaveCount(0);
  });
});
