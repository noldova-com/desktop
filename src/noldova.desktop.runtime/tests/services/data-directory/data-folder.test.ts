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

import { Resources } from "../../../src/resources.js";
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

    Assert.isNull(await DataFolder.closeAsync(data, process.platform, process.env));

    Assert.areEqual(0o700, (await stat(data)).mode & 0o777);
    Assert.areEqual(0, (await readdir(data)).length);
  }

  @TestMethod
  public async saysWhyTheFolderStaysOpenAndKeepsIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "data");

    const line = await DataFolder.closeAsync(data, "linux", process.env, { protectAsync: () => Promise.reject(new Error("EPERM: no such rights")) });

    Assert.areEqual(`The data folder ${data} could not be made private to its user: Error: EPERM: no such rights`, line);
    Assert.isTrue(existsSync(data));
  }

  @TestMethod
  public async saysWhichRightsTheDiskKeptInstead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "data");
    await mkdir(data);
    await chmod(data, 0o755);
    const kept = ((await stat(data)).mode & 0o777).toString(8);

    const line = await DataFolder.closeAsync(data, "linux", process.env, { protectAsync: () => Promise.resolve() });

    Assert.areEqual(`The data folder ${data} could not be made private to its user: its rights stayed ${kept}`, line);
  }

  @TestMethod
  @TestData(0o700, null)
  @TestData(0o755, "755")
  @TestData(0o500, "500")
  @TestData(0o300, "300")
  public countsOnlyTheWholeSetOfTheUsersRightsAsPrivate(rights: number, kept: string | null): void {
    Assert.areEqual(Object.isNull(kept) ? null : `The data folder data could not be made private to its user: its rights stayed ${kept}`, Resources.explainDataFolderRights("data", rights));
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
    Assert.areEqual(0o700, (await stat(open)).mode & 0o777);
    Assert.isTrue(!isMade || ((await stat(missing)).mode & 0o777) === 0o700);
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
    Assert.isNull(await DataFolder.closeAsync(data, "win32", process.env, { protectAsync: () => Promise.reject(new Error("asked")) }));

    Assert.isFalse(existsSync(data));
  }
}
