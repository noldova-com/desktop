/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { resolve } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { LaunchPath } from "../../src/services/launch-path.js";

@TestClass
export class LaunchPathTests {
  private static readonly FOLDER: string = resolve("launch", "folder");

  @TestMethod
  public findsTheFirstArgumentAfterTheProgramAgainstTheFolderItStartedIn(): void {
    const found = LaunchPath.find(["/opt/app/app", "--updated", "notes/today.md", "other.md"], true, LaunchPathTests.FOLDER);

    Assert.areEqual(resolve(LaunchPathTests.FOLDER, "notes/today.md"), found);
  }

  @TestMethod
  public skipsTheAppFolderElectronRunsInDevelopment(): void {
    const found = LaunchPath.find(["/opt/electron", "--data-dir=/data", "/src/app", "-psn_0_1", "notes"], false, LaunchPathTests.FOLDER);

    Assert.areEqual(resolve(LaunchPathTests.FOLDER, "notes"), found);
  }

  @TestMethod
  public keepsAPathThatIsAlreadyAbsolute(): void {
    const absolute = resolve("elsewhere", "file.txt");

    Assert.areEqual(absolute, LaunchPath.find(["/opt/app/app", absolute], true, LaunchPathTests.FOLDER));
  }

  @TestMethod
  public findsNoPathAmongSwitchesOrInABlankArgument(): void {
    const found = [
      LaunchPath.find(["/opt/app/app", "--updated", "-psn_0_1"], true, LaunchPathTests.FOLDER),
      LaunchPath.find(["/opt/electron", "/src/app"], false, LaunchPathTests.FOLDER),
      LaunchPath.find(["/opt/app/app", " "], true, LaunchPathTests.FOLDER),
      LaunchPath.find([], true, LaunchPathTests.FOLDER)
    ];

    Assert.areEqual(JSON.stringify([null, null, null, null]), JSON.stringify(found));
  }
}
