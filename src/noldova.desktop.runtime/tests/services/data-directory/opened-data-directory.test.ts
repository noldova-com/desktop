/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory } from "@noldova/desktop.runtime";

import { DataDirectoryReplacedException } from "../../../src/exceptions/data-directory-replaced.exception.js";
import { OpenedDataDirectory } from "../../../src/services/data-directory/opened-data-directory.js";
import { PrivateFolder } from "../../../src/services/data-directory/private-folder.js";
import { FilePlace } from "../../../src/services/files/file-place.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class OpenedDataDirectoryTests {
  @TestMethod
  public async refusesAnotherFolderThanTheOneWhoseRightsWereChecked(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const closing = mock.method(PrivateFolder.prototype, "closeAsync", () => Promise.resolve("the folder stays open"));
    const placing = mock.getter(PrivateFolder.prototype, "place", () => "0:0");
    try {
      await Assert.throwsAsync(() => OpenedDataDirectory.openAsync(new DataDirectory(path.join(folder.path, "data")), "linux"), DataDirectoryReplacedException);
    }
    finally {
      placing.mock.restore();
      closing.mock.restore();
    }
  }

  @TestMethod
  @TestData("linux", "the folder stays open")
  @TestData("win32", null)
  public async goesOnWithAFolderThatStaysOpenAndSaysWhy(platform: string, unclosed: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    const closing = mock.method(PrivateFolder.prototype, "closeAsync", () => Promise.resolve("the folder stays open"));
    try {
      const opened = await OpenedDataDirectory.openAsync(directory, platform);

      Assert.areEqual(unclosed, opened.unclosed);
      Assert.areEqual(await FilePlace.readAsync(directory.root), opened.place.folder);
      Assert.areEqual(await FilePlace.readAsync(directory.ownershipDatabase), opened.place.file);
      Assert.isTrue(await opened.place.isCurrentAsync());
    }
    finally {
      closing.mock.restore();
    }
  }
}
