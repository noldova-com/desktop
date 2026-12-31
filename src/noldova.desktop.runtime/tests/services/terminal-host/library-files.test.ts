/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { LibraryFiles } from "../../../src/services/terminal-host/library-files.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class LibraryFilesTests {
  @TestMethod
  public async takesACopyThatIsNoLongerThereForNoCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lf-");
    const root = path.join(folder.path, "source");
    await mkdir(root);
    await writeFile(path.join(root, "index.js"), "exports.spawn = () => undefined;\n");
    const files = await LibraryFiles.readAsync(root, "file:///pty/index.js");
    await files.copyAsync(path.join(folder.path, "copy"));

    Assert.isTrue(await files.isCopiedToAsync(path.join(folder.path, "copy")));
    Assert.isFalse(await files.isCopiedToAsync(path.join(folder.path, "gone")));
  }
}
