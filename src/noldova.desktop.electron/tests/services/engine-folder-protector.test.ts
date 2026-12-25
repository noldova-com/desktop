/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { mkdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { EngineFolderProtector } from "../../src/services/engine-folder-protector.js";
import { FakeFolderProtector } from "../fixtures/fake-folder-protector.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class EngineFolderProtectorTests {
  @TestMethod
  @TestData("darwin", "/bin/chmod -N folder")
  @TestData("linux", "")
  @TestData("win32", "")
  public async clearsAFoldersAccessListOnMacOSBeforeItProtectsIt(platform: string, expected: string): Promise<void> {
    const calls: string[] = [];
    const inner = new FakeFolderProtector();
    const command = {
      runAsync: (file: string, args: readonly string[]): Promise<string> => {
        calls.push(`${[file, ...args].join(" ")}${inner.folders.join()}`);
        return Promise.resolve(String.empty);
      }
    };

    await new EngineFolderProtector(platform, command, inner).protectAsync("folder");

    Assert.areEqual(expected, calls.join());
    Assert.areEqual("folder", inner.folders.join());
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async leavesARealFolderWithAnInheritedEntryToThePersonAlone(): Promise<void> {
    const parent = await FolderCreation.createTemporaryAsync("desktop-engine-protector-");
    try {
      execFileSync("/bin/chmod", ["+a", "group:everyone allow list,search,file_inherit,directory_inherit", parent]);
      const folder = join(parent, "downloads");
      await mkdir(folder);
      const before = EngineFolderProtectorTests.list(folder);

      await EngineFolderProtector.create("darwin", {}).protectAsync(folder);

      const after = EngineFolderProtectorTests.list(folder);
      Assert.isTrue(before.includes("group:everyone inherited allow"), before);
      Assert.isFalse(after.includes("group:everyone"), after);
      Assert.areEqual(0o700, (await stat(folder)).mode & 0o777);
    }
    finally {
      await rm(parent, { recursive: true, force: true });
    }
  }

  private static list(folder: string): string {
    return execFileSync("/bin/ls", ["-led", folder], { encoding: "utf8" });
  }
}
