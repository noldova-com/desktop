/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { chmod, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { DataFolder } from "../../../src/services/data-directory/data-folder.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class DataFolderTests {
  @TestMethod
  @TestData(false)
  @TestData(true)
  public async makesTheFolderAndClosesItToOtherAccounts(isThere: boolean): Promise<void> {
    if (process.platform === "win32")
      return;
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "home", "data");
    if (isThere) {
      await mkdir(data, { recursive: true });
      await chmod(data, 0o755);
    }

    Assert.isNull(await DataFolder.closeAsync(data, process.platform));

    Assert.areEqual(0o700, (await stat(data)).mode & 0o7777);
    Assert.areEqual(0, (await readdir(data)).length);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async closesTheFolderAtOnceAndMakesAMissingOneOnlyWhenAsked(isMade: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const open = path.join(folder.path, "open");
    const missing = path.join(folder.path, "missing");
    await mkdir(open);
    await chmod(open, 0o755);

    Assert.isTrue(DataFolder.close(open, "linux", isMade));
    Assert.areEqual(isMade, DataFolder.close(missing, "linux", isMade));

    Assert.areEqual(isMade, existsSync(missing));
    if (process.platform === "win32")
      return;
    Assert.areEqual(0o1700, (await stat(open)).mode & 0o7777);
    Assert.isTrue(DataFolder.close(open, "linux", isMade));
    Assert.areEqual(0o1700, (await stat(open)).mode & 0o7777);
    Assert.isNull(await DataFolder.closeAsync(open, process.platform));
    Assert.isTrue(DataFolder.close(open, "linux", isMade));
    Assert.areEqual(0o700, (await stat(open)).mode & 0o7777);
    Assert.isTrue(!isMade || ((await stat(missing)).mode & 0o7777) === 0o700);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async leavesAnOrdinaryFileWithItsRights(isMade: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "data");
    await writeFile(file, "text");
    await chmod(file, 0o644);
    const { mode } = await stat(file);

    Assert.isFalse(DataFolder.close(file, "linux", isMade));

    Assert.areEqual(mode, (await stat(file)).mode);
  }

  @TestMethod
  public async leavesTheFolderToWindows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "data");

    Assert.isTrue(DataFolder.close(data, "win32"));
    Assert.isNull(await DataFolder.closeAsync(data, "win32"));

    Assert.isFalse(existsSync(data));
  }

  @TestMethod
  public async saysWhyAPlaceThatIsNoFolderCannotBeClosed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "data");
    await writeFile(file, "text");

    const line = await DataFolder.closeAsync(file, "linux");

    Assert.isTrue(line?.startsWith(`The data folder ${file} could not be made private to its user: `) === true, line ?? String.empty);
  }
}
