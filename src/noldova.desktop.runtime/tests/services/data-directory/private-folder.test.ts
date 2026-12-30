/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { PrivateFolder } from "../../../src/services/data-directory/private-folder.js";
import { OwnershipRecordFile } from "../../../src/services/ownership/ownership-record-file.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FolderHandleFixture } from "../../fixtures/folder-handle.fixture.js";

@TestClass
export class PrivateFolderTests {
  private static readonly CLOSED: { readonly explainAsync: () => Promise<null> } = { explainAsync: () => Promise.resolve(null) };

  @TestMethod
  @TestData(0o755)
  @TestData(0o1700)
  @TestData(0o2700)
  @TestData(0o777)
  public async repairsAnOpenFolderMarkedAsUnfinishedUntilItsRecordIsGoneAndItIsChecked(mode: number): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(mode);

    Assert.isNull(await PrivateFolderTests.create(folder.path, handle).closeAsync());

    Assert.areEqual("1700,sync,700,sync,close", handle.steps.join());
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async keepsTheRecordOfAFolderThatWasPrivate(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o700);

    Assert.isNull(await PrivateFolderTests.create(folder.path, handle).closeAsync());

    Assert.areEqual("close", handle.steps.join());
    Assert.isTrue(existsSync(path.join(folder.path, "ownership", "holder.json")));
  }

  @TestMethod
  public async setsTheModeOfAFolderItMadeWhateverTheAccountsMaskLeft(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const handle = new FolderHandleFixture(0o600);

    Assert.isNull(await PrivateFolderTests.create(path.join(folder.path, "data"), handle).closeAsync());

    Assert.areEqual("700,close", handle.steps.join());
  }

  @TestMethod
  public async leavesTheFolderMarkedAndSaysWhyWhenAStepOfTheRepairFails(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const refused = new FolderHandleFixture(0o755, 0o1700);
    const unfinished = new FolderHandleFixture(0o755, 0o700);
    const unsynced = new FolderHandleFixture(0o755);
    unsynced.syncFailure = new Error("EIO: not flushed");
    const undiscarded = new FolderHandleFixture(0o755);
    const lines = [await PrivateFolderTests.create(folder.path, refused).closeAsync()];
    Assert.isTrue(existsSync(path.join(folder.path, "ownership")));
    lines.push(await PrivateFolderTests.create(folder.path, unfinished).closeAsync(), await PrivateFolderTests.create(folder.path, unsynced).closeAsync());
    const discarding = mock.method(OwnershipRecordFile.prototype, "discardAsync", () => Promise.reject(new Error("EBUSY: in use")));
    try {
      lines.push(await PrivateFolderTests.create(folder.path, undiscarded).closeAsync());
    }
    finally {
      discarding.mock.restore();
    }

    Assert.areEqual(["Error: EPERM: 1700", "Error: EPERM: 700", "Error: EIO: not flushed", "Error: EBUSY: in use"].map(t => PrivateFolderTests.line(folder.path, t)).join("\n"), lines.join("\n"));
    Assert.areEqual("755,1700,1700,1700", [refused, unfinished, unsynced, undiscarded].map(t => t.mode.toString(8)).join());
  }

  @TestMethod
  public async leavesTheFolderMarkedWhenOthersKeepAccess(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o700);

    const line = await new PrivateFolder(folder.path, { explainAsync: () => Promise.resolve("0: group:everyone allow list") }, FolderHandleFixture.USER, () => Promise.resolve(handle)).closeAsync();

    Assert.areEqual(PrivateFolderTests.line(folder.path, "0: group:everyone allow list"), line);
    Assert.areEqual(0o1700, handle.mode);
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async saysWhichRightsTheDiskKeptOrThatTheFolderIsAnothers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const others = new FolderHandleFixture(0o700);
    others.user = 0;

    Assert.areEqual(PrivateFolderTests.line(folder.path, "its rights stayed 777"), await PrivateFolderTests.create(folder.path, new FolderHandleFixture(0o777, null, 0o777)).closeAsync());
    Assert.areEqual(PrivateFolderTests.line(folder.path, "it belongs to another user"), await PrivateFolderTests.create(folder.path, others).closeAsync());
  }

  @TestMethod
  @TestData(0o700, true)
  @TestData(0o1700, false)
  @TestData(0o755, false)
  @TestData(0o4700, false)
  public async countsOnlyAFinishedFolderAsPrivate(mode: number, isPrivate: boolean): Promise<void> {
    const handle = new FolderHandleFixture(mode);

    Assert.areEqual(isPrivate, await PrivateFolderTests.create("data", handle).isPrivateAsync());

    Assert.areEqual("close", handle.steps.join());
  }

  @TestMethod
  public async triesWhetherTheDiskKeepsTheMarkAndLeavesNothingBehind(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const ownership = path.join(folder.path, "ownership");
    await mkdir(ownership);

    Assert.areEqual(process.platform !== "win32", await new PrivateFolder(folder.path, PrivateFolderTests.CLOSED).keepsMarkAsync());

    Assert.areEqual(0, (await readdir(ownership)).length);
  }

  private static create(folder: string, handle: FolderHandleFixture): PrivateFolder {
    return new PrivateFolder(folder, PrivateFolderTests.CLOSED, FolderHandleFixture.USER, () => Promise.resolve(handle));
  }

  private static async createWithRecordAsync(): Promise<TemporaryFolderFixture> {
    const folder = await TemporaryFolderFixture.createAsync();
    await mkdir(path.join(folder.path, "ownership"));
    await writeFile(path.join(folder.path, "ownership", "holder.json"), "{}");
    return folder;
  }

  private static line(folder: string, reason: string): string {
    return `The data folder ${folder} could not be made private to its user: ${reason}`;
  }
}
