/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ChangesNotSavedException, RuntimeException } from "@noldova/desktop.runtime";

@TestClass
export class ChangesNotSavedExceptionTests {
  @TestMethod
  public keepsItsReasonAndItsCause(): void {
    const cause = new Error("The disk is full.");

    const exception = new ChangesNotSavedException("database or disk is full", { cause });

    Assert.areEqual("database or disk is full", exception.reason);
    Assert.isTrue(exception.message.includes("database or disk is full"), exception.message);
    Assert.areEqual(cause, exception.cause);
    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("ChangesNotSavedException", exception.name);
  }
}
