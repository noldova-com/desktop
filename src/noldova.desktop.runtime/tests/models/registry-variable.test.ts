/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { RegistryVariable } from "../../src/models/registry-variable.js";

@TestClass
export class RegistryVariableTests {
  @TestMethod
  public keepsTheNameTheTextAndWhetherItIsExpandable(): void {
    const variable = new RegistryVariable("Path", "%SystemRoot%\\system32", true);

    Assert.areEqual("Path", variable.name);
    Assert.areEqual("%SystemRoot%\\system32", variable.value);
    Assert.isTrue(variable.isExpandable);
  }
}
