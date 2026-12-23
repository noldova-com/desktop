/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FileFlush } from "../../../src/services/files/file-flush.js";
import { OneStepFile } from "../../../src/services/files/one-step-file.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class OneStepFileTests {
  @TestMethod
  public async createsAFileOnlyWhereNoneIs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "record");

    await OneStepFile.createAsync(file, "first");
    await Assert.throwsAsync(() => OneStepFile.createAsync(file, "second"), Error);

    Assert.areEqual("record first", `${(await readdir(folder.path)).join()} ${await readFile(file, "utf8")}`);
  }

  @TestMethod
  public async leavesTheEarlierTextWhenTheNewOneCannotReachTheDrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "record");
    await writeFile(file, "earlier");
    const flushing = mock.method(FileFlush, "flushAsync", () => Promise.reject(new Error("The drive refused.")));

    try {
      await Assert.throwsAsync(() => OneStepFile.replaceAsync(file, "later"), Error);
    }
    finally {
      flushing.mock.restore();
    }
    const kept = await readFile(file, "utf8");
    await OneStepFile.replaceAsync(file, "later");

    Assert.areEqual("earlier later record", `${kept} ${await readFile(file, "utf8")} ${(await readdir(folder.path)).join()}`);
  }
}
