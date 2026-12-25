/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Dirent, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { LiveFolderFixture } from "./fixtures/live-folder.fixture.ts";

test.describe("live folder fixture", () => {
  let root: string;
  let taken: string;
  let inner: string;

  test.beforeEach(({}, testInfo) => {
    root = testInfo.outputPath("live");
    taken = path.join(root, "taken");
    inner = path.join(taken, "inner");
    mkdirSync(inner, { recursive: true });
    writeFileSync(path.join(root, "kept.txt"), "kept");
    writeFileSync(path.join(inner, "waiting.txt"), "waiting");
  });

  const refusalOf = (code: string): Error => Object.assign(new Error(code), { code });
  const listAsync = (folder: string): Promise<readonly Dirent[]> => readdir(folder, { withFileTypes: true });
  const namesAsync = async (folder: LiveFolderFixture, from: string = root): Promise<readonly string[]> =>
    (await folder.filesAsync(from)).map(t => path.relative(root, t)).sort();

  test("list every file under a folder, and nothing for one that isn't there", async () => {
    expect(await namesAsync(new LiveFolderFixture())).toEqual(["kept.txt", path.join("taken", "inner", "waiting.txt")]);
    expect(await namesAsync(new LiveFolderFixture(), path.join(root, "none"))).toEqual([]);
  });

  test("take a folder that goes away between the two reads as one that holds nothing", async () => {
    const folder = new LiveFolderFixture(async t => {
      const entries = await listAsync(t);
      if (t === root)
        rmSync(taken, { recursive: true });
      return entries;
    });

    expect(await namesAsync(folder)).toEqual(["kept.txt"]);
  });

  test("take a refused folder as gone once its folder no longer lists it or is gone too", async () => {
    for (const gone of [inner, taken]) {
      const folder = new LiveFolderFixture(async t => {
        if (t !== inner)
          return listAsync(t);
        rmSync(gone, { recursive: true });
        throw refusalOf("EPERM");
      });

      expect(await namesAsync(folder)).toEqual(["kept.txt"]);
      mkdirSync(inner, { recursive: true });
    }
  });

  test("fail for a refused folder that is still there and for any other error", async () => {
    for (const refusal of [refusalOf("EPERM"), refusalOf("EACCES"), new Error("Not a system error.")]) {
      const folder = new LiveFolderFixture(t => t === inner ? Promise.reject(refusal) : listAsync(t));

      await expect(namesAsync(folder)).rejects.toBe(refusal);
    }
  });
});
