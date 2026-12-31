/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { KeyFolderNotPrivateException } from "@noldova/desktop.runtime";

import { KeyFolderRefusal } from "../../src/models/key-folder-refusal.js";

@TestClass
export class KeyFolderRefusalTests {
  @TestMethod
  @TestData(false)
  @TestData(true)
  public keepsTheRefusalAmongOtherLines(isOfAnotherAccount: boolean): void {
    const written = KeyFolderRefusal.format(new KeyFolderNotPrivateException("/data/a \"b\"\nc", "Error: EIO: not read", isOfAnotherAccount));

    const read = KeyFolderRefusal.find(`Earlier line.\n${written}\nLater line.\n`);

    Assert.areEqual(JSON.stringify(["/data/a \"b\"\nc", "Error: EIO: not read", isOfAnotherAccount]), JSON.stringify([read?.folder, read?.reason, read?.isOfAnotherAccount]));
  }

  @TestMethod
  @TestData("")
  @TestData("Error: The database is damaged.\n")
  @TestData("key-folder-not-private {\"folder\":\"/da")
  @TestData("key-folder-not-private {\"folder\":\"/data\"}\n")
  public findsNoneWhereNoneIsWhole(text: string): void {
    Assert.isNull(KeyFolderRefusal.find(text));
  }
}
