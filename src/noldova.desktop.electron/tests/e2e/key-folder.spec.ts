/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, rmdir, symlink } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { _electron, expect, test } from "@playwright/test";

import { MediaFixture } from "./fixtures/media.fixture.ts";

const refusals = [
  {
    name: "a start whose key folder is a link",
    picture: "key-folder",
    shown: "",
    text: "Other accounts on this computer could read what's in it. Move the folder back to its usual place, or to a disk that keeps files private. Then open Noldova Desktop Sample again.",
    prepareAsync: async (root: string, discovery: string) => {
      const elsewhere = path.join(root, "elsewhere");
      await mkdir(elsewhere);
      await symlink(elsewhere, discovery);
      return true;
    }
  },
  {
    name: "a start whose key folder belongs to another account",
    picture: "key-folder-of-another-account",
    shown: "discovery",
    text: "This folder belongs to another account on this computer. Make your account its owner, then open Noldova Desktop Sample again.",
    prepareAsync: async (root: string, discovery: string) => {
      await chmod(root, 0o711);
      await chmod(path.dirname(discovery), 0o777);
      return ["noldova-other", "nobody"].some(t => spawnSync("sudo", ["-n", "-u", t, "-H", process.execPath, "-e", "require('node:fs').mkdirSync(process.argv[1], { mode: 0o700 })", discovery]).status === 0);
    }
  }
] as const;

for (const { name, picture, shown, text, prepareAsync } of refusals)
  test(`${name} says what to do, shows the folder and starts no runtime, whatever the person presses`, async ({}, testInfo) => {
    test.skip(process.platform === "win32", "On Windows the runtime sets the folder's permissions itself.");
    const root = await realpath(await mkdtemp(path.join("/tmp", "key-folder-")));
    const data = path.join(root, "data");
    const discovery = path.join(data, "discovery");
    await mkdir(data);
    try {
      test.skip(!await prepareAsync(root, discovery), "It needs another account that sudo -n can run Node as.");
      const application = await _electron.launch({
        executablePath: await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"),
        args: [path.resolve("_build", "development-package"), `--data-dir=${data}`, `--device-dir=${path.join(root, "device")}`,
          "--disable-gpu", "--disable-software-rasterizer", "--force-color-profile=srgb",
          ...process.platform === "darwin" ? ["--use-mock-keychain"] : ["--open-sites-without-sandbox", "--password-store=basic"]],
        cwd: root
      });
      try {
        const window = await application.firstWindow();
        const errors: string[] = [];
        window.on("pageerror", t => errors.push(String(t)));
        const card = window.locator(".nol-startup-card");
        await expect(card.getByRole("heading")).toHaveText("Noldova Desktop Sample can't keep this folder private");
        await expect(card.locator("p")).toHaveText([path.join(data, shown), text]);
        for (const colorScheme of ["light", "dark"] as const) {
          await MediaFixture.emulateAsync(window, { colorScheme });
          await expect.poll(() => window.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(colorScheme);
          await testInfo.attach(`${picture}-${colorScheme}`, { body: await window.screenshot(), contentType: "image/png" });
        }
        const files = (await readdir(data)).sort();

        const buttons = await window.locator("button:not(nol-window-controls *):visible, [role=combobox]:visible").filter({ hasNotText: "Show folder" }).all();
        for (const button of buttons) {
          await button.click({ force: true });
          await window.keyboard.press("Escape");
          await expect(window.locator("[role=dialog], [role=listbox], [role=menu]")).toHaveCount(0);
          await expect(card).toBeVisible();
        }
        await application.evaluate(({ shell }) => {
          shell.showItemInFolder = t => void Reflect.set(globalThis, "shownFolder", t);
        });
        await card.getByRole("button", { name: "Show folder" }).click();

        await expect.poll(() => application.evaluate(() => String(Reflect.get(globalThis, "shownFolder")))).toBe(path.join(data, shown));
        expect(buttons.length).toBeGreaterThan(1);
        expect(errors).toEqual([]);
        expect((await readdir(data)).sort()).toEqual(files);
        expect(files.filter(t => t.startsWith("ownership"))).toEqual([]);
      }
      finally {
        await application.close();
      }
    }
    finally {
      await rmdir(discovery).catch(() => undefined);
      await rm(root, { recursive: true, force: true, maxRetries: 10 });
    }
  });
