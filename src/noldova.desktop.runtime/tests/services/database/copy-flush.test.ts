/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { CopyFlush } from "../../../src/services/database/copy-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { CopyHandleFixture } from "../../fixtures/copy-handle.fixture.js";

@TestClass
export class CopyFlushTests {
  private static readonly TARGET: number = 32 * 1024 * 1024;

  @TestMethod
  public async flushesOnceThirtyTwoMebibytesWereWrittenAndNeverTwiceAtTheSameTime(): Promise<void> {
    const gates: PromiseWithResolvers<void>[] = [];
    const flush = new CopyFlush(() => {
      const gate = Promise.withResolvers<void>();
      gates.push(gate);
      return gate.promise;
    });
    const started: number[] = [];

    for (const written of [CopyFlushTests.TARGET - 1, CopyFlushTests.TARGET, 3 * CopyFlushTests.TARGET]) {
      flush.note(written);
      started.push(gates.length);
    }
    gates[0]?.resolve();
    await flush.endAsync();
    for (const written of [2 * CopyFlushTests.TARGET - 1, 2 * CopyFlushTests.TARGET]) {
      flush.note(written);
      started.push(gates.length);
    }
    gates[1]?.resolve();
    await flush.endAsync();

    Assert.areEqual("0,1,1,1,2", started.join());
  }

  @TestMethod
  @TestData("", "sync", "", "sync")
  @TestData("copy", "sync", "", "copy")
  @TestData("copy", "", "close", "copy")
  @TestData("", "sync", "close", "sync")
  @TestData("copy", "sync", "close", "copy")
  @TestData("", "", "close", "close")
  public async closesTheFileAndSaysWhatFailedFirst(copy: string, sync: string, close: string, expected: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "copy.sqlite");
    await writeFile(file, "begun");
    using handle = new CopyHandleFixture("copy.sqlite", () => CopyFlushTests.endAsync(sync), () => CopyFlushTests.endAsync(close));

    const failed = await Assert.throwsAsync(() => CopyFlush.runAsync(file, flush => {
      flush.note(CopyFlushTests.TARGET);
      return CopyFlushTests.endAsync(copy);
    }), TypeError);

    Assert.areEqual(`${expected} 1 1`, `${failed.message} ${handle.synced} ${handle.closed}`);
  }

  @TestMethod
  public async waitsForARunningFlushWhenTheCopyFailsAndKeepsTheCopysReason(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "copy.sqlite");
    await writeFile(file, "begun");
    const syncing = Promise.withResolvers<void>();
    const copying = Promise.withResolvers<void>();
    using handle = new CopyHandleFixture("copy.sqlite", () => syncing.promise);
    const seen: string[] = [];

    const running = Assert.throwsAsync(() => CopyFlush.runAsync(file, flush => {
      flush.note(CopyFlushTests.TARGET);
      copying.resolve();
      return Promise.reject(new TypeError("copy"));
    }), TypeError).finally(() => seen.push("ended"));
    await copying.promise;
    await writeFile(path.join(folder.path, "other"), "written meanwhile");
    seen.push(`closed ${handle.closed}`);
    syncing.reject(new TypeError("sync"));

    Assert.areEqual("copy", (await running).message);
    Assert.areEqual("closed 0,ended", seen.join());
    Assert.areEqual(1, handle.closed);
  }

  private static endAsync(reason: string): Promise<void> {
    return reason.length === 0 ? Promise.resolve() : Promise.reject(new TypeError(reason));
  }
}
