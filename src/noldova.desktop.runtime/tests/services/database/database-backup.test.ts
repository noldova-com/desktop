/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync } from "node:fs";
import { chmod, mkdir, readdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { BackupGuard, BackupSpaceException, BackupVerificationException, DatabaseBackup, DatabaseBusyException, DatabaseIoException, StartProgress } from "@noldova/desktop.runtime";

import { BackupHolderFixture } from "../../fixtures/backup-holder.fixture.js";
import { BackupVerification } from "../../../src/services/database/backup-verification.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { BusyRemovalFixture } from "../../fixtures/busy-removal.fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { DiskPlaceFixture } from "../../fixtures/disk-place.fixture.js";
import { DriveSpaceFixture } from "../../fixtures/drive-space.fixture.js";
import { FileCloneFixture } from "../../fixtures/file-clone.fixture.js";
import { FileSystemPatchFixture } from "../../fixtures/file-system-patch.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class DatabaseBackupTests {
  private static readonly NO_PAUSE: number = 0;
  private static readonly REFUSAL_WAIT: number = 5;
  private static readonly RELEASE_WAIT: number = 10_000;
  private static readonly SAVES: number = 100;
  private static readonly UPDATE: string = "notes-before-update-20261002T080910Z.sqlite";

  @TestMethod
  public async copiesCommittedWriteAheadLogDataIntoAVerifiedOwnerOnlyBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    let file: string;
    try {
      source.exec("PRAGMA journal_mode = WAL; CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('only in the log');");

      file = await DatabaseBackup.createAsync(source, backups, "copy.sqlite");
    }
    finally {
      source.close();
    }

    Assert.areEqual(path.join(backups, "copy.sqlite"), file);
    Assert.areEqual(".backup-guard,copy.sqlite,copy.sqlite-record", (await readdir(backups)).sort().join(","));
    DatabaseBackup.verify(file);
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      Assert.areEqual("only in the log", copy.prepare("SELECT text FROM notes").get()?.["text"]);
    }
    finally {
      copy.close();
    }
    if (process.platform !== "win32")
      Assert.areEqual("600,600", [(await stat(file)).mode & 0o777, (await stat(`${file}-record`)).mode & 0o777].map(t => t.toString(8)).join(","));
  }

  @TestMethod
  public async linksABackupOnlyOnExplicitRequestAndRecordsBothNames(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const file = await DatabaseBackupTests.backUpAsync(folder.path, "copy.sqlite", "notes-before-update-", output);
    const target = path.join(folder.path, "second.sqlite");
    await writeFile(`${target}-wal`, "leftover");

    const linked = await DatabaseBackup.linkAsync(file, "second.sqlite", 1000, output);

    Assert.areEqual(target, String(linked));
    Assert.areEqual((await stat(file, { bigint: true })).ino, (await stat(target, { bigint: true })).ino);
    Assert.isFalse(existsSync(`${target}-wal`));
    Assert.areEqual(await readFile(`${file}-record`, "utf8"), await readFile(`${target}-record`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async reportsAnOccupiedSecondNameAndPreservesBothFiles(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const file = await DatabaseBackupTests.backUpAsync(folder.path, "copy.sqlite", "notes-before-update-", output);
    const target = path.join(folder.path, "second.sqlite");
    await writeFile(target, "occupied");

    const linked = await DatabaseBackup.linkAsync(file, "second.sqlite", 1000, output);

    Assert.isTrue(Object.isNull(linked));
    Assert.areEqual("occupied", await readFile(target, "utf8"));
    DatabaseBackup.verify(file);
    Assert.isTrue(output.text.startsWith(`The runtime could not give the backup ${file} a second name ${target}: `), output.text);
  }

  @TestMethod
  public async removesTheFilesAnEarlierBackupOfTheSameNameLeftWhenItPublishes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const target = path.join(folder.path, "copy.sqlite");
    for (const suffix of ["-wal", "-shm", "-journal", "-record"])
      await writeFile(`${target}${suffix}`, "left by an earlier backup of this name");
    const output = new TextOutputFixture();

    const file = await DatabaseBackupTests.backUpAsync(folder.path, "copy.sqlite", "notes-before-update-", output);

    Assert.areEqual(".backup-guard,copy.sqlite,copy.sqlite-record", (await readdir(folder.path)).sort().join(","));
    Assert.areNotEqual("left by an earlier backup of this name", await readFile(`${file}-record`, "utf8"));
    DatabaseBackup.verify(file);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async publishesTheBackupAndSaysSoWhenItCannotRecordIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const record = path.join(folder.path, "copy.sqlite-record");
    const output = new TextOutputFixture();
    const write = fs.promises.writeFile;
    const writing = mock.method(fs.promises, "writeFile", (...values: Parameters<typeof fs.promises.writeFile>): Promise<void> =>
      String(values[0]).startsWith(`${record}.`)
        ? Promise.reject(Object.assign(new Error(`ENOSPC: no space left on device, open '${record}'`), { code: "ENOSPC" }))
        : write(...values));
    syncBuiltinESMExports();
    let file: string;
    try {
      file = await DatabaseBackupTests.backUpAsync(folder.path, "copy.sqlite", "notes-before-update-", output);
    }
    finally {
      writing.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areEqual(".backup-guard,copy.sqlite", (await readdir(folder.path)).sort().join(","));
    DatabaseBackup.verify(file);
    const said = `The runtime could not record the verified backup ${file}, so it never keeps that backup in place of an older one: Error: ENOSPC`;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  @TestMethod
  public async namesItsTemporaryCopyWhenSqliteFailsToReadOrWriteIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    try {
      using _failure = new SqliteIoFailureFixture("copy.sqlite.tmp");

      const exception = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, folder.path, "copy.sqlite"), DatabaseIoException);

      Assert.areEqual(path.join(folder.path, "copy.sqlite.tmp"), exception.file);
    }
    finally {
      source.close();
    }
    Assert.areEqual(".backup-guard,source.sqlite", (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async leavesTheCheckOfAClonedMigrationBackupToTheRuntimeAndAnExistingOneAsItIs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const made = "notes-before-migration-2-20261001T080910Z.sqlite";
    const damaged = "notes-before-migration-2-20261002T080910Z.sqlite";
    const backups = path.join(folder.path, "backups");
    await mkdir(backups);
    await writeFile(path.join(backups, damaged), "damaged");
    await writeFile(path.join(backups, `${damaged}-damaged`), String.empty);
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    try {
      source.exec("CREATE TABLE notes (text TEXT) STRICT");
      using clone = new FileCloneFixture();

      await DatabaseBackup.createAsync(source, backups, made, 1000, "notes-before-migration-2-", process.stderr, StartProgress.none, true);
      await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, damaged, 1000, "notes-before-migration-2-", process.stderr, StartProgress.none, true), Error);

      Assert.areEqual(2, clone.clones.length);
    }
    finally {
      source.close();
    }
    Assert.areEqual([".backup-guard", made, `${made}-unchecked`, damaged, `${damaged}-damaged`].join(), (await readdir(backups)).sort().join());
    Assert.areEqual("damaged", await readFile(path.join(backups, damaged), "utf8"));
  }

  @TestMethod
  public async refusesADamagedCloneThatNoLaterCheckWouldRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const backups = path.join(folder.path, "backups");
    await CorruptDatabaseFixture.writeAsync(file);
    const source = new DatabaseSync(file);
    try {
      using _clone = new FileCloneFixture();

      await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, "copy.sqlite", 1000, null, process.stderr, StartProgress.none, true), BackupVerificationException);
    }
    finally {
      source.close();
    }
    Assert.areEqual(".backup-guard", (await readdir(backups)).sort().join());
  }

  @TestMethod
  public async neverOverwritesAnExistingBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    try {
      await DatabaseBackup.createAsync(source, folder.path, "copy.sqlite");

      await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, folder.path, "copy.sqlite"), Error);
    }
    finally {
      source.close();
    }
    Assert.areEqual(".backup-guard,copy.sqlite,copy.sqlite-record,source.sqlite", (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async refusesToPublishACopyThatFailsItsIntegrityCheck(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const corrupt = path.join(folder.path, "corrupt.sqlite");
    await CorruptDatabaseFixture.writeAsync(corrupt);
    const source = new DatabaseSync(corrupt);
    try {
      await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, path.join(folder.path, "backups"), "copy.sqlite"), BackupVerificationException);
    }
    finally {
      source.close();
    }

    Assert.areEqual(".backup-guard", (await readdir(path.join(folder.path, "backups"))).join(","));
  }

  @TestMethod
  public async keepsOnlyTheNewBackupOfItsSeriesOnceItIsPublished(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const removed = ["notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite-journal",
      "notes-before-update-20261002T080910Z.sqlite", "notes-before-update-20261004T080910Z.sqlite"];
    const kept = ["notes-before-migration-2-20261001T080910Z.sqlite",
      "tasks-before-update-20261001T080910Z.sqlite", "notes-before-update-before-update-20261001T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite.tmp",
      "notes-before-update-latest.sqlite"];
    await DatabaseBackupTests.writeAllAsync(folder.path, [...removed, ...kept]);
    const output = new TextOutputFixture();

    const backup = await DatabaseBackupTests.backUpAsync(folder.path, "notes-before-update-20261019T120000Z.sqlite", "notes-before-update-", output);

    const published = [path.basename(backup), `${path.basename(backup)}-record`];
    Assert.areEqual([".backup-guard", ...published, ...kept].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsBackupsDatedAfterTheNewOneAndRemovesThoseBeforeIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["notes-before-migration-9-20261009T080910Z.sqlite", "notes-before-migration-10-20261010T080910Z.sqlite", "notes-before-migration-11-20261011T080910Z.sqlite"];
    const ahead = ["notes-before-migration-2-20271101T080910Z.sqlite", "notes-before-migration-3-20271102T080910Z.sqlite"];
    await DatabaseBackupTests.writeAllAsync(folder.path, [...older, ...ahead]);

    const backup = await DatabaseBackupTests.backUpAsync(folder.path, "notes-before-migration-12-20261012T080910Z.sqlite", "notes-before-migration-", new TextOutputFixture());

    const published = [path.basename(backup), `${path.basename(backup)}-record`];
    Assert.areEqual([".backup-guard", ...published, ...ahead].sort().join(","), (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async removesNothingWhenTheNewNameIsOutsideItsSeries(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite"];
    await DatabaseBackupTests.writeAllAsync(folder.path, older);

    const backup = await DatabaseBackupTests.backUpAsync(folder.path, "notes-copy.sqlite", "notes-before-update-", new TextOutputFixture());

    const published = [path.basename(backup), `${path.basename(backup)}-record`];
    Assert.areEqual([".backup-guard", ...published, ...older].sort().join(","), (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async removesNoOlderBackupWhenTheNewOneIsNotPublished(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite"];
    await DatabaseBackupTests.writeAllAsync(folder.path, older);
    const corrupt = path.join(folder.path, "corrupt.sqlite");
    await CorruptDatabaseFixture.writeAsync(corrupt);
    const source = new DatabaseSync(corrupt);
    try {
      await Assert.throwsAsync(
        () => DatabaseBackup.createAsync(source, folder.path, "notes-before-update-20261019T120000Z.sqlite", 1000, "notes-before-update-", new TextOutputFixture()),
        BackupVerificationException);
    }
    finally {
      source.close();
    }

    Assert.areEqual([".backup-guard", "corrupt.sqlite", ...older].sort().join(","), (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async keepsTheFilesOfAnOlderBackupItCannotRemoveWhollyAndSaysSo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = path.join(folder.path, "notes-before-update-20261001T080910Z.sqlite");
    await mkdir(directory);
    await writeFile(path.join(directory, "inside"), "kept");
    const partial = path.join(folder.path, "notes-before-update-20260930T080910Z.sqlite");
    await mkdir(`${partial}-wal`);
    await writeFile(path.join(`${partial}-wal`, "inside"), "kept");
    const removed = ["notes-before-update-20261002T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite"];
    await DatabaseBackupTests.writeAllAsync(folder.path, [path.basename(partial), `${path.basename(partial)}-journal`, ...removed]);
    const output = new TextOutputFixture();

    const backup = await DatabaseBackupTests.backUpAsync(folder.path, "notes-before-update-20261019T120000Z.sqlite", "notes-before-update-", output);

    const left = [path.basename(directory), `${path.basename(partial)}-wal`, `${path.basename(partial)}-journal`];
    const published = [path.basename(backup), `${path.basename(backup)}-record`];
    Assert.areEqual([".backup-guard", ...published, ...left].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.isTrue(output.text.startsWith(`The runtime could not remove the older backup ${partial}, so what it could not remove stays: `), output.text);
    Assert.areEqual(1, output.text.split("\n").length - 1, output.text);
  }

  @TestMethod
  public async keepsTheOlderBackupsWhenItCannotListThemAndSaysSo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite"];
    await DatabaseBackupTests.writeAllAsync(folder.path, older);
    const output = new TextOutputFixture();

    {
      using _fileSystem = new FileSystemPatchFixture(folder.path);
      await DatabaseBackupTests.backUpAsync(folder.path, "notes-before-update-20261019T120000Z.sqlite", "notes-before-update-", output);
    }

    const backup = "notes-before-update-20261019T120000Z.sqlite";
    Assert.areEqual([".backup-guard", backup, `${backup}-record`, ...older].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(`The runtime could not check ${folder.path} for older backups, so it kept them: Error: EACCES: permission denied, access '${folder.path}'\n`, output.text);
  }

  @TestMethod
  public async removesTheLeftoversOfAnInterruptedBackupAndNothingElse(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const kept = ["notes-before-migration-2-20261002T080910Z.sqlite", "notes.tmp", "notes.sqlite.tmp-old", "recovered.sqlite.tmp",
      "notes-before-migration-3-20261003T080910Z.sqlite.tmp.sqlite.tmp", "my notes-before-update-20261003T080910Z.sqlite.tmp",
      "notes--before-update-20261003T080910Z.sqlite.tmp", "my--notes-before-update-20261003T080910Z.sqlite.tmp", "-notes-before-update-20261003T080910Z.sqlite.tmp",
      "notes-before-migration-003-20261003T080910Z.sqlite.tmp", "notes-before-migration-0-20261003T080910Z.sqlite.tmp", "notes-before-migration-1-20261003T080910Z.sqlite.tmp",
      "notes-before-update-20260230T080910Z.sqlite.tmp", "notes-before-update-20261003T240000Z.sqlite.tmp"];
    const undated = "notes-before-update-20260230T080910Z.sqlite.tmp-clone";
    const padded = "notes-before-migration-003-20261003T080910Z.sqlite.tmp-clone";
    const leftovers = ["notes-before-migration-3-20261003T080910Z.sqlite.tmp", "notes-before-migration-3-20261003T080910Z.sqlite.tmp-journal",
      "notes-before-migration-3-20261003T080910Z.sqlite.tmp-shm", "notes-before-migration-3-20261003T080910Z.sqlite.tmp-wal",
      "notes-before-migration-10-20261003T080910Z.sqlite.tmp", "notes-before-update-20280229T080910Z.sqlite.tmp",
      "notes-before-update-20280229T080910Z.sqlite-record.0f8b2c1e-6a4d-4e2b-9c3f-1a2b3c4d5e6f.tmp"];
    const clone = "notes-before-migration-3-20261003T080910Z.sqlite.tmp-clone";
    const empty = "my-notes-before-update-20261003T080910Z.sqlite.tmp-clone";
    for (const name of [...kept, ...leftovers])
      await writeFile(path.join(folder.path, name), "partial");
    await mkdir(path.join(folder.path, clone));
    await mkdir(path.join(folder.path, empty));
    await mkdir(path.join(folder.path, padded));
    await writeFile(path.join(folder.path, padded, "notes-before-migration-003-20261003T080910Z.sqlite.tmp"), "kept");
    await mkdir(path.join(folder.path, undated));
    await writeFile(path.join(folder.path, undated, "notes-before-update-20260230T080910Z.sqlite.tmp"), "kept");
    await writeFile(path.join(folder.path, clone, "notes-before-migration-3-20261003T080910Z.sqlite.tmp"), "whole", { mode: 0o644 });
    const output = new TextOutputFixture();

    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual([...leftovers, clone, empty].sort().join(","), removed.join(","));
    Assert.areEqual([".backup-guard", padded, undated, ...kept].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual("notes-before-migration-003-20261003T080910Z.sqlite.tmp", (await readdir(path.join(folder.path, padded))).join(","));
    Assert.areEqual("notes-before-update-20260230T080910Z.sqlite.tmp", (await readdir(path.join(folder.path, undated))).join(","));
    Assert.areEqual(0, (await DatabaseBackup.removeLeftoversAsync(path.join(folder.path, "missing"))).length);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async leavesTheLeftoverOfABackupWhoseRecordCannotBeReadAndRemovesTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backup = "notes-before-migration-2-20261002T080910Z.sqlite";
    const other = "notes-before-migration-3-20261003T080910Z.sqlite.tmp";
    for (const name of [backup, `${backup}.tmp`, other])
      await writeFile(path.join(folder.path, name), "kept");
    await mkdir(path.join(folder.path, `${backup}-record`));
    const output = new TextOutputFixture();

    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual(other, removed.join());
    Assert.areEqual([".backup-guard", backup, `${backup}-record`, `${backup}.tmp`].join(), (await readdir(folder.path)).sort().join());
    Assert.isTrue(output.text.includes(`${path.join(folder.path, backup)}.tmp`), output.text);
  }

  @TestMethod
  public async keepsTheLeftoversWhileABackupInThisOrAnotherProcessIsRunning(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const leftover = path.join(folder.path, "notes-before-migration-2-20261002T080910Z.sqlite.tmp");
    await writeFile(leftover, "partial");
    const output = new TextOutputFixture();
    const local = await BackupGuard.holdAsync(folder.path);
    const keptHere = await DatabaseBackup.removeLeftoversAsync(folder.path, output, DatabaseBackupTests.REFUSAL_WAIT);
    local.release();
    await using holder = await BackupHolderFixture.startAsync(folder.path);
    Assert.areEqual(BackupHolderFixture.HELD, holder.outcome);

    const keptThere = await DatabaseBackup.removeLeftoversAsync(folder.path, output, DatabaseBackupTests.REFUSAL_WAIT);
    await holder.killAsync();
    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual(0, keptHere.length);
    Assert.areEqual(0, keptThere.length);
    Assert.areEqual(path.basename(leftover), removed.join(","));
    Assert.isFalse(existsSync(leftover));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async startsNoBackupWhileItsFolderIsBeingSwept(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    const sweeping = await BackupGuard.holdAloneAsync(folder.path);
    try {
      Assert.isTrue(sweeping?.isHeld ?? false);

      await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, folder.path, "copy.sqlite", DatabaseBackupTests.REFUSAL_WAIT), Error);
    }
    finally {
      sweeping?.release();
      source.close();
    }

    Assert.areEqual(".backup-guard,source.sqlite", (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async recordsABackupWhoseTemporaryNameAnotherProgramHoldsAndTheNextStartRemovesThatName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseBackupTests.UPDATE);
    const output = new TextOutputFixture();
    const holders: DatabaseSync[] = [];
    const { link } = fs.promises;
    const linking = mock.method(fs.promises, "link", async (from: fs.PathLike, to: fs.PathLike): Promise<void> => {
      await link(from, to);
      if (to !== file)
        return;
      const holder = new DatabaseSync(String(from), { readOnly: true });
      holder.prepare("SELECT count(*) FROM sqlite_schema").get();
      holders.push(holder);
    });
    syncBuiltinESMExports();
    try {
      await DatabaseBackupTests.backUpAsync(folder.path, DatabaseBackupTests.UPDATE, "notes-before-update-", output);
    }
    finally {
      linking.mock.restore();
      syncBuiltinESMExports();
      for (const holder of holders)
        holder.close();
    }
    const isLeft = existsSync(`${file}.tmp`);
    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual(1, holders.length);
    Assert.areEqual(process.platform === "win32", isLeft);
    Assert.areEqual(isLeft ? `${DatabaseBackupTests.UPDATE}.tmp` : String.empty, removed.join());
    Assert.areEqual(isLeft, output.text.startsWith(`The runtime could not remove the backup's temporary file ${file}.tmp, `), output.text);
    Assert.areEqual(file, await BackupRetention.findNewestAsync(folder.path, "notes"));
  }

  @TestMethod
  @TestData("for a moment", 3, "")
  @TestData("until the next start", 1000, "notes-before-update-20261002T080910Z.sqlite.tmp")
  public async triesABusyTemporaryNameAgainAndLeavesItToTheNextStart(name: string, busy: number, left: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseBackupTests.UPDATE);
    const output = new TextOutputFixture();

    {
      using _removal = new BusyRemovalFixture(`${file}.tmp`, busy);
      await DatabaseBackupTests.backUpAsync(folder.path, DatabaseBackupTests.UPDATE, "notes-before-update-", output);
    }
    const checked = await BackupRetention.findNewestAsync(folder.path, "notes");
    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual(file, checked, name);
    Assert.areEqual(left, removed.join(), name);
    Assert.areEqual(file, await BackupRetention.findNewestAsync(folder.path, "notes"), name);
    Assert.areEqual(left.length > 0, output.text.startsWith(`The runtime could not remove the backup's temporary file ${file}.tmp, `), output.text);
    Assert.areEqual(1, (await stat(file)).nlink, name);
  }

  @TestMethod
  public async givesNoRecordToABackupThatHadNoneWhenItRemovesItsTemporaryName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, DatabaseBackupTests.UPDATE);
    await writeFile(file, "unrecorded");
    await fs.promises.link(file, `${file}.tmp`);

    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path);

    Assert.areEqual(`${DatabaseBackupTests.UPDATE}.tmp`, removed.join());
    Assert.isFalse(existsSync(`${file}-record`));
  }

  @TestMethod
  public async saysWhyTheCopyFailedAlsoWhenItCannotRemoveItsTemporaryName(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const temporary = path.join(folder.path, `${DatabaseBackupTests.UPDATE}.tmp`);
    const output = new TextOutputFixture();
    using _failure = new SqliteIoFailureFixture(path.basename(temporary));
    using _removal = new BusyRemovalFixture(temporary, 1000);

    const failure = await Assert.throwsAsync(
      () => DatabaseBackupTests.backUpAsync(folder.path, DatabaseBackupTests.UPDATE, "notes-before-update-", output), DatabaseIoException);

    Assert.areEqual(temporary, failure.file);
    Assert.isTrue(output.text.startsWith(`The runtime could not remove the backup's temporary file ${temporary}, `), output.text);
  }

  @TestMethod
  public async leavesTheLeftoversAndSaysSoWhenItsGuardIsNoDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const leftover = path.join(folder.path, "notes-before-migration-2-20261002T080910Z.sqlite.tmp");
    await writeFile(leftover, "partial");
    await writeFile(path.join(folder.path, ".backup-guard"), "This is plain text, not a SQLite database, and it is long enough to have a header.");
    const output = new TextOutputFixture();

    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual(0, removed.length);
    Assert.isTrue(existsSync(leftover));
    Assert.isTrue(output.text.startsWith(`The runtime could not check ${folder.path} for an interrupted backup's files, so it left them: `));
    Assert.isTrue(output.text.endsWith("\n"));
  }

  @TestMethod
  public async leavesALeftoverItCannotRemoveAndRemovesTheRest(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const stuck = path.join(folder.path, "notes-before-migration-2-20261002T080910Z.sqlite.tmp");
    await mkdir(stuck);
    await writeFile(path.join(stuck, "inside"), "partial");
    await writeFile(`${stuck}-wal`, "partial");
    const output = new TextOutputFixture();

    const removed = await DatabaseBackup.removeLeftoversAsync(folder.path, output);

    Assert.areEqual(`${path.basename(stuck)}-wal`, removed.join(","));
    Assert.isTrue(existsSync(path.join(stuck, "inside")));
    Assert.isFalse(existsSync(`${stuck}-wal`));
    Assert.isTrue(output.text.startsWith(`The runtime could not remove the interrupted backup's file ${stuck}, so it is left: `));
  }

  @TestMethod
  public async leavesTheCopyUnpublishedWhenItCannotRemoveTheVerificationPermit(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    const file = path.join(folder.path, "progress");
    const progress = new StartProgress(file);
    const report = progress.report.bind(progress);
    const replace = mock.method(progress, "report", (activity: string = String.empty): void => {
      report(activity);
      if (activity.startsWith("verify ")) {
        const permit = `${file}.${activity.slice(7)}`;
        fs.renameSync(permit, `${permit}.old`);
        fs.mkdirSync(permit);
      }
    });
    try {
      source.exec("CREATE TABLE notes (title TEXT)");
      const error = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, folder.path, "copy.sqlite", 1000, null, new TextOutputFixture(), progress), Error);
      Assert.isTrue(error.message.includes("unlink"), error.message);
      Assert.isFalse(existsSync(path.join(folder.path, "copy.sqlite")));
    }
    finally {
      replace.mock.restore();
      source.close();
    }
  }

  @TestMethod
  public async refusesAnExitWithoutAResultOrAnErrorAfterAResult(): Promise<void> {
    for (const script of ["process.exit(0)", "process.exit(1)", "require('node:worker_threads').parentPort.postMessage(['ok']); throw Error('failed')"]) {
      const worker = new Worker(script, { eval: true });
      const error = await Assert.throwsAsync(() => BackupVerification.waitAsync(worker), Error);
      Assert.areEqual("The database backup did not pass its integrity check.", error.message);
    }
  }

  @TestMethod
  public async findsAFileThatIsNoDatabaseUnverified(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "text.sqlite");
    await writeFile(file, "This is plain text, not a SQLite database, and it is long enough to have a header.");

    const exception = Assert.throws(() => DatabaseBackup.verify(file), BackupVerificationException);

    Assert.isInstanceOf(exception.cause, Error);
    Assert.areEqual("The database backup did not pass its integrity check.", exception.message);
  }

  @TestMethod
  public async copiesNothingWhenTheFoldersDriveHasLessFreeSpaceThanTheDatabaseAndItsLogWithATenthMore(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(file);
    try {
      source.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('only in the log');");
      const used = (await stat(file)).size + (await stat(`${file}-wal`)).size;
      const statfs = fs.promises.statfs;
      const measuring = mock.method(fs.promises, "statfs", (target: fs.PathLike): Promise<fs.StatsFs> => String(target) === backups
        ? Promise.resolve({ type: 0, bsize: 1_000, frsize: 1_000, blocks: 10, bfree: 3, bavail: 2, files: 10, ffree: 5 })
        : statfs(target));
      syncBuiltinESMExports();
      let exception: BackupSpaceException;
      try {
        exception = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, "copy.sqlite"), BackupSpaceException);
      }
      finally {
        measuring.mock.restore();
        syncBuiltinESMExports();
      }

      const needed = Math.ceil(used * 1.1);
      const located = source.location();
      Assert.areEqual(`${located},${backups},${needed},2000`, [exception.file, exception.folder, exception.neededBytes, exception.freeBytes].join(","));
      Assert.areEqual(`There wasn't enough disk space to back up the database, so nothing was changed. The drive with ${backups} needs at least `
        + `${Math.ceil(needed / 1_000_000).toLocaleString("en-US")} MB free, and it has 0 MB now. Free up some space, then quit and open the app again.`, exception.message);
      Assert.areEqual(String.empty, (await readdir(backups)).join(","));
      Assert.areEqual("only in the log", source.prepare("SELECT text FROM notes").get()?.["text"]);
    }
    finally {
      source.close();
    }
  }

  @TestMethod
  public async clonesAWriteLockedDatabaseWhoseLogIsEmptyIntoAnOwnerOnlyBackupEvenOnAFullDrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(file);
    let copy: string;
    try {
      source.exec("PRAGMA journal_mode = WAL; CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('checkpointed');");
      source.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
      using _space = new DriveSpaceFixture(folder.path, () => 2);
      using clone = new FileCloneFixture();

      copy = await DatabaseBackup.createAsync(source, backups, "copy.sqlite", 1000, null, process.stderr, StartProgress.none, true);

      Assert.areEqual(`${source.location()} > ${path.join(backups, "copy.sqlite.tmp-clone", "copy.sqlite.tmp")}`, clone.clones.join(","));
      if (process.platform !== "win32")
        Assert.areEqual("700", clone.folderModes.join(","));
    }
    finally {
      source.close();
    }

    Assert.areEqual(".backup-guard,copy.sqlite,copy.sqlite-record", (await readdir(backups)).sort().join(","));
    Assert.areEqual("checkpointed", DatabaseBackupTests.readText(copy));
    if (process.platform !== "win32")
      Assert.areEqual("600", ((await stat(copy)).mode & 0o777).toString(8));
  }

  @TestMethod
  public async clonesAWriteLockedDatabaseWithoutALog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const source = new DatabaseSync(file);
    let copy: string;
    try {
      source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('in the file');");
      using clone = new FileCloneFixture();

      copy = await DatabaseBackup.createAsync(source, path.join(folder.path, "backups"), "copy.sqlite", 1000, null, process.stderr, StartProgress.none, true);

      Assert.areEqual(1, clone.clones.length);
    }
    finally {
      source.close();
    }

    Assert.areEqual("in the file", DatabaseBackupTests.readText(copy));
  }

  @TestMethod
  public async copiesOnlineWhenTheLogHoldsDataTheDatabaseIsInMemoryOrNoWriteLockIsHeld(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    const memory = new DatabaseSync(":memory:");
    let copy: string;
    try {
      source.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('only in the log');");
      using clone = new FileCloneFixture();

      copy = await DatabaseBackup.createAsync(source, backups, "logged.sqlite", 1000, null, process.stderr, StartProgress.none, true);
      await DatabaseBackup.createAsync(memory, backups, "memory.sqlite", 1000, null, process.stderr, StartProgress.none, true);
      source.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
      await DatabaseBackup.createAsync(source, backups, "unlocked.sqlite");

      Assert.areEqual(0, clone.clones.length);
    }
    finally {
      memory.close();
      source.close();
    }

    Assert.areEqual("only in the log", DatabaseBackupTests.readText(copy));
    Assert.areEqual("only in the log", DatabaseBackupTests.readText(path.join(backups, "unlocked.sqlite")));
  }

  @TestMethod
  public async copiesOnlineAndAsksForNoCloneWhereTheSystemHasNone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    using source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('copied')");
    using clone = new FileCloneFixture(false, null, false);

    const copy = await DatabaseBackup.createAsync(source, path.join(folder.path, "backups"), "copy.sqlite", 1000, null, output, StartProgress.none, true);

    Assert.areEqual(0, clone.clones.length);
    Assert.areEqual("copied", DatabaseBackupTests.readText(copy));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async copiesOnlineWhenTheFileSystemRefusesTheClone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    let copy: string;
    try {
      source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('copied');");
      using clone = new FileCloneFixture(false);

      copy = await DatabaseBackup.createAsync(source, backups, "copy.sqlite", 1000, null, process.stderr, StartProgress.none, true);

      Assert.areEqual(1, clone.clones.length);
    }
    finally {
      source.close();
    }

    Assert.areEqual("copied", DatabaseBackupTests.readText(copy));
    if (process.platform !== "win32")
      Assert.areEqual("600", ((await stat(copy)).mode & 0o777).toString(8));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async sharesTheDatabasesDiskBlocksAsNoPlainCopyDoesOnMacOs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const plain = path.join(folder.path, "plain.sqlite");
    const source = new DatabaseSync(file);
    let copy: string;
    try {
      source.exec("PRAGMA journal_mode = WAL; CREATE TABLE notes (text BLOB) STRICT; INSERT INTO notes VALUES (randomblob(8000000));");
      source.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
      await chmod(file, 0o644);

      copy = await DatabaseBackup.createAsync(source, path.join(folder.path, "backups"), "copy.sqlite", 1000, null, process.stderr, StartProgress.none, true);
    }
    finally {
      source.close();
    }
    await writeFile(plain, await readFile(file), { flush: true });

    Assert.areEqual("600,644", [(await stat(copy)).mode, (await stat(file)).mode].map(t => (t & 0o777).toString(8)).join());
    Assert.areEqual(DiskPlaceFixture.read(file), DiskPlaceFixture.read(copy));
    Assert.areNotEqual(DiskPlaceFixture.read(file), DiskPlaceFixture.read(plain));
  }

  @TestMethod
  public async copiesNothingWhenTheCloneIsRefusedAndTheDriveLacksTheSpaceOfAnOnlineCopy(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(file);
    try {
      source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('kept');");
      using _space = new DriveSpaceFixture(folder.path, () => 2);
      using _clone = new FileCloneFixture(false);

      const exception = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, "copy.sqlite", 1000, null, process.stderr, StartProgress.none, true),
        BackupSpaceException);

      Assert.areEqual(`${source.location()},${backups},${Math.ceil((await stat(file)).size * 1.1)},2`, [exception.file, exception.folder, exception.neededBytes, exception.freeBytes].join(","));
    }
    finally {
      source.close();
    }

    Assert.areEqual(".backup-guard", (await readdir(backups)).join(","));
  }

  @TestMethod
  public async copiesOnlineAndSaysWhyWhenTheCloneFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "backups");
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    const output = new TextOutputFixture();
    let copy: string;
    try {
      source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('copied');");
      using _clone = new FileCloneFixture(true, new Error("EPERM: the clone was refused"));

      copy = await DatabaseBackup.createAsync(source, backups, "copy.sqlite", 1000, null, output, StartProgress.none, true);

      Assert.areEqual(`The runtime could not clone ${String(source.location())} for its backup, so it copies it: Error: EPERM: the clone was refused\n`, output.text);
    }
    finally {
      source.close();
    }

    Assert.areEqual("copied", DatabaseBackupTests.readText(copy));
    Assert.areEqual(".backup-guard,copy.sqlite,copy.sqlite-record", (await readdir(backups)).sort().join(","));
  }

  @TestMethod
  public async keepsWhatItDidNotMakeInACloneFolderAndFollowsNoLinkToOne(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "backups");
    const target = path.join(folder.path, "target");
    const name = "notes-before-migration-3-20261003T080910Z.sqlite.tmp";
    const linked = "notes-before-migration-4-20261003T080910Z.sqlite.tmp";
    const staging = path.join(backups, `${name}-clone`);
    const foreign = [path.join(staging, "recovered.sqlite"), path.join(staging, "inner", name), path.join(target, linked)];
    for (const file of [...foreign, path.join(staging, name)]) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, "foreign");
    }
    await symlink(target, path.join(backups, `${linked}-clone`), "junction");
    const output = new TextOutputFixture();

    const removed = await DatabaseBackup.removeLeftoversAsync(backups, output);

    Assert.areEqual(0, removed.length);
    Assert.areEqual("foreign,foreign,foreign", (await Promise.all(foreign.map(t => readFile(t, "utf8")))).join());
    Assert.areEqual("inner,recovered.sqlite", (await readdir(staging)).sort().join());
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async copiesOnlineWhenItCannotMakeTheCloneFolderAndKeepsTheOneThatIsThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const foreign = path.join(folder.path, "copy.sqlite.tmp-clone", "copy.sqlite.tmp");
    const output = new TextOutputFixture();
    using source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('copied')");
    await mkdir(path.dirname(foreign));
    await writeFile(foreign, "foreign");
    using clone = new FileCloneFixture();

    const copy = await DatabaseBackup.createAsync(source, folder.path, "copy.sqlite", 1000, null, output, StartProgress.none, true);

    Assert.areEqual(0, clone.clones.length);
    Assert.areEqual("copied", DatabaseBackupTests.readText(copy));
    Assert.areEqual("foreign", await readFile(foreign, "utf8"));
    Assert.isTrue(output.text.startsWith(`The runtime could not clone ${String(source.location())} for its backup, so it copies it: Error: EEXIST`), output.text);
  }

  @TestMethod
  public async saysTheSpaceNeededWhenTheCloneFolderCannotBeMadeOnAFullDrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const backups = path.join(folder.path, "backups");
    using source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    source.exec("CREATE TABLE notes (text TEXT) STRICT");
    await mkdir(path.join(backups, "copy.sqlite.tmp-clone"), { recursive: true });
    using _space = new DriveSpaceFixture(folder.path, () => 2);
    using _clone = new FileCloneFixture();

    const exception = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, "copy.sqlite", 1000, null, new TextOutputFixture(), StartProgress.none, true),
      BackupSpaceException);

    Assert.areEqual(2, exception.freeBytes);
    Assert.areEqual(".backup-guard,copy.sqlite.tmp-clone", (await readdir(backups)).sort().join());
  }

  @TestMethod
  public async keepsTheCloneAndSaysSoWhenItsFolderCannotBeRemoved(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const staging = path.join(folder.path, "copy.sqlite.tmp-clone");
    const output = new TextOutputFixture();
    using source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('cloned')");
    using _clone = new FileCloneFixture();
    const removing = mock.method(fs.promises, "rmdir", (): Promise<void> => Promise.reject(new Error("EBUSY: the folder is in use")));
    syncBuiltinESMExports();
    let copy: string;
    try {
      copy = await DatabaseBackup.createAsync(source, folder.path, "copy.sqlite", 1000, null, output, StartProgress.none, true);
    }
    finally {
      removing.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areEqual("cloned", DatabaseBackupTests.readText(copy));
    Assert.areEqual(0, (await readdir(staging)).length);
    Assert.areEqual(`The runtime could not remove ${staging}, where it cloned a database for its backup, so it is left: Error: EBUSY: the folder is in use\n`, output.text);
  }

  @TestMethod
  public async keepsAFileItDidNotMakeWhereItsTemporaryFileGoes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const foreign = path.join(folder.path, "copy.sqlite.tmp");
    const output = new TextOutputFixture();
    using source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    source.exec("CREATE TABLE notes (text TEXT) STRICT");
    await writeFile(foreign, "foreign");
    using clone = new FileCloneFixture();

    const exception = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, folder.path, "copy.sqlite", 1000, null, output, StartProgress.none, true), Error);

    Assert.areEqual(1, clone.clones.length);
    Assert.isTrue(output.text.includes("Error: EEXIST"), output.text);
    Assert.isTrue(exception.message.startsWith("EEXIST"), exception.message);
    Assert.areEqual("foreign", await readFile(foreign, "utf8"));
    Assert.isFalse(existsSync(`${foreign}-clone`));
  }

  @TestMethod
  public async reportsItsProgressWhileItCopiesAndEndsItsChecksLongerWaitOnceTheCheckIsDone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const progressFile = path.join(folder.path, "start-progress.txt");
    const output = new TextOutputFixture();
    const source = new DatabaseSync(path.join(folder.path, "source.sqlite"));
    try {
      source.exec("PRAGMA page_size = 4096; CREATE TABLE blobs (data BLOB) STRICT; INSERT INTO blobs VALUES (zeroblob(12000000));");

      await DatabaseBackup.createAsync(source, path.join(folder.path, "backups"), "copy.sqlite", 1000, null, output, new StartProgress(progressFile, output, 0));
    }
    finally {
      source.close();
    }

    const [processId, count, ...wait] = (await readFile(progressFile, "utf8")).split(" ").map(t => Number(t));
    Assert.areEqual(process.pid, processId);
    Assert.isTrue(Number(count) >= 4, String(count));
    Assert.areEqual(0, wait.length);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async copiesTheDatabaseAsItWasWhileAnotherConnectionKeepsSaving(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const progress = new StartProgress(null);
    using source = new DatabaseSync(file);
    using writer = new DatabaseSync(file);
    source.exec("PRAGMA journal_mode = WAL; CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES (hex(zeroblob(8000000)))");
    let saves = 0;
    const report = mock.method(progress, "report", () => {
      saves++;
      if (saves > DatabaseBackupTests.SAVES)
        throw new Error("The copy started over with every save.");
      writer.exec("INSERT INTO notes VALUES ('Meanwhile')");
    });

    const copy = await DatabaseBackup.createAsync(source, path.join(folder.path, "backups"), "copy.sqlite", 1000, null, process.stderr, progress);
    report.mock.restore();

    using copied = new DatabaseSync(copy, { readOnly: true });
    Assert.isTrue(saves > 2, String(saves));
    Assert.areEqual(saves + 1, Number(source.prepare("SELECT count(*) AS count FROM notes").get()?.["count"]));
    Assert.areEqual(2, Number(copied.prepare("SELECT count(*) AS count FROM notes").get()?.["count"]));
  }

  @TestMethod
  public async refusesADatabaseThatStaysLockedAndCopiesItOnceItIsReleased(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const backups = path.join(folder.path, "backups");
    using source = new DatabaseSync(file);
    using holder = new DatabaseSync(file);
    source.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('Kept')");
    holder.exec("BEGIN EXCLUSIVE");

    const refused = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, "copy.sqlite", 0), DatabaseBusyException);
    const left = (await readdir(backups)).join(",");
    const progress = new StartProgress(null);
    const reports: string[] = [];
    const report = mock.method(progress, "report", (activity: string) => {
      reports.push(activity);
      if (reports.length === 2)
        holder.exec("COMMIT");
    });
    const copy = await DatabaseBackup.createAsync(source, backups, "copy.sqlite", DatabaseBackupTests.RELEASE_WAIT, null, process.stderr, progress);
    report.mock.restore();

    Assert.areEqual(path.basename(file), path.basename(refused.file));
    Assert.areEqual(".backup-guard", left);
    Assert.areEqual("Kept", DatabaseBackupTests.readText(copy));
  }

  @TestMethod
  public async refusesAFileThatIsNoDatabaseAndLeavesNoCopy(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "source.sqlite");
    const backups = path.join(folder.path, "backups");
    await writeFile(file, "no database".repeat(1000));
    using source = new DatabaseSync(file);

    const exception = await Assert.throwsAsync(() => DatabaseBackup.createAsync(source, backups, "copy.sqlite"), Error);

    Assert.areEqual("file is not a database", exception.message);
    Assert.areEqual(".backup-guard", (await readdir(backups)).join(","));
  }

  private static async backUpAsync(folder: string, name: string, series: string, output: TextOutputFixture): Promise<string> {
    const source = new DatabaseSync(":memory:");
    try {
      return await DatabaseBackup.createAsync(
        source, folder, name, 1000, series, output, StartProgress.none, false, DatabaseBackupTests.NO_PAUSE);
    }
    finally {
      source.close();
    }
  }

  private static readText(file: string): unknown {
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      return copy.prepare("SELECT text FROM notes").get()?.["text"];
    }
    finally {
      copy.close();
    }
  }

  private static async writeAllAsync(folder: string, names: readonly string[]): Promise<void> {
    for (const name of names)
      await writeFile(path.join(folder, name), `SQLite format 3\u0000${name}`);
  }
}
