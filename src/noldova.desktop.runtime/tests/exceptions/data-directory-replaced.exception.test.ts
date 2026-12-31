/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { DataDirectoryReplacedException } from "../../src/exceptions/data-directory-replaced.exception.js";

@TestClass
export class DataDirectoryReplacedExceptionTests {
  @TestMethod
  public namesTheDirectory(): void {
    const exception = new DataDirectoryReplacedException("/data");

    Assert.areEqual("The data directory /data or its ownership file was replaced while it was being opened.", exception.message);
    Assert.areEqual("DataDirectoryReplacedException", exception.name);
  }
}
