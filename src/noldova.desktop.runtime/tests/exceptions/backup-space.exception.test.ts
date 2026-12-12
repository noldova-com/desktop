/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BackupSpaceException, RuntimeException } from "@noldova/desktop.runtime";

@TestClass
export class BackupSpaceExceptionTests {
  @TestMethod
  public keepsItsFactsAndNamesBothAmountsInWholeMegabytes(): void {
    const exception = new BackupSpaceException("/data/notes.sqlite", "/data/backups", 10_120_000_001, 1_999_999);

    Assert.areEqual("The backup of /data/notes.sqlite needs 10,121 MB free in /data/backups, but only 1 MB is free, so the database was left as it was. "
      + "Free up space on that drive and start again.", exception.message);
    Assert.areEqual("/data/notes.sqlite,/data/backups,10120000001,1999999",
      [exception.file, exception.folder, exception.neededBytes, exception.freeBytes].join(","));
    Assert.isUndefined(exception.cause);
    Assert.isTrue(exception instanceof RuntimeException);
    Assert.areEqual("BackupSpaceException", exception.name);
  }
}
