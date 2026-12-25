/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { type IPosixProcessAddon, NativeAddon } from "@noldova/desktop.runtime";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { OpenedFileReader } from "../../src/services/opened-file.reader.js";
import { FileNumbersFixture } from "../fixtures/file-numbers.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class OpenedFileReaderTests {
  @TestMethod
  public async readsTheFirstBytesAndWhatTheAddonSaysOfTheSameOpenFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "report.pdf");
    await writeFile(file, "%PDF-1.7");

    const start = await (await OpenedFileReaderTests.createAsync(folder.path, "t => require('node:fs').fstatSync(t).size === 8")).readAsync(file);

    Assert.areEqual("true %PDF true", [start.storesNoPermissions, Buffer.from(start.bytes).toString("latin1"), start.isUnchanged].join(" "));
  }

  @TestMethod
  public async readsAShortFileThatStaysTheSameInFull(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "note.txt");
    await writeFile(file, "%P");

    const start = await (await OpenedFileReaderTests.createAsync(folder.path, "() => true")).readAsync(file);

    Assert.areEqual("%P true", [Buffer.from(start.bytes).toString("latin1"), start.isUnchanged].join(" "));
  }

  @TestMethod
  public async readsNothingOfAFileWhoseDriveStoresPermissions(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "report.pdf");
    await writeFile(file, "%PDF-1.7");

    const start = await (await OpenedFileReaderTests.createAsync(folder.path, "() => false")).readAsync(file);

    Assert.areEqual("false 0", [start.storesNoPermissions, start.bytes.length].join(" "));
  }

  @TestMethod
  public async findsAFileRewrittenWhileItIsRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "report.pdf");
    await writeFile(file, "%PDF-1.7");

    const start = await (await OpenedFileReaderTests.createAsync(folder.path, `() => (require('node:fs').appendFileSync(${JSON.stringify(file)}, '#!'), true)`)).readAsync(file);

    Assert.isFalse(start.isUnchanged);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async findsAFileReplacedWhileItIsRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "report.pdf");
    const other = path.join(folder.path, "other.pdf");
    await writeFile(file, "%PDF-1.7");
    await writeFile(other, "%PDF-1.7");

    const start = await (await OpenedFileReaderTests.createAsync(folder.path, `() => (require('node:fs').renameSync(${JSON.stringify(other)}, ${JSON.stringify(file)}), true)`)).readAsync(file);

    Assert.areEqual("%PDF false", [Buffer.from(start.bytes).toString("latin1"), start.isUnchanged].join(" "));
  }

  @TestMethod
  @TestData(FileNumbersFixture.FIRST, true)
  @TestData(FileNumbersFixture.NEIGHBOR, false)
  public async tellsAFileFromOneWhoseNumberDiffersOnlyInItsLowestBits(named: bigint, isUnchanged: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "report.pdf");
    await writeFile(file, "%PDF-1.7");
    const reader = await OpenedFileReaderTests.createAsync(folder.path, "() => true");
    using numbers = new FileNumbersFixture(file);
    numbers.named = named;

    const start = await reader.readAsync(file);

    Assert.areEqual(isUnchanged, start.isUnchanged);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async findsThatTheSystemsDriveStoresPermissionsAndFollowsNoLink(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "report.pdf");
    const link = path.join(folder.path, "linked.pdf");
    await writeFile(file, "%P");
    await symlink(file, link);
    const reader = OpenedFileReader.create();

    const start = await reader.readAsync(file);
    const failure = await reader.readAsync(link).then(() => "read", (error: unknown) => String(error));

    Assert.isFalse(start.storesNoPermissions);
    Assert.areEqual(0, start.bytes.length);
    Assert.isTrue(failure.includes("ELOOP"), failure);
  }

  private static async createAsync(folder: string, storesNoPermissions: string): Promise<OpenedFileReader> {
    const addon = path.join(folder, "fake-addon.cjs");
    await writeFile(addon, `module.exports = { storesNoPermissions: ${storesNoPermissions} };`);
    return new OpenedFileReader(new NativeAddon<IPosixProcessAddon>(addon, ["storesNoPermissions"]));
  }
}
