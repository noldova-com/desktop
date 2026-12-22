/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { EnvironmentVariable } from "../../src/models/environment-variable.js";

@TestClass
export class EnvironmentVariableTests {
  @TestMethod
  public keepsTheNameAndTheValue(): void {
    const variable = new EnvironmentVariable("TEMP", "C:\\Temp");

    Assert.areEqual("TEMP", variable.name);
    Assert.areEqual("C:\\Temp", variable.value);
  }
}
