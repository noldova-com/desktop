/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { _electron, expect, test } from "@playwright/test";

import { MediaFixture } from "./fixtures/media.fixture.ts";

test("a start whose key folder can't be private says so, shows the folder and starts no runtime", async ({}, testInfo) => {
  test.skip(process.platform === "win32", "On Windows the runtime sets the folder's permissions itself.");
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "key-folder-")));
  const data = path.join(root, "data");
  const elsewhere = path.join(root, "elsewhere");
  await mkdir(data);
  await mkdir(elsewhere);
  await symlink(elsewhere, path.join(data, "discovery"));
  try {
    const application = await _electron.launch({
      executablePath: await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"),
      args: [path.resolve("_build", "development-package"), `--data-dir=${data}`, `--device-dir=${path.join(root, "device")}`,
        "--disable-gpu", "--disable-software-rasterizer", "--force-color-profile=srgb",
        ...process.platform === "darwin" ? ["--use-mock-keychain"] : ["--open-sites-without-sandbox", "--password-store=basic"]],
      cwd: root
    });
    try {
      const window = await application.firstWindow();
      const card = window.locator(".nol-startup-card");
      await expect(card.getByRole("heading")).toHaveText("Noldova Desktop Sample can't keep its key private");
      await expect(card.locator(".nol-startup-detail")).toHaveText(data);
      for (const colorScheme of ["light", "dark"] as const) {
        await MediaFixture.emulateAsync(window, { colorScheme });
        await expect.poll(() => window.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(colorScheme);
        await testInfo.attach(`key-folder-${colorScheme}`, { body: await window.screenshot(), contentType: "image/png" });
      }
      await application.evaluate(({ shell }) => {
        shell.showItemInFolder = t => void Reflect.set(globalThis, "shownFolder", t);
      });
      await card.getByRole("button", { name: "Show folder" }).click();
      await expect.poll(() => application.evaluate(() => String(Reflect.get(globalThis, "shownFolder")))).toBe(data);
      expect(await readdir(elsewhere)).toEqual([]);
      expect((await readdir(data)).filter(t => t.startsWith("ownership"))).toEqual([]);
    }
    finally {
      await application.close();
    }
  }
  finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
});
