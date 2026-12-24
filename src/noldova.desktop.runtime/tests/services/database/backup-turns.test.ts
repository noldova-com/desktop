/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackupTurns } from "../../../src/services/database/backup-turns.js";

@TestClass
export class BackupTurnsTests {
  @TestMethod
  public async takesOneTurnAfterTheOtherAlsoAfterOneThatFails(): Promise<void> {
    const turns = new BackupTurns();
    const first = Promise.withResolvers<void>();
    const seen: string[] = [];

    const failing = turns.takeAsync(async () => {
      seen.push("first");
      await first.promise;
      throw new TypeError("Fixture failed");
    });
    await Promise.resolve();
    const second = turns.takeAsync(() => {
      seen.push("second");
      return Promise.resolve();
    });
    first.resolve();
    await Assert.throwsAsync(() => failing, TypeError);
    await second;

    Assert.areEqual("first,second", seen.join());
  }
}
