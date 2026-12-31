/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { statfs } from "node:fs/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { DiskOwners } from "../../../src/services/discovery/disk-owners.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class DiskOwnersTests {
  @TestMethod
  @TestData(0x4d44, false)
  @TestData(0x2011bab0, false)
  @TestData(0x65735546, false)
  @TestData(0xef53, true)
  public async knowsTheDisksWhoseOwnerIsSetWhenTheyAreMounted(kind: number, canChange: boolean): Promise<void> {
    Assert.areEqual(canChange, await new DiskOwners("linux", () => Promise.resolve(kind)).canChangeAsync("/media/disk"));
    Assert.isTrue(await new DiskOwners("darwin", () => Promise.resolve(kind)).canChangeAsync("/Volumes/Disk"));
  }

  @TestMethod
  public async takesADiskItCannotReadForOneThatKeepsOwners(): Promise<void> {
    Assert.isTrue(await new DiskOwners("linux", () => Promise.reject(new Error("EIO"))).canChangeAsync("/media/disk"));
  }

  @TestMethod
  public async readsTheKindOfARealFoldersDisk(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const canChange = ![0x4d44, 0x2011bab0, 0x65735546].includes((await statfs(folder.path)).type);

    Assert.areEqual(canChange, await new DiskOwners("linux").canChangeAsync(folder.path));
    Assert.areEqual(process.platform !== "linux" || canChange, await new DiskOwners().canChangeAsync(folder.path));
  }
}
