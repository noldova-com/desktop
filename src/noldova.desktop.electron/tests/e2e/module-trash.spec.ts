/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { lstat, mkdir, readdir, readFile, realpath, symlink, truncate, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test.describe("module trash", () => {
  const userData = path.join(os.tmpdir(), "user-data");
  test.use({ mainProcessEnvironment: process.platform === "linux" ? { HOME: os.tmpdir(), XDG_DATA_HOME: userData } : {} });

  const moveAsync = async (mainProcess: MainProcessFixture, folder: string, name: string): Promise<string> => {
    const answer = await PageBridgeFixture.answerAsync(mainProcess.window, "notes.moveToTrash", { folder, name });
    return answer.hasField("failure") ? answer.readObject("failure").readString("code") : "moved";
  };

  const readRecycledAsync = async (folder: string): Promise<readonly string[]> => {
    const script = "(New-Object -ComObject Shell.Application).Namespace(10).Items() | Where-Object { $_.ExtendedProperty('System.Recycle.DeletedFrom') -eq $env:TRASHED_FROM } | ForEach-Object Name";
    const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, TRASHED_FROM: folder } });
    return stdout.split("\r\n").filter(t => t.length > 0).map(t => path.parse(t).name).sort();
  };

  test("a module's runtime part moves its own file, folder and link to the system's trash, a link's target stays untouched, and nothing outside its folders moves", async ({ mainProcess }) => {
    await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const modules = path.join(mainProcess.dataDirectory, "modules");
    const own = path.join(modules, "notes", "scratch");
    const outside = path.join(modules, "outside");
    await mkdir(path.join(own, "old notes"), { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(path.join(own, "draft.txt"), "a draft");
    await writeFile(path.join(own, "app.asar"), "no archive");
    await writeFile(path.join(own, "old notes", "note.txt"), "an old note");
    await writeFile(path.join(outside, "keep.txt"), "kept");
    await symlink(outside, path.join(own, "linked"), "junction");

    const refused = [
      await moveAsync(mainProcess, path.join("scratch", "linked"), "keep.txt"),
      await moveAsync(mainProcess, path.join("..", "outside"), "keep.txt"),
      await moveAsync(mainProcess, "scratch", path.join("..", "scratch")),
      await moveAsync(mainProcess, "scratch", "missing.txt")
    ];
    const before = (await readdir(own)).sort();
    const deletedFrom = await realpath(own);
    const moved = [
      await moveAsync(mainProcess, "scratch", "linked"),
      await moveAsync(mainProcess, "scratch", "draft.txt"),
      await moveAsync(mainProcess, "scratch", "app.asar"),
      await moveAsync(mainProcess, "scratch", "old notes")
    ];

    expect(refused).toEqual(["InvalidParams", "InvalidParams", "InvalidParams", "NotFound"]);
    expect(before).toEqual(["app.asar", "draft.txt", "linked", "old notes"]);
    expect(moved).toEqual(["moved", "moved", "moved", "moved"]);
    expect(await readdir(own)).toEqual([]);
    if (process.platform === "linux")
      expect((await readdir(path.join(userData, "Trash", "files"))).sort()).toEqual(["app.asar", "draft.txt", "linked", "old notes"]);
    if (process.platform === "win32")
      expect(await readRecycledAsync(deletedFrom)).toEqual(["app", "draft", "linked", "old notes"]);
    expect((await lstat(outside)).isDirectory()).toBe(true);
    expect(await readFile(path.join(outside, "keep.txt"), "utf8")).toBe("kept");
    await mainProcess.checkpointAsync("module-items-trashed");
  });

  test("a file larger than the Recycle Bin stays where it is", async ({ mainProcess }) => {
    test.skip(process.platform !== "win32", "Only Windows deletes a file its bin can't hold.");
    await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const own = path.join(mainProcess.dataDirectory, "modules", "notes", "scratch");
    const large = path.join(own, "large.bin");
    const size = 4 * 1024 ** 4;
    await mkdir(own, { recursive: true });
    await writeFile(large, "");
    await promisify(execFile)("fsutil.exe", ["sparse", "setflag", large]);
    await truncate(large, size);

    expect(await moveAsync(mainProcess, "scratch", "large.bin")).toBe("Unavailable");
    expect((await lstat(large)).size).toBe(size);
    await expect.poll(() => mainProcess.acceptFailures(/its drive's Recycle Bin may not keep it, so Windows would delete it$/u).length).toBe(1);
    await mainProcess.checkpointAsync("large-file-kept");
  });

  test.describe("without a trash folder", () => {
    test.use({ mainProcessEnvironment: process.platform === "linux" ? { HOME: os.tmpdir(), XDG_DATA_HOME: path.join(os.devNull, "none") } : {} });

    test("an item stays where it is when Linux can't make its trash folder", async ({ mainProcess }) => {
      test.skip(process.platform !== "linux", "Only Linux keeps its trash in a folder the environment names.");
      await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      const own = path.join(mainProcess.dataDirectory, "modules", "notes", "scratch");
      await mkdir(own, { recursive: true });
      await writeFile(path.join(own, "draft.txt"), "a draft");

      expect(await moveAsync(mainProcess, "scratch", "draft.txt")).toBe("Unavailable");
      expect(await readFile(path.join(own, "draft.txt"), "utf8")).toBe("a draft");
      await expect.poll(() => mainProcess.acceptFailures(/Unable to create trash directory/u).length).toBe(1);
      await expect.poll(() => mainProcess.acceptFailures(/An item was not moved to the trash: the system gave no error code$/u).length).toBe(1);
      await mainProcess.checkpointAsync("item-kept-without-a-trash");
    });
  });
});
