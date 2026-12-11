/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ProcessStartException, SecretInputSpentException } from "@noldova/desktop.runtime";

@TestClass
export class SecretInputSpentExceptionTests {
  @TestMethod
  public keepsItsFactsAndFormatsItsMessage(): void {
    const exception = new SecretInputSpentException("claude");

    Assert.areEqual("claude was given a secret input that an earlier start already took; "
      + "a secret input serves one start, so create a new one for each.", exception.message);
    Assert.areEqual("claude", exception.program);
    Assert.isUndefined(exception.cause);
    Assert.isTrue(exception instanceof ProcessStartException);
    Assert.areEqual("SecretInputSpentException", exception.name);
  }
}
