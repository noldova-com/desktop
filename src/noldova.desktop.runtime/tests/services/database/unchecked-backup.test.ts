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
  public readsTheBackupItsOwnerAndItsSeriesFromTheMarkersName(): void {
    const backup = UncheckedBackup.parse("git-host-before-migration-12-20261001T080910Z.sqlite-unchecked");

    Assert.areEqual("git-host-before-migration-12-20261001T080910Z.sqlite,git-host,git-host-before-migration-12-", [backup?.name, backup?.owner, backup?.series].join());
  }

  @TestMethod
  @TestData("notes-before-migration-2-20261001T080910Z.sqlite")
  @TestData("notes-before-migration-2-20261001T080910Z.sqlite-record")
  @TestData("notes-before-migration-2-20261001T080910Z.sqlite-damaged")
  @TestData("notes-before-update-20261001T080910Z.sqlite-unchecked")
  @TestData("Notes-before-migration-2-20261001T080910Z.sqlite-unchecked")
  @TestData("my-notes-before-migration-2-20261001T080910Z.sqlite-unchecked.txt")
  public readsNoBackupFromAnotherName(name: string): void {
    Assert.isNull(UncheckedBackup.parse(name));
  }

  @TestMethod
  public ordersBackupsByTimeAndThenByPosition(): void {
    const names = ["notes-before-migration-3-20261001T080910Z.sqlite", "notes-before-migration-2-20261002T080910Z.sqlite", "tasks-before-migration-10-20261001T080910Z.sqlite"];

    const sorted = names.map(t => UncheckedBackup.parse(`${t}-unchecked`)).filter(t => !Object.isNull(t)).sort((a, b) => a.compare(b)).map(t => t.name);

    Assert.areEqual([names[0], names[2], names[1]].join(), sorted.join());
  }
}
