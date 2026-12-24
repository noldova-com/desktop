/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { lstat, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class BackupRecordTests {
  @TestMethod
  public async putsItsRecordInPlaceOnlyOnceItIsWholeAndOnTheDrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await BackupRecordTests.writeBackupAsync(folder.path);
    const output = new TextOutputFixture();
    const seen: string[] = [];
    const flushAsync = FileFlush.flushAsync.bind(FileFlush);
    const flushing = mock.method(FileFlush, "flushAsync", async (temporary: string) => {
      seen.push(`${String(existsSync(`${file}-record`))} ${await readFile(temporary, "utf8")}`);
      await flushAsync(temporary);
    });

    try {
      await BackupRecord.writeAsync(file, output);
    }
    finally {
      flushing.mock.restore();
    }

    Assert.areEqual(`false ${await readFile(`${file}-record`, "utf8")}`, seen.join("|"));
    Assert.isTrue(await BackupRecord.matchesAsync(file, await lstat(file, { bigint: true })));
    Assert.areEqual("copy.sqlite,copy.sqlite-record", (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async leavesNoRecordWhenItCannotReachTheDrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await BackupRecordTests.writeBackupAsync(folder.path);
    const output = new TextOutputFixture();
    const flushing = mock.method(FileFlush, "flushAsync", () => Promise.reject(new TypeError("Fixture could not flush")));

    try {
      await BackupRecord.writeAsync(file, output);
    }
    finally {
      flushing.mock.restore();
    }

    Assert.areEqual("copy.sqlite", (await readdir(folder.path)).join(","));
    Assert.isTrue(output.text.includes("Fixture could not flush"), output.text);
  }

  @TestMethod
  public async neverReplacesARecordThatIsThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await BackupRecordTests.writeBackupAsync(folder.path);
    await writeFile(`${file}-record`, "of another file");
    const output = new TextOutputFixture();

    await BackupRecord.writeAsync(file, output);

    Assert.areEqual("of another file", await readFile(`${file}-record`, "utf8"));
    Assert.areEqual("copy.sqlite,copy.sqlite-record", (await readdir(folder.path)).sort().join(","));
    Assert.isTrue(output.text.includes("EEXIST"), output.text);
  }

  private static async writeBackupAsync(folder: string): Promise<string> {
    const file = path.join(folder, "copy.sqlite");
    await writeFile(file, "backup");
    return file;
  }
}
