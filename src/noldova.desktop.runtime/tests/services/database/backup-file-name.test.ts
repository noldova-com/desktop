/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackupFileName } from "../../../src/services/database/backup-file-name.js";

@TestClass
export class BackupFileNameTests {
  @TestMethod
  public readsTheTimeAndPositionOfANameInTheSeries(): void {
    const migration = BackupFileName.parse("desktop-before-migration-10-20261011T080910Z.sqlite", "desktop-before-migration-");
    const update = BackupFileName.parse("desktop-before-update-20261011T080910Z.sqlite", "desktop-before-update-");

    Assert.areEqual("20261011T080910Z 10", `${String(migration?.stamp)} ${String(migration?.position)}`);
    Assert.areEqual("20261011T080910Z 0", `${String(update?.stamp)} ${String(update?.position)}`);
  }

  @TestMethod
  public readsNothingFromANameOutsideTheSeries(): void {
    Assert.isNull(BackupFileName.parse("notes-before-update-20261011T080910Z.sqlite", "desktop-before-update-"));
    Assert.isNull(BackupFileName.parse("desktop-before-update-20261011T080910Z.sqlite-wal", "desktop-before-update-"));
  }

  @TestMethod
  public takesOnlyATemporaryFileWithATimeTheRuntimeCanWriteForALeftover(): void {
    const times = ["20261003T080910Z", "20280229T235959Z", "20260229T080910Z", "20260230T080910Z", "20261303T080910Z", "20260003T080910Z", "20261000T080910Z",
      "20261003T240000Z", "20261003T086010Z", "20261003T080960Z"];

    for (const suffix of ["", "-journal", "-wal", "-shm", "-clone"])
      for (const kind of ["before-update", "daily"])
        Assert.areEqual(
          "20261003T080910Z,20280229T235959Z",
          times.filter(t => BackupFileName.isLeftover(`notes-${kind}-${t}.sqlite.tmp${suffix}`)).join(","),
          `${kind}${suffix}`);
    for (const kind of ["before-update", "daily"])
      Assert.areEqual(
        "20261003T080910Z,20280229T235959Z",
        times.filter(t => BackupFileName.isLeftover(`notes-${kind}-${t}.sqlite-record.0f8b2c1e-6a4d-4e2b-9c3f-1a2b3c4d5e6f.tmp`)).join(","),
        `${kind} record`);
    Assert.isFalse(BackupFileName.isLeftover("notes-before-update-20261003T080910Z.sqlite"));
    Assert.isFalse(BackupFileName.isLeftover("notes-before-update-20261003T080910Z.sqlite-record"));
    Assert.isFalse(BackupFileName.isLeftover("notes-before-update-20261003T080910Z.sqlite-record.notes.tmp"));
  }

  @TestMethod
  public ordersByTimeAndThenByPositionAsANumber(): void {
    const earliest = BackupFileNameTests.parse("desktop-before-migration-2-20261001T080910Z.sqlite");
    const ninth = BackupFileNameTests.parse("desktop-before-migration-9-20261011T080910Z.sqlite");
    const tenth = BackupFileNameTests.parse("desktop-before-migration-10-20261011T080910Z.sqlite");
    const latest = BackupFileNameTests.parse("desktop-before-migration-11-20261012T080910Z.sqlite");

    const comparisons = [earliest.compare(latest), latest.compare(earliest), ninth.compare(tenth), tenth.compare(ninth), tenth.compare(tenth)];
    const sorted = [tenth, latest, ninth, earliest].sort((a, b) => a.compare(b));

    Assert.areEqual("-1 1 -1 1 0", comparisons.join(" "));
    Assert.areEqual([earliest, ninth, tenth, latest].map(t => t.name).join(","), sorted.map(t => t.name).join(","));
  }

  @TestMethod
  public tellsTheMomentInItsName(): void {
    Assert.areEqual("2026-10-11T08:09:10.000Z", BackupFileNameTests.parse("desktop-before-migration-9-20261011T080910Z.sqlite").moment.toISOString());
  }

  private static parse(name: string): BackupFileName {
    const parsed = BackupFileName.parse(name, "desktop-before-migration-");
    if (Object.isNull(parsed))
      throw new Error(name);
    return parsed;
  }
}
