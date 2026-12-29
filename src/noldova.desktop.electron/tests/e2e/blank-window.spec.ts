/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { pathToFileURL } from "node:url";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

test("a window whose page loaded without its app, since one of its files wasn't served, loads it again by itself and says why", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await mainProcess.application.evaluate(({ BrowserWindow, net }, root) => {
    const protocol = BrowserWindow.getAllWindows()[0]?.webContents.session.protocol;
    if (protocol === undefined)
      throw new Error("No window is open, so its page's files can't be refused.");
    let isRefused = false;
    protocol.unhandle("desktop-window");
    protocol.handle("desktop-window", request => {
      const { pathname } = new URL(request.url);
      if (pathname === "/main.js" && !isRefused) {
        isRefused = true;
        return new Response(null, { status: 404 });
      }
      return net.fetch(`${root}${pathname}`, { bypassCustomProtocolHandlers: true });
    });
  }, pathToFileURL(path.resolve("_build", "window", "browser")).href);

  const opened = mainProcess.application.waitForEvent("window");
  await window.keyboard.press("ControlOrMeta+Shift+N");
  const second = await opened;
  await expect.poll(() => second.evaluate(() => `${document.readyState} ${document.querySelector("nol-window")?.childNodes.length}`)).toBe("complete 0");

  await expect(second.locator("nol-window nol-status-bar")).toBeVisible({ timeout: 30_000 });
  expect(await second.evaluate(() => performance.getEntriesByType("navigation").map(t => t instanceof PerformanceNavigationTiming ? t.type : ""))).toEqual(["reload"]);
  const lines: string[] = [];
  const isLogged = (part: string): boolean => {
    lines.push(...mainProcess.acceptFailures(/The window was shown before it was painted|The window's page (loaded but its app did not start|painted)/));
    return lines.some(t => t.includes(part));
  };
  for (const part of ["because its page loaded but did not report its first paint.", "its app did not start, so the window loads it again,", "after the window was shown unpainted."])
    await expect.poll(() => isLogged(part), { message: `The main process logs "${part}"` }).toBe(true);
  expect(lines).toHaveLength(3);
  expect(mainProcess.acceptFailures(/Failed to load resource/).length).toBeLessThanOrEqual(1);
  await mainProcess.checkpointAsync("blank-window-loaded-again");
});

for (const [name, end] of [["style sheet", ".css"], ["font", ".woff2"]] as const)
  test(`of two windows that load together, only the one whose ${name} wasn't served loads its page again, by itself and at once`, async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await mainProcess.application.evaluate(({ BrowserWindow, net }, [root, suffix]) => {
      const protocol = BrowserWindow.getAllWindows()[0]?.webContents.session.protocol;
      if (protocol === undefined)
        throw new Error("No window is open, so its page's files can't be refused.");
      const both = Promise.withResolvers<void>();
      let lost: string | null = null;
      protocol.unhandle("desktop-window");
      protocol.handle("desktop-window", async request => {
        const { pathname } = new URL(request.url);
        if (lost === null && pathname.endsWith(suffix)) {
          lost = pathname;
          await both.promise;
          return new Response(null, { status: 404 });
        }
        if (pathname === lost)
          both.resolve();
        return net.fetch(`${root}${pathname}`, { bypassCustomProtocolHandlers: true });
      });
    }, [pathToFileURL(path.resolve("_build", "window", "browser")).href, end] as const);

    await window.keyboard.press("ControlOrMeta+Shift+N");
    await window.keyboard.press("ControlOrMeta+Shift+N");
    await expect.poll(() => mainProcess.application.windows().length).toBe(3);
    const listLoads = async (): Promise<readonly string[]> => await Promise.all(mainProcess.application.windows().map(t => t.evaluate(() =>
      performance.getEntriesByType("navigation").map(u => u instanceof PerformanceNavigationTiming ? u.type : "").join()).catch(() => "")));

    await expect.poll(async () => (await listLoads()).toSorted()).toEqual(["navigate", "navigate", "reload"]);
    for (const page of mainProcess.application.windows()) {
      await expect(page.locator("nol-window nol-status-bar")).toBeVisible();
      expect(await page.evaluate(() => [[...document.querySelectorAll<HTMLLinkElement>("link[rel~=stylesheet]")].map(t => (t.sheet?.cssRules.length ?? 0) > 0), [...document.fonts].some(t => t.status === "error")])).toEqual([[true], false]);
    }
    expect((await listLoads()).toSorted()).toEqual(["navigate", "navigate", "reload"]);
    const lines: string[] = [];
    await expect.poll(() => {
      lines.push(...mainProcess.acceptFailures(/The window's page loaded without one of its files, so the window loads it again/));
      return lines.length;
    }).toBe(1);
    expect(mainProcess.acceptFailures(/Failed to load resource/).length).toBeLessThanOrEqual(1);
    await mainProcess.checkpointAsync(`${name.replace(" ", "-")}-lost-window-loaded-again`);
  });
