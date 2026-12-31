/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { KeyFolderNotPrivateException, RuntimeException } from "@noldova/desktop.runtime";

@TestClass
export class KeyFolderNotPrivateExceptionTests {
  @TestMethod
  public saysWhatThePersonCanDoAndKeepsTheReason(): void {
    const cause = new Error("EIO");
    const exception = new KeyFolderNotPrivateException("/Volumes/Shared/data", "its rights stayed 777", new ExceptionOptions(cause));

    Assert.isInstanceOf(exception, RuntimeException);
    Assert.areEqual("KeyFolderNotPrivateException", exception.name);
    Assert.areEqual("Noldova Desktop Sample can't keep its key private in /Volumes/Shared/data. Other accounts on this computer could read it. "
      + "Move the folder back to its usual place, or to a disk that keeps files private. Then open Noldova Desktop Sample again.", exception.message);
    Assert.areEqual("/Volumes/Shared/data", exception.dataDirectory);
    Assert.areEqual("its rights stayed 777", exception.reason);
    Assert.areEqual(cause, exception.cause);
  }
}
