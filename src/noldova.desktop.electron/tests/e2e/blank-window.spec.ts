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

for (const [name, pattern, kind] of [["style sheet", "\\.css$", "a style sheet"], ["font", "material-symbols-rounded[^/]*\\.woff2$", "the font Material Symbols Rounded"], ["title-bar icon", "^/title-bar/", "the title-bar icon"]] as const)
  test(`a window whose ${name} wasn't served asks for it once more and is whole, without loading its page again`, async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await window.evaluate(async () => {
      await Promise.all([...document.fonts].map(t => t.load()));
    });
    await mainProcess.application.evaluate(({ BrowserWindow, net }, [root, source]) => {
      const protocol = BrowserWindow.getAllWindows()[0]?.webContents.session.protocol;
      if (protocol === undefined)
        throw new Error("No window is open, so its page's files can't be refused.");
      const lost = new RegExp(source, "u");
      const failing = Promise.withResolvers<void>();
      const asked: string[] = [];
      Object.assign(globalThis, { askedPageFiles: asked, failPageFile: failing.resolve });
      protocol.unhandle("desktop-window");
      protocol.handle("desktop-window", async request => {
        const { pathname } = new URL(request.url);
        if (lost.test(pathname))
          asked.push(pathname);
        if (asked.length === 1 && asked[0] === pathname) {
          if (!pathname.endsWith(".css"))
            await failing.promise;
          return new Response(null, { status: 404 });
        }
        return net.fetch(`${root}${pathname}`, { bypassCustomProtocolHandlers: true });
      });
    }, [pathToFileURL(path.resolve("_build", "window", "browser")).href, pattern] as const);

    const opened = mainProcess.application.waitForEvent("window");
    await window.keyboard.press("ControlOrMeta+Shift+N");
    const second = await opened;
    await expect(second.locator("nol-window nol-status-bar")).toBeVisible();
    await second.evaluate(() => {
      const draft = document.body.appendChild(document.createElement("input"));
      draft.id = "typed-draft";
      draft.value = "A draft nobody stored";
    });
    const listAskedAsync = async (): Promise<readonly string[]> => await mainProcess.application.evaluate(() => Reflect.get(globalThis, "askedPageFiles") as string[]);
    await expect.poll(async () => (await listAskedAsync()).length).toBeGreaterThan(0);
    await mainProcess.application.evaluate(() => void Reflect.get(globalThis, "failPageFile")());

    await expect.poll(async () => (await listAskedAsync()).filter((t, _, all) => t === all[0]).length).toBe(2);
    await expect.poll(() => second.evaluate(() => {
      const icon = document.querySelector<HTMLImageElement>(".nol-window-row-identity-icon");
      return [
        [...document.querySelectorAll<HTMLLinkElement>("link[rel~=stylesheet]")].map(t => (t.sheet?.cssRules.length ?? 0) > 0),
        [...document.fonts].some(t => t.status === "error"),
        [...document.fonts].some(t => t.family.includes("Material Symbols Rounded") && t.status === "loaded"),
        icon?.complete === true && icon.naturalWidth > 0
      ];
    })).toEqual([[true], false, true, true]);
    expect(await second.evaluate(() => [
      document.querySelector<HTMLInputElement>("#typed-draft")?.value,
      performance.getEntriesByType("navigation").map(t => t instanceof PerformanceNavigationTiming ? t.type : "").join()
    ])).toEqual(["A draft nobody stored", "navigate"]);
    const lines: string[] = [];
    await expect.poll(() => {
      lines.push(...mainProcess.acceptFailures(/The window's page lost .+, so it asks for it once more\./));
      return lines.length;
    }).toBe(1);
    expect(lines[0]).toContain(`lost ${kind},`);
    expect(mainProcess.acceptFailures(/Failed to load resource/).length).toBeLessThanOrEqual(1);
    await mainProcess.checkpointAsync(`${name.replaceAll(" ", "-")}-lost-window-whole`);
  });
