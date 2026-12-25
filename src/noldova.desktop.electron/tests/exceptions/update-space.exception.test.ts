/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { UpdateSpaceException, UpdateStopException } from "@noldova/desktop.electron";
import { BackupSpaceException } from "@noldova/desktop.runtime";

@TestClass
export class UpdateSpaceExceptionTests {
  @TestMethod
  public saysHowMuchSpaceTheDriveNeedsAndHasAndKeepsItsFactsAndCause(): void {
    const cause = new BackupSpaceException("/data/desktop.sqlite", "/data/backups", 2_479_000_001, 1_900_999_999);

    const failure = new UpdateSpaceException(cause);

    Assert.areEqual("Noldova Desktop Sample needs more disk space for the update, so it didn't start and nothing was changed. "
      + "The drive with /data/backups needs at least 2,480 MB free, and it has 1,900 MB now. Free up some space, then choose Restart to update again.", failure.message);
    Assert.areEqual("/data/backups,2479000001,1900999999", [failure.folder, failure.neededBytes, failure.freeBytes].join());
    Assert.areEqual<unknown>(cause, failure.cause);
    Assert.areEqual("UpdateSpaceException", failure.name);
    Assert.isInstanceOf(failure, UpdateStopException);
  }
}
