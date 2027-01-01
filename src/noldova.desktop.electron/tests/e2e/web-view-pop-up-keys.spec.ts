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

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { SettingsFixture } from "./fixtures/settings.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

const isMac: boolean = process.platform === "darwin";

function readPopUpsAsync(mainProcess: MainProcessFixture): Promise<string[]> {
  return mainProcess.application.evaluate(async ({ BrowserWindow }) => {
    await new Promise<void>(resolve => setImmediate(resolve));
    return BrowserWindow.getAllWindows().filter(t => t.getParentWindow() !== null).map(t => new URL(t.webContents.getURL()).pathname).sort();
  });
}

function focusAsync(mainProcess: MainProcessFixture, path: string | null, index: number = 0): Promise<boolean> {
  return mainProcess.application.evaluate(({ app, BrowserWindow }, [wanted, place]) => {
    app.focus({ steal: true });
    const windows = BrowserWindow.getAllWindows().sort((a, b) => a.id - b.id);
    const found = wanted === null ? windows.filter(t => t.getParentWindow() === null)[place] : windows.find(t => t.webContents.getURL().endsWith(wanted));
    found?.focus();
    return found?.isFocused() ?? false;
  }, [path, index] as const);
}

function pressAsync(mainProcess: MainProcessFixture, path: string, key: string): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }, [wanted, keyCode]) => {
    const popUp = BrowserWindow.getAllWindows().find(t => t.webContents.getURL().endsWith(wanted));
    for (const type of ["keyDown", "keyUp"] as const)
      if (popUp?.isDestroyed() === false)
        popUp.webContents.sendInputEvent({ type, keyCode, modifiers: [process.platform === "darwin" ? "meta" : "control", "shift"] });
  }, [path, key] as const);
}

function readFileMenuAsync(mainProcess: MainProcessFixture, label: string): Promise<boolean | null> {
  return mainProcess.application.evaluate(({ Menu }, wanted) =>
    Menu.getApplicationMenu()?.items.find(t => t.label === "File")?.submenu?.items.find(t => t.label === wanted)?.enabled ?? null, label);
}

function chooseInFileMenuAsync(mainProcess: MainProcessFixture, label: string): Promise<void> {
  return mainProcess.application.evaluate(({ Menu }, wanted) =>
    Menu.getApplicationMenu()?.items.find(t => t.label === "File")?.submenu?.items.find(t => t.label === wanted)?.click(), label);
}

