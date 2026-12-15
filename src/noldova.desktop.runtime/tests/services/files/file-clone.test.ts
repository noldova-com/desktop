/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { constants } from "node:fs";
import type { PathLike } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { AddonIncompleteException } from "../../../src/exceptions/addon-incomplete.exception.js";
import { AddonUnexpectedValueException } from "../../../src/exceptions/addon-unexpected-value.exception.js";
import type { IPosixProcessAddon } from "../../../src/interfaces/i-posix-process-addon.js";
import { FileClone } from "../../../src/services/files/file-clone.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class FileCloneTests {
  @TestMethod
  @TestData("linux")
  @TestData("win32")
  public async asksNodeForACloneOrNothingOutsideMacOs(platform: string): Promise<void> {
    const calls = await FileCloneTests.cloneWithAsync(platform, null);

    Assert.areEqual(`true a b ${constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE_FORCE}`, calls);
  }

  @TestMethod
  public async neverAsksNodeForACloneOnMacOs(): Promise<void> {
    await Assert.throwsAsync(() => FileCloneTests.cloneWithAsync("darwin", null), Error);
  }

  @TestMethod
  @TestData("ENOTSUP")
  @TestData("EOPNOTSUPP")
  @TestData("ENOSYS")
  @TestData("EXDEV")
  @TestData("EINVAL")
  @TestData("ENOSPC")
  public async saysWhenTheFileSystemRefusesTheClone(code: string): Promise<void> {
    Assert.isTrue((await FileCloneTests.cloneWithAsync("linux", code)).startsWith("false a b "));
  }

  @TestMethod
  public async passesOnAnyOtherFailure(): Promise<void> {
    const exception = await Assert.throwsAsync(() => FileCloneTests.cloneWithAsync("linux", "EACCES"), Error);

    Assert.areEqual("EACCES: refused", exception.message);
  }

  @TestMethod
  @TestData("true")
  @TestData("false")
  public async answersWhatTheAddonDoesOnMacOs(answer: string): Promise<void> {
    await using module = await AddonModuleFixture.createAsync(`{ cloneFile(file, target) { return file === "a" && target === "b" && ${answer}; } }`);

    Assert.areEqual(answer, String(await new FileClone(new NativeAddon<IPosixProcessAddon>(module.file, ["cloneFile"])).cloneAsync("a", "b")));
  }

  @TestMethod
  public async refusesAnAddonWithoutTheFunctionOrWithAnotherAnswer(): Promise<void> {
    await using without = await AddonModuleFixture.createAsync("{}");
    await using other = await AddonModuleFixture.createAsync("{ cloneFile() { return 0; } }");

    await Assert.throwsAsync(() => new FileClone(new NativeAddon<IPosixProcessAddon>(without.file, [])).cloneAsync("a", "b"), AddonIncompleteException);
    await Assert.throwsAsync(() => new FileClone(new NativeAddon<IPosixProcessAddon>(other.file, ["cloneFile"])).cloneAsync("a", "b"), AddonUnexpectedValueException);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async clonesOnMacOsAndNeverOverAnotherFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source");
    const target = path.join(folder.path, "target");
    await writeFile(file, "held");

    Assert.isTrue(await FileClone.create().cloneAsync(file, target));
    await writeFile(file, "changed");
    const exception = await Assert.throwsAsync(() => FileClone.create().cloneAsync(file, target), Error);

    Assert.areEqual("held", await readFile(target, "utf8"));
    Assert.areEqual("clonefile failed: File exists", exception.message);
  }

  private static async cloneWithAsync(platform: string, code: string | null): Promise<string> {
    const calls: string[] = [];
    const copying = mock.method(fs.promises, "copyFile", (file: PathLike, target: PathLike, mode: number): Promise<void> => {
      calls.push(`${String(file)} ${String(target)} ${mode}`);
      return Object.isNull(code) ? Promise.resolve() : Promise.reject(Object.assign(new Error(`${code}: refused`), { code }));
    });
    syncBuiltinESMExports();
    try {
      return `${await FileClone.create(platform).cloneAsync("a", "b")} ${calls.join()}`;
    }
    finally {
      copying.mock.restore();
      syncBuiltinESMExports();
    }
  }
}
