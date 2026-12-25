/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DatabaseSpaceException, RuntimeException } from "@noldova/desktop.runtime";

@TestClass
export class DatabaseSpaceExceptionTests {
  @TestMethod
  public keepsItsFactsAndNamesBothAmountsInWholeMegabytes(): void {
    const cause = new Error("unable to open database file");
    const exception = new DatabaseSpaceException("/data/notes.sqlite", "/data", 711_000_001, 1_999_999, new ExceptionOptions(cause));

    Assert.areEqual("The disk is full, so the database couldn't be opened. "
      + "The drive with /data needs at least 712 MB free, and it has 1 MB now. Free up some space, then quit and open the app again.", exception.message);
    Assert.areEqual("/data/notes.sqlite,/data,711000001,1999999",
      [exception.file, exception.folder, exception.neededBytes, exception.freeBytes].join(","));
    Assert.isTrue(exception.cause === cause);
    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("DatabaseSpaceException", exception.name);
  }
}
