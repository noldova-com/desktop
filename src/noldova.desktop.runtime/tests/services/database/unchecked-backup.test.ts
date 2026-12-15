/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { UncheckedBackup } from "../../../src/services/database/unchecked-backup.js";

@TestClass
export class UncheckedBackupTests {
  @TestMethod
  public readsTheBackupsOwnerAndSeriesFromItsName(): void {
    const backup = UncheckedBackup.parse("git-host-before-migration-12-20261001T080910Z.sqlite");

    Assert.areEqual("git-host-before-migration-12-20261001T080910Z.sqlite,git-host,git-host-before-migration-12-", [backup?.name, backup?.owner, backup?.series].join());
  }

  @TestMethod
  @TestData("notes-before-migration-2-20261001T080910Z.sqlite-unchecked")
  @TestData("notes-before-migration-2-20261001T080910Z.sqlite-record")
  @TestData("notes-before-migration-2-20261001T080910Z.sqlite-damaged")
  @TestData("notes-before-update-20261001T080910Z.sqlite")
  @TestData("Notes-before-migration-2-20261001T080910Z.sqlite")
  @TestData("my-notes-before-migration-2-20261001T080910Z.sqlite.txt")
  public readsNoBackupFromAnotherName(name: string): void {
    Assert.isNull(UncheckedBackup.parse(name));
  }

  @TestMethod
  public listsTheBackupsWithTheMarkerNewestFirstAndThenByPosition(): void {
    const names = ["notes-before-migration-3-20261001T080910Z.sqlite", "notes-before-migration-2-20261002T080910Z.sqlite", "tasks-before-migration-10-20261001T080910Z.sqlite"];

    const listed = UncheckedBackup.list([...names, ...names.map(t => `${t}-unchecked`), "gone-before-migration-2-20261001T080910Z.sqlite-unchecked",
      "notes-before-migration-4-20261001T080910Z.sqlite", "copy.sqlite", "copy.sqlite-unchecked"], "-unchecked");

    Assert.areEqual([names[1], names[2], names[0]].join(), listed.map(t => t.name).join());
  }
}
