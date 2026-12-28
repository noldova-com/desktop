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

  for (const place of ["page's menu", "menu of a field in the page", "command list"])
    test(`a command of the ${place} that focuses a field of the window keeps the focus there, however late the main process gets to it`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const field = window.locator("#pages-find");
      await using menus = await WebViewMenuFixture.openAsync(mainProcess);
      await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${menus.origin}/find` });
      await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Find");

      for (const time of [0, 0, 0, 300]) {
        const row = place === "command list" ? "[data-item='desktop.commands/pages.find']" : "nol-menu [data-command='pages.find']";
        if (place === "command list") {
          await menus.clickAsync(100, 50, "left");
          await expect.poll(() => menus.readFocusAsync()).toBe(`${menus.origin}/find`);
          await menus.openCommandsAsync();
          await expect(window.getByRole("combobox", { name: /^Search / })).toBeFocused();
          await window.keyboard.press("End");
          await window.keyboard.type("Find on the page");
          await expect(window.locator(row)).toBeVisible();
        }
        else if (place === "page's menu")
          expect(await menus.showAsync(100, 50)).toEqual(["Find on the page", "Copy page address"]);
        else
          expect(await menus.showAsync(200, 52)).toEqual(expect.arrayContaining(["Find on the page", "Paste"]));
        await menus.pressWhileBusyAsync(row, time);
        await expect(field).toBeFocused();
        await expect.poll(() => menus.readFocusAsync()).toBeNull();
        await expect(field).toBeFocused();
        await window.keyboard.type("roses");

        expect([time, await field.inputValue()]).toEqual([time, "roses"]);
        await field.evaluate(t => t.remove());
      }
    });

  test("a field of the window that takes the focus right after the page got it keeps it and the typing", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${menus.origin}/find` });
    await expect(window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Find");
    await window.evaluate(() => {
      const added = document.createElement("input");
      added.id = "pages-next";
      document.body.append(added);
    });
    const field = window.locator("#pages-next");

    for (let index = 0; index < 5; index++) {
      await field.focus();
      await window.evaluate(() => document.querySelector<HTMLElement>("webview")?.focus());
      await expect.poll(() => menus.readFocusAsync(), { message: `The page didn't take the focus the window gave it in round ${index}.` }).toBe(`${menus.origin}/find`);
      await field.focus();
      await expect.poll(() => menus.readFocusAsync()).toBeNull();

      await window.evaluate(async () => {
        const { desktop } = globalThis as unknown as { desktop: { readInFront(): Promise<unknown> } };
        document.querySelector<HTMLElement>("webview")?.focus();
        document.getElementById("pages-next")?.focus();
        await desktop.readInFront();
        await desktop.readInFront();
      });
      await expect(field, `The page took the focus from the field in round ${index}.`).toBeFocused();
      await expect.poll(() => menus.readFocusAsync()).toBeNull();
      await window.keyboard.type("roses");

      await expect(field).toHaveValue("roses");
      await field.fill("");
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
