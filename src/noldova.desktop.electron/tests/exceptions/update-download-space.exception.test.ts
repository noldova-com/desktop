/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { UpdateDownloadSpaceException, UpdateException } from "@noldova/desktop.electron";

@TestClass
export class UpdateDownloadSpaceExceptionTests {
  @TestMethod
  public saysHowMuchSpaceTheDriveNeedsAndHas(): void {
    const failure = new UpdateDownloadSpaceException("/cache/ready", 2_479_000_001, 1_900_999_999);

    Assert.areEqual("The newer version needs more disk space. The drive with /cache/ready needs at least 2,480 MB free, and it has 1,900 MB now.", failure.message);
    Assert.areEqual("/cache/ready,2479000001,1900999999", [failure.folder, failure.neededBytes, failure.freeBytes].join());
    Assert.isInstanceOf(failure, UpdateException);
  }
}
