/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { RuntimeException } from "@noldova/desktop.runtime";

import { EnvironmentUnsettledException } from "../../src/exceptions/environment-unsettled.exception.js";

@TestClass
export class EnvironmentUnsettledExceptionTests {
  @TestMethod
  public saysThatTheVariablesChangedInEachRead(): void {
    const exception = new EnvironmentUnsettledException(10);

    Assert.areEqual("The person's saved variables changed in each of 10 reads.", exception.message);
    Assert.areEqual(10, exception.reads);
    Assert.isUndefined(exception.cause);
    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("EnvironmentUnsettledException", exception.name);
  }
}
