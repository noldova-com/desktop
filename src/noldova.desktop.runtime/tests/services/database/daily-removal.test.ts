/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { appendFile, lstat, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { DailyRemoval } from "../../../src/services/database/daily-removal.js";
import { KnownFile } from "../../../src/services/database/known-file.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class DailyRemovalTests {
  private static readonly NAMES: readonly string[] = [1, 2, 3].map(t => `notes-daily-${t}-2026100${t}T080000Z.sqlite`);

  @TestMethod
  @TestData("nothing", "2,3")
  @TestData("the one to delete is written to", "1,2,3")
  @TestData("the one that covers it is written to", "1,2,3")
  @TestData("the newest is written to", "1,2,3")
  @TestData("the one that covers it goes", "1,3")
  @TestData("another file has the name of the newest", "1,2,3")
  @TestData("a flush fails", "1,2,3")
  public async deletesOnlyWhileEveryFileIsTheOneThatWasJudged(what: string, left: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const files = DailyRemovalTests.NAMES.map(t => path.join(folder.path, t));
    const known: KnownFile[] = [];
    for (const file of files) {
      await writeFile(file, "backup");
      known.push(new KnownFile(file, await lstat(file, { bigint: true })));
    }
    const [older, covering, newest] = known;
    if (Object.isUndefined(older) || Object.isUndefined(covering) || Object.isUndefined(newest))
      throw new Error("Fixture has too few files.");
    const output = new TextOutputFixture();
    const flushed: string[] = [];
    const flushing = mock.method(FileFlush, "flushAsync", async (file: string): Promise<void> => {
      flushed.push(path.basename(file));
      if (flushed.length === 2)
        await DailyRemovalTests.disturbAsync(what, older, covering, newest);
    });
    try {
      await DailyRemoval.runAsync(folder.path, "notes-daily-", [new DailyRemoval(older, [covering])], newest, output);
    }
    finally {
      flushing.mock.restore();
    }

    const there: string[] = [];
    for (const [index, file] of files.entries())
      if (!Object.isNull(await KnownFile.readAsync(file)))
        there.push(String(index + 1));
    Assert.areEqual(left, there.join(), what);
    Assert.areEqual([DailyRemovalTests.NAMES[2], DailyRemovalTests.NAMES[1]].join(), flushed.join());
    Assert.areEqual(what === "a flush fails", output.text.includes("Fixture could not flush"), output.text);
  }

  @TestMethod
  @TestData(1, 0)
  @TestData(0, 1)
  public async deletesNoFileThatIsAlsoOneThatStays(newest: number, covering: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const known: KnownFile[] = [];
    for (const file of DailyRemovalTests.NAMES.map(t => path.join(folder.path, t))) {
      await writeFile(file, "backup");
      known.push(new KnownFile(file, await lstat(file, { bigint: true })));
    }
    const [backup] = known;
    const [baseline, survivor] = [known[newest], known[covering]];
    if (Object.isUndefined(backup) || Object.isUndefined(baseline) || Object.isUndefined(survivor))
      throw new Error("Fixture has too few files.");

    await DailyRemoval.runAsync(folder.path, "notes-daily-", [new DailyRemoval(backup, [survivor])], baseline, new TextOutputFixture());

    Assert.isFalse(Object.isNull(await KnownFile.readAsync(backup.file)));
  }

  private static async disturbAsync(what: string, older: KnownFile, covering: KnownFile, newest: KnownFile): Promise<void> {
    if (what === "the one to delete is written to")
      await appendFile(older.file, "more");
    if (what === "the one that covers it is written to")
      await appendFile(covering.file, "more");
    if (what === "the newest is written to")
      await appendFile(newest.file, "more");
    if (what === "the one that covers it goes")
      await rm(covering.file);
    if (what === "another file has the name of the newest") {
      await writeFile(`${newest.file}.other`, "backup");
      await rename(`${newest.file}.other`, newest.file);
    }
    if (what === "a flush fails")
      throw new TypeError("Fixture could not flush");
  }
}
