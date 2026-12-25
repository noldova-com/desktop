/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { StoredItem } from "./fixtures/stored-item.ts";

test.describe("window pages", () => {
  test("a window's page loads from the desktop-window scheme with its own origin, not from file://; a data: page in the windows' session can load its files but not fetch them, and a web view's partition can't load them", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(window.url()).toBe("desktop-window://app/index.html");
    expect(await window.evaluate(() => [location.origin, isSecureContext])).toEqual(["desktop-window://app", true]);
    expect(await window.evaluate(() => [...new Set([...document.scripts].filter(t => t.src !== "").map(t => new URL(t.src).protocol))])).toEqual(["desktop-window:"]);
    const style = await window.evaluate(() => {
      const link = document.querySelector<HTMLLinkElement>("link[rel=stylesheet]");
      if (link === null)
        throw new Error("The window's page links no stylesheet.");
      return link.href;
    });
    expect(style).toMatch(/^desktop-window:\/\/app\/[^/]+\.css$/);

    expect(await mainProcess.readFromDataPageAsync(style)).toEqual(["loaded", "refused"]);
    expect(await mainProcess.readFromDataPageAsync(style, "persist:pages.main")).toEqual(["refused", "refused"]);
    mainProcess.acceptFailures(/Fetch API cannot load desktop-window:|blocked by CORS policy|Not allowed to load local resource|ERR_UNKNOWN_URL_SCHEME/);
  });

  test("a window's page takes back, before its scripts run, each localStorage key it kept under file:// that its own origin lacks, keeps the ones it has, asks no more once marked, and logs that the mark was lost", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    expect(await window.evaluate(() => localStorage.getItem("desktop.fileOriginStorageMoved"))).toBe("true");
    const profile = await mainProcess.application.evaluate(({ app }) => app.getPath("userData"));
    await expect.poll(() => existsSync(path.join(profile, mainProcess.instanceFileOf("window-storage.json")))).toBe(true);

    await mainProcess.writeFileOriginStorageAsync([new StoredItem("fixture.fromFile", "kept"), new StoredItem("length", "named like a member"), new StoredItem("fixture.both", "old")]);
    await window.evaluate(() => {
      localStorage.removeItem("desktop.fileOriginStorageMoved");
      localStorage.setItem("fixture.both", "new");
    });
    await window.reload();
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(await window.evaluate(() => ["fixture.fromFile", "length", "fixture.both", "desktop.fileOriginStorageMoved"].map(t => localStorage.getItem(t))))
      .toEqual(["kept", "named like a member", "new", "true"]);
    await expect.poll(() => mainProcess.acceptFailures(/The window's page asked again for the localStorage keys/u).length).toBe(1);
    await mainProcess.checkpointAsync("window-page-loaded-again");
  });
});
