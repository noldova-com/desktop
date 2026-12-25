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
import { LaunchException, LaunchSpaceException } from "@noldova/desktop.runtime";

@TestClass
export class LaunchSpaceExceptionTests {
  @TestMethod
  public keepsItsFactsAndNamesBothAmountsInWholeMegabytes(): void {
    const cause = new Error("ENOSPC");
    const exception = new LaunchSpaceException("/data", 101_700_000, 1_700_000, new ExceptionOptions(cause));

    Assert.areEqual("The disk is full. The drive with /data needs at least 102 MB free, and it has 1 MB now. Free up some space, then try again.", exception.message);
    Assert.areEqual("/data,101700000,1700000", [exception.folder, exception.neededBytes, exception.freeBytes].join(","));
    Assert.isTrue(exception.cause === cause);
    Assert.isTrue(exception instanceof LaunchException);
    Assert.areEqual("LaunchSpaceException", exception.name);
  }
}
