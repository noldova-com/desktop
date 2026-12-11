/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { UpdateBackupReuse } from "../../../src/services/database/update-backup-reuse.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class UpdateBackupReuseTests {
  private static readonly WRITTEN: Date = new Date("2026-10-01T08:00:00Z");
  private static readonly COPIED: Date = new Date("2026-10-01T08:09:10Z");
  private static readonly CONTENT: string = "the database's pages";
  private static readonly NAME: string = "notes-before-migration-2-20261002T080910Z.sqlite";

  @TestMethod
  public async linksTheMigrationBackupToTheOwnersNewestUpdateBackupOfAnUnwrittenDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupReuseTests.writeDatabaseAsync(folder.path, UpdateBackupReuseTests.CONTENT);
    await writeFile(`${file}-journal`, String.empty);
    const backups = path.join(folder.path, "backups");
    await UpdateBackupReuseTests.writeCopyAsync(backups, "notes-before-update-20260901T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    await UpdateBackupReuseTests.writeCopyAsync(backups, "tasks-before-update-20261101T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    const newest = await UpdateBackupReuseTests.writeCopyAsync(backups, "notes-before-update-20261001T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    const output = new TextOutputFixture();

    const linked = await (await UpdateBackupReuse.readAsync(file)).linkAsync(backups, "notes", UpdateBackupReuseTests.NAME, output);

    Assert.areEqual(path.join(backups, UpdateBackupReuseTests.NAME), String(linked));
    Assert.areEqual("2,true", [(await stat(newest)).nlink, (await stat(newest)).ino === (await stat(String(linked))).ino].join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async linksNothingWhenTheDatabaseChangedAfterItsUpdateBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupReuseTests.writeDatabaseAsync(folder.path, UpdateBackupReuseTests.CONTENT);
    const backups = path.join(folder.path, "backups");
    await UpdateBackupReuseTests.writeCopyAsync(backups, "notes-before-update-20261001T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    await utimes(file, UpdateBackupReuseTests.COPIED, UpdateBackupReuseTests.COPIED);
    const written = await UpdateBackupReuse.readAsync(file);
    await utimes(file, UpdateBackupReuseTests.WRITTEN, UpdateBackupReuseTests.WRITTEN);
    await writeFile(file, `${UpdateBackupReuseTests.CONTENT}, and more`);
    await utimes(file, UpdateBackupReuseTests.WRITTEN, UpdateBackupReuseTests.WRITTEN);
    const resized = await UpdateBackupReuse.readAsync(file);
    await writeFile(file, UpdateBackupReuseTests.CONTENT);
    await utimes(file, UpdateBackupReuseTests.WRITTEN, UpdateBackupReuseTests.WRITTEN);
    await writeFile(`${file}-wal`, "a committed write");
    const logged = await UpdateBackupReuse.readAsync(file);
    const missing = await UpdateBackupReuse.readAsync(path.join(folder.path, "missing.sqlite"));
    const output = new TextOutputFixture();

    for (const reuse of [written, resized, logged, missing])
      Assert.isNull(await reuse.linkAsync(backups, "notes", UpdateBackupReuseTests.NAME, output));

    Assert.isFalse(existsSync(path.join(backups, UpdateBackupReuseTests.NAME)));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async linksNothingWithoutAnUpdateBackupOfTheOwner(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupReuseTests.writeDatabaseAsync(folder.path, UpdateBackupReuseTests.CONTENT);
    const reuse = await UpdateBackupReuse.readAsync(file);
    const backups = path.join(folder.path, "backups");
    const output = new TextOutputFixture();

    const withoutFolder = await reuse.linkAsync(backups, "notes", UpdateBackupReuseTests.NAME, output);
    await UpdateBackupReuseTests.writeCopyAsync(backups, "tasks-before-update-20261001T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    await UpdateBackupReuseTests.writeCopyAsync(backups, "notes-before-migration-1-20261001T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    const withoutCopy = await reuse.linkAsync(backups, "notes", UpdateBackupReuseTests.NAME, output);

    Assert.isNull(withoutFolder);
    Assert.isNull(withoutCopy);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async saysSoAndLinksNothingWhenTheLinkFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await UpdateBackupReuseTests.writeDatabaseAsync(folder.path, UpdateBackupReuseTests.CONTENT);
    const backups = path.join(folder.path, "backups");
    await UpdateBackupReuseTests.writeCopyAsync(backups, "notes-before-update-20261001T080910Z.sqlite", UpdateBackupReuseTests.CONTENT);
    const taken = path.join(backups, UpdateBackupReuseTests.NAME);
    await writeFile(taken, "already here");
    const output = new TextOutputFixture();

    const linked = await (await UpdateBackupReuse.readAsync(file)).linkAsync(backups, "notes", UpdateBackupReuseTests.NAME, output);

    Assert.isNull(linked);
    const said = `The runtime could not link the migration backup ${taken} to the update backup, so it copies the database: `;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  private static async writeDatabaseAsync(folder: string, content: string): Promise<string> {
    const file = path.join(folder, "notes.sqlite");
    await writeFile(file, content);
    await utimes(file, UpdateBackupReuseTests.WRITTEN, UpdateBackupReuseTests.WRITTEN);
    return file;
  }

  private static async writeCopyAsync(folder: string, name: string, content: string): Promise<string> {
    await mkdir(folder, { recursive: true });
    const copy = path.join(folder, name);
    await writeFile(copy, content);
    await utimes(copy, UpdateBackupReuseTests.COPIED, UpdateBackupReuseTests.COPIED);
    return copy;
  }
}
