/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ProcessStartException, SecretInputRefusedException } from "@noldova/desktop.runtime";

@TestClass
export class SecretInputRefusedExceptionTests {
  @TestMethod
  public keepsItsFactsAndFormatsItsMessage(): void {
    const exception = new SecretInputRefusedException("claude");

    Assert.areEqual("claude was given a secret input, which a program gets on its file descriptor 3 only on macOS and Linux; "
      + "on Windows, hand the secret over another way.", exception.message);
    Assert.areEqual("claude", exception.program);
    Assert.isUndefined(exception.cause);
    Assert.isTrue(exception instanceof ProcessStartException);
    Assert.areEqual("SecretInputRefusedException", exception.name);
  }
}
