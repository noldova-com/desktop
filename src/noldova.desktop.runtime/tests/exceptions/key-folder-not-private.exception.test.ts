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
    const exception = new KeyFolderNotPrivateException("/Volumes/Shared/data", "its rights stayed 777", false, new ExceptionOptions(cause));

    Assert.isInstanceOf(exception, RuntimeException);
    Assert.areEqual("KeyFolderNotPrivateException", exception.name);
    Assert.areEqual("Noldova Desktop Sample can't keep the folder /Volumes/Shared/data private. Other accounts on this computer could read what's in it. "
      + "Move the folder back to its usual place, or to a disk that keeps files private. Then open Noldova Desktop Sample again.", exception.message);
    Assert.areEqual("/Volumes/Shared/data", exception.folder);
    Assert.isFalse(exception.isOfAnotherAccount);
    Assert.areEqual("its rights stayed 777", exception.reason);
    Assert.areEqual(cause, exception.cause);
  }

  @TestMethod
  public asksForTheOwnerWhenTheFolderBelongsToAnotherAccount(): void {
    const exception = new KeyFolderNotPrivateException("/Volumes/Shared/data", "it belongs to another user", true);

    Assert.areEqual("Noldova Desktop Sample can't keep the folder /Volumes/Shared/data private. This folder belongs to another account on this computer. "
      + "Make your account its owner, then open Noldova Desktop Sample again.", exception.message);
    Assert.isTrue(exception.isOfAnotherAccount);
  }
}
