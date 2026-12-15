/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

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
  public async makesNothingOutsideMacOs(platform: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source");
    await writeFile(file, "held");

    Assert.isFalse(FileClone.create(platform).clone(file, path.join(folder.path, "target")));
    Assert.areEqual("source", (await readdir(folder.path)).join());
  }

  @TestMethod
  public asksTheAddonOnMacOs(): void {
    Assert.throws(() => FileClone.create("darwin").clone("missing", "target"), Error);
  }

  @TestMethod
  @TestData("true")
  @TestData("false")
  public async answersWhatTheAddonDoesOnMacOs(answer: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source");
    await writeFile(file, "held");
    await using module = await AddonModuleFixture.createAsync(`{ cloneFile(file, target) { return file === ${JSON.stringify(file)} && target === "b" && ${answer}; } }`);

    Assert.areEqual(answer, String(new FileClone(new NativeAddon<IPosixProcessAddon>(module.file, ["cloneFile"])).clone(file, "b")));
  }

  @TestMethod
  @TestData("return true;")
  @TestData("throw new Error('refused');")
  @PlatformFixture.posixOnly()
  public async keepsTheFileToItsOwnerDuringTheCloneAndThenGivesItsModeBack(end: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source");
    const seen = path.join(folder.path, "seen");
    await writeFile(file, "held");
    await chmod(file, 0o640);
    await using module = await AddonModuleFixture.createAsync(`{ cloneFile(file, target) {
      const fs = require("node:fs");
      fs.writeFileSync(target, (fs.statSync(file).mode & 0o777).toString(8));
      ${end}
    } }`);
    const clone = new FileClone(new NativeAddon<IPosixProcessAddon>(module.file, ["cloneFile"]));

    if (end.startsWith("throw"))
      Assert.throws(() => clone.clone(file, seen), Error);
    else
      Assert.isTrue(clone.clone(file, seen));

    Assert.areEqual("600", await readFile(seen, "utf8"));
    Assert.areEqual("640", ((await stat(file)).mode & 0o777).toString(8));
  }

  @TestMethod
  public async refusesAnAddonWithoutTheFunctionOrWithAnotherAnswer(): Promise<void> {
    await using without = await AddonModuleFixture.createAsync("{}");
    await using other = await AddonModuleFixture.createAsync("{ cloneFile() { return 0; } }");

    Assert.throws(() => new FileClone(new NativeAddon<IPosixProcessAddon>(without.file, [])).clone("a", "b"), AddonIncompleteException);
    Assert.throws(() => new FileClone(new NativeAddon<IPosixProcessAddon>(other.file, ["cloneFile"])).clone(other.file, "b"), AddonUnexpectedValueException);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async clonesOnMacOsAndNeverOverAnotherFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source");
    const target = path.join(folder.path, "target");
    await writeFile(file, "held");

    Assert.isTrue(FileClone.create().clone(file, target));
    await writeFile(file, "changed");
    const exception = Assert.throws(() => FileClone.create().clone(file, target), Error);

    Assert.areEqual("held", await readFile(target, "utf8"));
    Assert.areEqual("clonefile failed: File exists", exception.message);
  }
}
