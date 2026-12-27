/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../../src/resources.js";
import { CopyFlush } from "../../../src/services/database/copy-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class CopyFlushTests {
  @TestMethod
  public async flushesOnceEnoughStepsWereWrittenAndNeverTwiceAtTheSameTime(): Promise<void> {
    const gates: PromiseWithResolvers<void>[] = [];
    const flush = new CopyFlush(() => {
      const gate = Promise.withResolvers<void>();
      gates.push(gate);
      return gate.promise;
    });
    const started: number[] = [];

    CopyFlushTests.write(flush, Resources.backupStepsPerFlush - 1);
    started.push(gates.length);
    flush.step();
    started.push(gates.length);
    CopyFlushTests.write(flush, 3 * Resources.backupStepsPerFlush);
    started.push(gates.length);
    gates[0]?.resolve();
    await flush.waitAsync();
    flush.step();
    started.push(gates.length);
    gates[1]?.resolve();
    await flush.waitAsync();
    flush.requireFlushed();

    Assert.areEqual("0,1,1,2", started.join());
  }

  @TestMethod
  public async saysWhyAFlushFailedOnceTheCopyEnded(): Promise<void> {
    const flush = new CopyFlush(() => Promise.reject(new TypeError("Fixture could not flush")));

    CopyFlushTests.write(flush, Resources.backupStepsPerFlush);
    await flush.waitAsync();

    Assert.areEqual("Fixture could not flush", Assert.throws(() => flush.requireFlushed(), TypeError).message);
  }

  @TestMethod
  public async flushesTheFileWhileItIsWrittenAndPassesOnWhyACopyFailed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "copy.sqlite");
    await writeFile(file, "begun");

    await CopyFlush.runAsync(file, async step => {
      await writeFile(file, "copied");
      for (let index = 0; index < Resources.backupStepsPerFlush; index++)
        step();
    });
    const failed = await Assert.throwsAsync(() => CopyFlush.runAsync(file, () => Promise.reject(new TypeError("Fixture could not copy"))), TypeError);

    Assert.areEqual("copied Fixture could not copy", `${await readFile(file, "utf8")} ${failed.message}`);
  }

  private static write(flush: CopyFlush, steps: number): void {
    for (let index = 0; index < steps; index++)
      flush.step();
  }
}
