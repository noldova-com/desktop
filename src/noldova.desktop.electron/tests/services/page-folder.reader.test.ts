/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { PageFolderReader } from "../../src/services/page-folder.reader.js";

@TestClass
export class PageFolderReaderTests {
  private readonly logs: string[] = [];

  @TestMethod
  public async countsTheFilesInAFolderAndTheFoldersInside(): Promise<void> {
    await this.useFolderAsync(async folder => {
      await mkdir(join(folder, "inner", "..deep"), { recursive: true });
      await writeFile(join(folder, "one.txt"), "one");
      await writeFile(join(folder, "inner", "..deep", "two.txt"), "two");
      await symlink(join(folder, "inner"), join(folder, "link"), "junction");

      Assert.areEqual("3 true null", await this.describeAsync(folder));
    });
  }

  @TestMethod
  public async refusesAFolderWithALinkOutOfItWithNoFilesOrThatIsGone(): Promise<void> {
    await this.useFolderAsync(async folder => {
      await mkdir(join(folder, "empty"));
      await mkdir(join(folder, "linked"));
      await symlink(join(folder, "empty"), join(folder, "linked", "out"), "junction");

      Assert.areEqual("0 false It has no files.", await this.describeAsync(join(folder, "empty")));
      Assert.areEqual("0 false It has a link to a place outside the folder, so the page would get files you didn’t choose.", await this.describeAsync(join(folder, "linked")));
      Assert.areEqual(0, this.logs.length);
      Assert.areEqual("0 false It couldn’t be read.", await this.describeAsync(join(folder, "gone")));
      Assert.isTrue(this.logs.join("|").startsWith("A folder chosen for a page could not be read, so the page did not get it: Error: ENOENT"), this.logs.join("|"));
    });
  }

  @TestMethod
  public async refusesAFolderWithMoreThan10000Entries(): Promise<void> {
    await this.useFolderAsync(async folder => {
      for (let start = 0; start < 10_001; start += 500)
        await Promise.all(Array.from({ length: Math.min(500, 10_001 - start) }, (_, index) => writeFile(join(folder, String(start + index)), String.empty)));

      Assert.areEqual("0 false It has more than 10,000 files and folders.", await this.describeAsync(folder));
    });
  }

  private async describeAsync(folder: string): Promise<string> {
    const { fileCount, hasFolders, problem } = await new PageFolderReader(t => this.logs.push(t)).readAsync(folder);
    return `${fileCount} ${hasFolders} ${String(problem)}`;
  }

  private async useFolderAsync(use: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("page-folder-");
    try {
      await use(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
