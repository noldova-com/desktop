/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FileFlush } from "../../../src/services/files/file-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class FileFlushTests {
  @TestMethod
  public async leavesAFolderAloneOnWindowsWhereItCannotBeFlushed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "missing");

    await FileFlush.flushFolderAsync(missing, "win32");
    const failure = await Assert.throwsAsync(() => FileFlush.flushFolderAsync(missing, "linux"), Error);

    Assert.isTrue(failure.message.startsWith("ENOENT"), failure.message);
  }
}
