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
import { MigrationSpaceException, RuntimeException } from "@noldova/desktop.runtime";

@TestClass
export class MigrationSpaceExceptionTests {
  @TestMethod
  public keepsItsFactsAndSaysHowMuchSpaceToFree(): void {
    const cause = new Error("database or disk is full");
    const exception = new MigrationSpaceException("database of the module notes", "create-tags", "/data/notes.sqlite", 10_120_000_001, 1_999_999, new ExceptionOptions(cause));

    Assert.areEqual("The migration create-tags of the database of the module notes ran out of disk space and was rolled back. "
      + "Make sure at least 10,121 MB is free on the drive of /data/notes.sqlite, where 1 MB is free now, and start again.", exception.message);
    Assert.areEqual("create-tags,/data/notes.sqlite,10120000001,1999999",
      [exception.migrationId, exception.file, exception.neededBytes, exception.freeBytes].join(","));
    Assert.areEqual<unknown>(cause, exception.cause);
    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("MigrationSpaceException", exception.name);
  }
}
