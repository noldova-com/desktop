/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, rename, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { UpdateBackupSource } from "../../../src/services/database/update-backup-source.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class UpdateBackupSourceTests {
  private static readonly WRITTEN: Date = new Date("2026-10-01T08:00:00Z");
  private static readonly CONTENT: string = "the database's pages";
  private static readonly CHANGED: string = "the database's PAGES";
  private static readonly HEADER: string = "SQLite format 3\u0000";
  private static readonly WAIT_LIMIT: number = 5000;

  @TestMethod
  public async findsTheOwnersUpdateBackupWhoseRecordTheDatabaseStillMatches(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    await writeFile(`${file}-journal`, String.empty);
    const source = await UpdateBackupSourceTests.readAsync(file);
    const backups = path.join(folder.path, "backups");
    await UpdateBackupSourceTests.writeCopyAsync(backups, "notes-before-update-20261003T080910Z.sqlite", "1 2 3 4 5");
    await UpdateBackupSourceTests.writeCopyAsync(backups, "notes-before-update-20261004T080910Z.sqlite", null);
    await UpdateBackupSourceTests.writeCopyAsync(backups, "tasks-before-update-20261001T080910Z.sqlite", source.text);
    await UpdateBackupSourceTests.writeCopyAsync(backups, "notes-before-migration-1-20261001T080910Z.sqlite", source.text);
    const copy = await UpdateBackupSourceTests.writeCopyAsync(backups, "notes-before-update-20261002T080910Z.sqlite", source.text);
    const output = new TextOutputFixture();

    const found = await source.findCopyAsync(backups, "notes", output);

    Assert.areEqual(copy, String(found));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async findsNothingWhenTheMatchingRecordsCopyIsGone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    const source = await UpdateBackupSourceTests.readAsync(file);
    const backups = path.join(folder.path, "backups");
    const copy = await UpdateBackupSourceTests.writeCopyAsync(backups, "notes-before-update-20261002T080910Z.sqlite", source.text);
    await rename(copy, path.join(folder.path, "moved.sqlite"));
    const output = new TextOutputFixture();

    const found = await source.findCopyAsync(backups, "notes", output);

    Assert.isNull(found);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async findsNothingAndSaysSoWhenItCannotCheckTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    const source = await UpdateBackupSourceTests.readAsync(file);
    const backups = path.join(folder.path, "backups");
    await writeFile(backups, "a file where the folder should be");
    const output = new TextOutputFixture();

    const found = await source.findCopyAsync(backups, "notes", output);

    Assert.isNull(found);
    const said = `The runtime could not check ${backups} for an update backup of the database as it is, so it copies the database: `;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  @TestMethod
  public async changesWhenTheDatabaseIsWrittenAtTheSameSizeAndTimeOrMovedBack(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    const original = await UpdateBackupSourceTests.readAsync(file);
    const changed = (await stat(file, { bigint: true })).ctimeNs;
    Assert.isTrue(await WaitFixture.untilAsync(async () => {
      await writeFile(file, UpdateBackupSourceTests.CHANGED);
      await utimes(file, UpdateBackupSourceTests.WRITTEN, UpdateBackupSourceTests.WRITTEN);
      return (await stat(file, { bigint: true })).ctimeNs !== changed;
    }, UpdateBackupSourceTests.WAIT_LIMIT));
    const written = await UpdateBackupSourceTests.readAsync(file);
    const restored = path.join(folder.path, "restored.sqlite");
    await writeFile(restored, UpdateBackupSourceTests.CONTENT);
    await utimes(restored, UpdateBackupSourceTests.WRITTEN, UpdateBackupSourceTests.WRITTEN);
    await rename(restored, file);
    const moved = await UpdateBackupSourceTests.readAsync(file);

    Assert.areEqual(3, new Set([original.text, written.text, moved.text]).size);
  }

  @TestMethod
  public async readsNoSourceForADatabaseWithALogThatHoldsAnythingOrNoFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    const output = new TextOutputFixture();
    await writeFile(`${file}-wal`, "a frame");
    const logged = await UpdateBackupSource.readAsync(file, output);
    await writeFile(`${file}-wal`, String.empty);
    await writeFile(`${file}-journal`, "a page");
    const journaled = await UpdateBackupSource.readAsync(file, output);

    const missing = await UpdateBackupSource.readAsync(path.join(folder.path, "missing.sqlite"), output);

    Assert.isNull(logged);
    Assert.isNull(journaled);
    Assert.isNull(missing);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async readsNoSourceAndSaysSoWhenItCannotReadTheFile(): Promise<void> {
    const output = new TextOutputFixture();
    const file = "notes\u0000.sqlite";

    const source = await UpdateBackupSource.readAsync(file, output);

    Assert.isNull(source);
    const said = `The runtime could not read the state of the database ${file}, so it takes the database for written since its last backup: `;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  @TestMethod
  public async recordsTheSourceNextToTheCopyOnlyWhenTheDatabaseIsStillTheSame(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    const before = await UpdateBackupSourceTests.readAsync(file);
    const output = new TextOutputFixture();

    await before.recordAsync(file, path.join(folder.path, "same.sqlite"), output);
    await writeFile(`${file}-wal`, "a frame");
    await before.recordAsync(file, path.join(folder.path, "logged.sqlite"), output);
    await writeFile(`${file}-wal`, String.empty);
    await writeFile(file, `${UpdateBackupSourceTests.CONTENT}, and more`);
    await before.recordAsync(file, path.join(folder.path, "written.sqlite"), output);

    Assert.areEqual(before.text, await readFile(path.join(folder.path, "same.sqlite-source"), "utf8"));
    Assert.isFalse(existsSync(path.join(folder.path, "logged.sqlite-source")));
    Assert.isFalse(existsSync(path.join(folder.path, "written.sqlite-source")));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async saysSoWhenItCannotWriteTheRecord(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupSourceTests.writeDatabaseAsync(folder.path);
    const before = await UpdateBackupSourceTests.readAsync(file);
    const copy = path.join(folder.path, "copy.sqlite");
    await writeFile(`${copy}-source`, "taken");
    const output = new TextOutputFixture();

    await before.recordAsync(file, copy, output);

    Assert.areEqual("taken", await readFile(`${copy}-source`, "utf8"));
    const said = `The update could not record which database ${copy} copies, so a migration after it copies the database again: `;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  private static async readAsync(file: string): Promise<UpdateBackupSource> {
    const source = await UpdateBackupSource.readAsync(file, new TextOutputFixture());
    if (Object.isNull(source))
      throw new Error(file);
    return source;
  }

  private static async writeDatabaseAsync(folder: string): Promise<string> {
    const file = path.join(folder, "notes.sqlite");
    await writeFile(file, UpdateBackupSourceTests.CONTENT);
    await utimes(file, UpdateBackupSourceTests.WRITTEN, UpdateBackupSourceTests.WRITTEN);
    return file;
  }

  private static async writeCopyAsync(folder: string, name: string, record: string | null): Promise<string> {
    await mkdir(folder, { recursive: true });
    const copy = path.join(folder, name);
    await writeFile(copy, `${UpdateBackupSourceTests.HEADER}${UpdateBackupSourceTests.CONTENT}`);
    if (!Object.isNull(record))
      await writeFile(`${copy}-source`, record);
    return copy;
  }
}
