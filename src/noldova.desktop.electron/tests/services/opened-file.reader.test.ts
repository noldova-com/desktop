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
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { type IPosixProcessAddon, NativeAddon } from "@noldova/desktop.runtime";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { OpenedFileReader } from "../../src/services/opened-file.reader.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class OpenedFileReaderTests {
  @TestMethod
  public async readsTheFirstBytesAndWhatTheAddonSaysOfTheSameOpenFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const addon = path.join(folder.path, "fake-addon.cjs");
    const file = path.join(folder.path, "report.pdf");
    await writeFile(addon, "module.exports = { storesNoPermissions: t => require('node:fs').fstatSync(t).size === 8 };");
    await writeFile(file, "%PDF-1.7");

    const start = await new OpenedFileReader(new NativeAddon<IPosixProcessAddon>(addon, ["storesNoPermissions"])).readAsync(file);

    Assert.isTrue(start.storesNoPermissions);
    Assert.areEqual("%PDF", Buffer.from(start.bytes).toString("latin1"));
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
    Assert.areEqual("%P", Buffer.from(start.bytes).toString("latin1"));
    Assert.isTrue(failure.includes("ELOOP"), failure);
  }
}
