/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import { mkdir, readdir } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, DataDirectoryInspector, DataDirectoryState, LaunchStartFailedException, OwnershipLock, RuntimeLog } from "@noldova/desktop.runtime";

import { FullDisk } from "../../../src/services/files/full-disk.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FullDiskFixture } from "../../fixtures/full-disk.fixture.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";

@TestClass
export class FullDiskTests {
  @TestMethod
  public async findsNoFullDiskWhereAFileCanBeWrittenAndLeavesNothingThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);

    const disk = await FullDisk.findAsync(directory);

    Assert.isNull(disk);
    Assert.areEqual("logs", (await readdir(folder.path)).join());
    Assert.areEqual(0, (await readdir(directory.logsFolder)).length);
  }

  @TestMethod
  @TestData("ENOSPC")
  @TestData("EDQUOT")
  public async findsAFullDiskByARefusedWriteAlsoWhereTheSystemReportsFreeSpace(code: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    await mkdir(directory.logsFolder);
    using full = new FullDiskFixture(folder.path, 1_700_000, code);

    const disk = await FullDisk.findAsync(directory);

    Assert.areEqual(folder.path, disk?.folder);
    Assert.areEqual(1_700_000, disk?.freeBytes);
    Assert.areEqual(101_700_000, disk?.neededBytes);
    Assert.areEqual(1, full.refused.length);
    Assert.areEqual(0, (await readdir(directory.logsFolder)).length);
  }

  @TestMethod
  public async findsNoFullDiskWhenTheWriteIsRefusedForAnotherReason(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    await mkdir(directory.logsFolder);
    using full = new FullDiskFixture(folder.path, 0, "EACCES");

    Assert.isNull(await FullDisk.findAsync(directory));
    Assert.areEqual(1, full.refused.length);
  }

  @TestMethod
  public async leavesAFileItCouldNotRemoveWhereItCountsAsNoDataAndTheNextStartRemovesIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const removing = mock.method(fs.promises, "rm", () => Promise.reject(FullDiskFixture.create("EBUSY")));
    syncBuiltinESMExports();
    try {
      Assert.isNull(await FullDisk.findAsync(directory));
    }
    finally {
      removing.mock.restore();
      syncBuiltinESMExports();
    }
    const left = await readdir(directory.logsFolder);

    Assert.areEqual(1, left.length);
    Assert.areEqual(DataDirectoryState.Empty, (await DataDirectoryInspector.inspectAsync(directory)).state);
    using lock = OwnershipLock.acquire(directory);
    const log = await RuntimeLog.openAsync(lock, null);
    await log.closeAsync();
    Assert.isFalse((await readdir(directory.logsFolder)).includes(left.join()));
  }

  @TestMethod
  public async writesNothingAboveADataDirectoryThatIsNotThereYet(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "noldova", "desktop");
    using full = new FullDiskFixture(folder.path, 0);

    const disk = await FullDisk.findAsync(new DataDirectory(missing));

    Assert.areEqual(missing, disk?.folder);
    Assert.areEqual("logs", full.refused.join());
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async measuresFromTheTopOfADriveThatIsNotThere(): Promise<void> {
    const top = path.join(path.parse(process.cwd()).root, "missing-drive");
    using _full = new FullDiskFixture(top, 0);

    const disk = await FullDisk.findAsync(new DataDirectory(path.join(top, "data")));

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
