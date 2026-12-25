/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { LaunchStartFailedException } from "@noldova/desktop.runtime";

import { FullDisk } from "../../../src/services/files/full-disk.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FullDiskFixture } from "../../fixtures/full-disk.fixture.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";

@TestClass
export class FullDiskTests {
  @TestMethod
  public async findsNoFullDiskWhereAFileCanBeWrittenAndLeavesNothingThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();

    const disk = await FullDisk.findAsync(folder.path);

    Assert.isNull(disk);
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  @TestData("ENOSPC")
  @TestData("EDQUOT")
  public async findsAFullDiskByARefusedWriteAlsoWhereTheSystemReportsFreeSpace(code: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using full = new FullDiskFixture(folder.path, 1_700_000, code);

    const disk = await FullDisk.findAsync(folder.path);

    Assert.areEqual(folder.path, disk?.folder);
    Assert.areEqual(1_700_000, disk?.freeBytes);
    Assert.areEqual(101_700_000, disk?.neededBytes);
    Assert.areEqual(1, full.refused.length);
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async findsNoFullDiskWhenTheWriteIsRefusedForAnotherReason(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using full = new FullDiskFixture(folder.path, 0, "EACCES");

    Assert.isNull(await FullDisk.findAsync(folder.path));
    Assert.areEqual(1, full.refused.length);
  }

  @TestMethod
  public async writesNothingAboveADataDirectoryThatIsNotThereYet(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "noldova", "desktop");
    using full = new FullDiskFixture(folder.path, 0);

    const disk = await FullDisk.findAsync(missing);

    Assert.areEqual(missing, disk?.folder);
    Assert.areEqual("desktop", full.refused.join());
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async measuresFromTheTopOfADriveThatIsNotThere(): Promise<void> {
    const top = path.join(path.parse(process.cwd()).root, "missing-drive");
    using _full = new FullDiskFixture(top, 0);

    const disk = await FullDisk.findAsync(path.join(top, "data"));

    Assert.areEqual(100_000_000, disk?.neededBytes);
  }

  @TestMethod
  public suspectsAFullDiskOnlyFromTheFailuresOneCauses(): void {
    const refused = FullDiskFixture.create("ENOSPC");
    const looped = new Error("first");
    looped.cause = new Error("second", { cause: looped });

    Assert.areEqual("true,true,true,true,true", [
      refused, FullDiskFixture.create("EDQUOT"), new LaunchStartFailedException("node", new ExceptionOptions(refused)),
      SqliteIoFailureFixture.create(14), SqliteIoFailureFixture.create(266)
    ].map(t => FullDisk.isSuspectedFrom(t)).join());
    Assert.areEqual("false,false,false,false,false", [
      FullDiskFixture.create("EACCES"), FullDiskFixture.create("ERR_SQLITE_ERROR"), SqliteIoFailureFixture.create(11), looped, "ENOSPC"
    ].map(t => FullDisk.isSuspectedFrom(t)).join());
  }
}
