/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ConnectionException, PeerAccountException } from "@noldova/desktop.runtime";

@TestClass
export class PeerAccountExceptionTests {
  @TestMethod
  public keepsItsReasonAndIsNoConnectionThatMayBeTriedAgain(): void {
    const cause = new Error("EINVAL");

    const exception = new PeerAccountException("The account could not be read.", new ExceptionOptions(cause));

    Assert.areEqual("The account could not be read.", exception.message);
    Assert.areEqual(cause, exception.cause);
    Assert.isFalse(exception instanceof ConnectionException);
    Assert.areEqual("PeerAccountException", exception.name);
  }
}
