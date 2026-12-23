/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { SynchronousWait } from "../../src/services/synchronous-wait.js";

@TestClass
export class SynchronousWaitTests {
  @TestMethod
  public waitsBeforeItReturns(): void {
    const start = process.hrtime.bigint();

    SynchronousWait.wait(50);

    Assert.isTrue(process.hrtime.bigint() - start >= 45_000_000n);
  }
}
