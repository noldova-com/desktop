/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { RuntimeException } from "@noldova/desktop.runtime";

import { BackupsFolderException } from "../../src/exceptions/backups-folder.exception.js";

@TestClass
export class BackupsFolderExceptionTests {
  @TestMethod
  public namesTheFolderAndKeepsItsCause(): void {
    const cause = new Error("denied");

    const exception = new BackupsFolderException("/data/backups", cause);

    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("BackupsFolderException", exception.name);
    Assert.areEqual("The backups folder /data/backups could not be read: Error: denied", exception.message);
    Assert.areEqual<unknown>(cause, exception.cause);
  }
}
