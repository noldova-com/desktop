/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { chmod, mkdir, readdir, stat } from "node:fs/promises";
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
  public async saysThatTheFolderStaysOpenWhenTheDiskKeepsItsOwnRights(): Promise<void> {
    if (process.platform === "win32")
      return;
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "data");
    await mkdir(data);
    await chmod(data, 0o755);

    const line = await DataFolder.closeAsync(data, process.platform, process.env, { protectAsync: () => Promise.resolve() });

    Assert.areEqual(`The data folder ${data} could not be made private to its user: its rights stayed 755`, line);
  }

  @TestMethod
  public async leavesTheFolderToWindows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "data");

    Assert.isNull(await DataFolder.closeAsync(data, "win32", process.env, { protectAsync: () => Promise.reject(new Error("asked")) }));

    Assert.isFalse(existsSync(data));
  }
}