test("the key the person gave Close the tab, and the macOS menu's row also after another window, close only the pop-up in front, of two from two tabs", async ({ mainProcess }) => {
  const window = mainProcess.window;
  const server = createServer((request, response) => {
    const name = String(request.url).slice(1);
    const script = name.startsWith("pop-up") ? String.empty
      : `document.addEventListener("click", () => { globalThis.popUp = open("/pop-up-${name}", "${name}", "popup,width=480,height=400"); });`;
    response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><title>${name}</title><body style="margin:0;height:100vh">${name}<script>${script}</script>`);
  });
  server.listen(0);
  await once(server, "listening");
  try {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    const origin = `http://127.0.0.1:${address.port}`;
    const tabs = window.locator("nol-tab[data-tab-key^=\"document/pages.page/\"]");
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await SettingsFixture.openPageAsync(window, "Keyboard shortcuts");
    const row = window.locator("nol-shortcuts tr[data-command=\"desktop.closeTab\"] .nol-shortcut-key");
    await row.click();
    await expect(row).toHaveText("Press the new key");
    await window.keyboard.press("ControlOrMeta+Shift+KeyY");
    await window.keyboard.press("Enter");
    await expect(row).toHaveText(isMac ? "⇧⌘Y" : "Ctrl+Shift+Y");
    const pair = window.locator("nol-shortcuts tr[data-command=\"notes.newNote\"] .nol-shortcut-key");
    await pair.click();
    await window.keyboard.press("ControlOrMeta+Shift+KeyE");
    await window.keyboard.press("KeyD");
    const first = isMac ? "⇧⌘E" : "Ctrl+Shift+E";
    await expect(pair).toHaveText(first + ", D");

    for (const [title, command, count] of [["Open the page", "pages.openPage", 1], ["Open the other profile's page", "pages.openOther", 2]] as const) {
      await CommandSearchFixture.searchAsync(window, title);
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", `desktop.commands/${command}`);
      await window.keyboard.press("Enter");
      await expect(tabs).toHaveCount(count);
    }
    for (const instance of ["1", "other"]) {
      await window.locator(`nol-tab[data-tab-key="document/pages.page/${instance}"]`).click();
      const findViewAsync = async (): Promise<number> => {
        const views = await PageBridgeFixture.payloadAsync(window, "pages.list", null);
        return Array.isArray(views) ? views.findIndex((t: unknown) => JSON.stringify(t).includes(`"instance":"${instance}"`)) : -1;
      };
      await expect.poll(findViewAsync).toBeGreaterThanOrEqual(0);
      await expect(window.locator(`[data-fixture-content=pages-page-${instance}] ~ [data-fixture-content=pages-view-0]`)).toHaveAttribute("data-view", /./);
      await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin]);
      expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: await findViewAsync(), url: `${origin}/${instance}` })).toEqual({ kind: "Started", origin: null });
      await expect(async () => {
        expect(await new ViewPressFixture(mainProcess).pressAsync(`${origin}/${instance}`, 30, 30, "left")).toBe(true);
        await expect.poll(() => readPopUpsAsync(mainProcess), { timeout: 2000 }).toContain(`/pop-up-${instance}`);
      }).toPass({ timeout: 15_000 });
    }
    expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/).length).toBeGreaterThanOrEqual(2);
    expect(await readPopUpsAsync(mainProcess)).toEqual(["/pop-up-1", "/pop-up-other"]);
    const titleAsync = (): Promise<string | undefined> => mainProcess.application.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().find(t => t.webContents.getURL().endsWith("/pop-up-1"))?.getTitle());
    const announcement = window.locator(".nol-shortcut-announcement");
    await expect.poll(() => focusAsync(mainProcess, "/pop-up-1")).toBe(true);
    await expect.poll(titleAsync).toBe(origin);
    await pressAsync(mainProcess, "/pop-up-1", "E");
    await expect.poll(titleAsync).toBe(origin + " — " + first + ", …");
    await expect(announcement).toHaveText(first + ", … Waiting for the second key.");
    await pressAsync(mainProcess, "/pop-up-1", "X");
    await expect.poll(titleAsync).toBe(origin);
    await expect(announcement).toHaveText("No command on that key.");

    if (process.platform === "linux" || process.platform === "win32") {
      await expect.poll(() => focusAsync(mainProcess, "/pop-up-1")).toBe(true);
      const survivedFocus = await mainProcess.application.evaluate(({ BrowserWindow }) => {
        const popUp = BrowserWindow.getAllWindows().find(t => t.webContents.getURL().endsWith("/pop-up-other"));
        if (popUp === undefined)
          throw new Error("The second pop-up is missing.");
        return new Promise<boolean>(resolve => {
          popUp.webContents.once("focus", () => {
            for (const type of ["keyDown", "keyUp"] as const)
              if (!popUp.isDestroyed())
                popUp.webContents.sendInputEvent({ type, keyCode: "Y", modifiers: ["control", "shift"] });
            resolve(!popUp.isDestroyed());
          });
          popUp.focus();
        });
      });
      expect(survivedFocus).toBe(true);
      await expect.poll(() => readPopUpsAsync(mainProcess)).toEqual(["/pop-up-1"]);
    }
    else {
      await expect.poll(() => focusAsync(mainProcess, "/pop-up-other")).toBe(true);
      await expect(async () => {
        await pressAsync(mainProcess, "/pop-up-other", "Y");
        await expect.poll(() => readPopUpsAsync(mainProcess), { timeout: 1000 }).toEqual(["/pop-up-1"]);
      }).toPass({ timeout: 15_000 });
    }
    await expect(tabs).toHaveCount(2);
    await expect(window.locator("nol-tab[data-tab-key=\"document/pages.page/other\"]")).toHaveAttribute("aria-selected", "true");
    await mainProcess.checkpointAsync("pop-up-keys");

    if (isMac) {
      await expect.poll(() => focusAsync(mainProcess, null)).toBe(true);
      await expect.poll(() => readFileMenuAsync(mainProcess, "Close the tab")).toBe(true);
      await expect.poll(() => readFileMenuAsync(mainProcess, "New window")).toBe(true);
      const opened = mainProcess.application.waitForEvent("window");
      await chooseInFileMenuAsync(mainProcess, "New window");
      const empty = await opened;
      await expect(empty.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await expect.poll(() => focusAsync(mainProcess, null, 1)).toBe(true);
      await expect(async () => {
        await empty.keyboard.press("Meta+Shift+KeyY");
        await expect(empty.locator("nol-tab[data-tab-key^=\"document/\"]")).toHaveCount(0, { timeout: 500 });
      }).toPass({ timeout: 15_000 });
      await expect.poll(() => readFileMenuAsync(mainProcess, "Close the tab")).not.toBe(true);
      await expect.poll(() => focusAsync(mainProcess, "/pop-up-1")).toBe(true);
      await expect.poll(() => readFileMenuAsync(mainProcess, "Close the tab")).toBe(true);
      await chooseInFileMenuAsync(mainProcess, "Close the tab");
    }
    else
      await pressAsync(mainProcess, "/pop-up-1", "Y");
    await expect.poll(() => readPopUpsAsync(mainProcess)).toEqual([]);
    await expect(tabs).toHaveCount(2);
  }
  finally {
    server.closeAllConnections();
    server.close();
  }
});
