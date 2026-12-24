/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { RuntimeException } from "@noldova/desktop.runtime";

import { Resources } from "../../../src/resources.js";
import { DatabaseComparison } from "../../../src/services/database/database-comparison.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class DatabaseComparisonTests {
  private static readonly OLDER_VERSION: number = 3_046_001;
  private static readonly VERSION_OFFSET: number = 96;
  private static readonly LARGE: number = 9_000_000;

  @TestMethod
  public namesEachHeaderByteThatACopyMayDifferIn(): void {
    Assert.areEqual("18,19,24,25,26,27,40,41,42,43,92,93,94,95,96,97,98,99", Resources.copiedHeaderBytes.join());
  }

  @TestMethod
  @TestData("rows", "INSERT INTO notes SELECT value, hex(randomblob(600)) FROM generated")
  @TestData("deletions", "INSERT INTO notes SELECT value, hex(randomblob(600)) FROM generated; DELETE FROM notes WHERE id % 3 = 0")
  @TestData("a changed table", "ALTER TABLE notes ADD COLUMN extra TEXT; INSERT INTO notes VALUES (1, 'a', 'b'); ALTER TABLE notes DROP COLUMN text")
  @TestData("a vacuum", "INSERT INTO notes SELECT value, hex(randomblob(600)) FROM generated; DELETE FROM notes WHERE id > 50; VACUUM")
  public async findsACopyTheSameWhichSqliteChangedInTheNamedBytesOnly(_change: string, statements: string): Promise<void> {
    for (const vacuum of [0, 2])
      for (const isOlder of [false, true]) {
        await using folder = await TemporaryFolderFixture.createAsync();
        const file = path.join(folder.path, "notes.sqlite");
        const copy = path.join(folder.path, "copy.sqlite");
        write(file, vacuum, statements);
        if (isOlder)
          await writeAsOlderAsync(file, DatabaseComparisonTests.VERSION_OFFSET, DatabaseComparisonTests.OLDER_VERSION);
        const source = new DatabaseSync(file, { readOnly: true });
        try {
          await backup(source, copy);
        }
        finally {
          source.close();
        }

        const [original, copied] = [await readFile(file), await readFile(copy)];
        const others = [...original.keys()].filter(t => original[t] !== copied[t] && !Resources.copiedHeaderBytes.includes(t));
        Assert.areEqual(original.length, copied.length);
        Assert.areEqual(String.empty, others.join());
        Assert.isTrue(await DatabaseComparison.areSameAsync(file, copy, () => {}));
      }
  }

  @TestMethod
  public async findsAnyOtherChangedByte(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "first");
    const content = Buffer.alloc(DatabaseComparisonTests.LARGE, 7);
    await writeFile(file, content);
    const ignored = Resources.copiedHeaderBytes;
    const neighbours = [0, 17, 20, 23, 28, 39, 44, 91, 100, 4_194_304 + 18, content.length - 1];

    const results = await Promise.all([...ignored, ...neighbours].map(async t => {
      const other = path.join(folder.path, `other-${t}`);
      await copyFile(file, other);
      const changed = Buffer.from(content);
      changed[t] = 8;
      await writeFile(other, changed);
      return `${t} ${String(await DatabaseComparison.areSameAsync(file, other, () => {}))}`;
    }));

    Assert.areEqual([...ignored.map(t => `${t} true`), ...neighbours.map(t => `${t} false`)].join(), results.join());
  }

  @TestMethod
  public async findsAFileOfAnotherSizeDifferentAndReportsWhileItReads(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "first");
    const longer = path.join(folder.path, "longer");
    await writeFile(file, Buffer.alloc(DatabaseComparisonTests.LARGE));
    await writeFile(longer, Buffer.alloc(DatabaseComparisonTests.LARGE + 1));
    let reports = 0;

    Assert.isFalse(await DatabaseComparison.areSameAsync(file, longer, () => {}));
    Assert.isTrue(await DatabaseComparison.areSameAsync(file, file, () => reports++));
    Assert.isTrue(reports > 0);
  }

  @TestMethod
  public async failsWithTheReasonWhenAFileCannotBeRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "missing");

    const failure = await Assert.throwsAsync(() => DatabaseComparison.areSameAsync(missing, missing, () => {}), RuntimeException);

    Assert.isTrue(failure.message.startsWith("The comparison of a database with its copy ended without a result: "), failure.message);
    Assert.isTrue(failure.message.includes("ENOENT"), failure.message);
  }

  @TestMethod
  public async endsWithTheErrorOfItsReport(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "first");
    await writeFile(file, Buffer.alloc(DatabaseComparisonTests.LARGE));
    const quit = new RangeError("The app quit.");

    const failure = await Assert.throwsAsync(() => DatabaseComparison.areSameAsync(file, file, () => {
      throw quit;
    }), RangeError);

    Assert.areEqual(quit, failure);
  }
}

function write(file: string, vacuum: number, statements: string): void {
  const database = new DatabaseSync(file);
  try {
    database.exec(`PRAGMA auto_vacuum = ${vacuum}; PRAGMA journal_mode = WAL; CREATE TABLE notes (id INTEGER, text TEXT); CREATE TEMP TABLE generated (value INTEGER);
      INSERT INTO generated WITH RECURSIVE counted (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM counted WHERE n < 500) SELECT n FROM counted`);
    database.exec(statements);
  }
  finally {
    database.close();
  }
}

async function writeAsOlderAsync(file: string, offset: number, version: number): Promise<void> {
  const content = await readFile(file);
  content.writeUInt32BE(version, offset);
  await writeFile(file, content);
}
