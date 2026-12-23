/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { LinuxLibrary } from "../../../src/services/packages/linux-library.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class LinuxLibraryTests {
  @TestMethod
  @TestData("linux", "#!/bin/sh\nLIB=/lib/ld-musl-x86_64.so.1\n", "musl")
  @TestData("linux", "#!/bin/bash\n# GNU libc\n", "glibc")
  @TestData("darwin", "musl", "")
  @TestData("win32", "musl", "")
  public async readsTheLibraryFromTheLoadersScriptOnLinuxOnly(platform: string, script: string, expected: string): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ ldd: script });

    Assert.areEqual(expected, await LinuxLibrary.readAsync(platform, path.join(tree.path, "ldd")));
  }

  @TestMethod
  public async takesGlibcWithoutTheLoadersScript(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();

    Assert.areEqual("glibc", await LinuxLibrary.readAsync("linux", path.join(tree.path, "ldd")));
  }
}
