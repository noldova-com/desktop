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
    const exception = new MigrationSpaceException("create-tags", "/data/notes.sqlite", "/var/tmp", 10_120_000_001, 1_999_999, new ExceptionOptions(cause));

    Assert.areEqual("There wasn't enough disk space to update the database, and nothing was lost. "
      + "The drive with /var/tmp needs at least 10,121 MB free, and it has 1 MB now. Free up some space, then quit and open the app again.", exception.message);
    Assert.areEqual("create-tags,/data/notes.sqlite,/var/tmp,10120000001,1999999",
      [exception.migrationId, exception.file, exception.folder, exception.neededBytes, exception.freeBytes].join(","));
    Assert.areEqual<unknown>(cause, exception.cause);
    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("MigrationSpaceException", exception.name);
  }
}
