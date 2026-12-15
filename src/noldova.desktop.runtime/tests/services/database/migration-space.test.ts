/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { statSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BackupSpaceException, DatabaseIoException, DataDirectory, Migration, MigrationException, MigrationSpaceException, ModuleDatabase, UpdateBackup } from "@noldova/desktop.runtime";

import { Resources } from "../../../src/resources.js";
import { MigrationSpace } from "../../../src/services/database/migration-space.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { DriveSpaceFixture } from "../../fixtures/drive-space.fixture.js";
import { FileCloneFixture } from "../../fixtures/file-clone.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class MigrationSpaceTests {
  private static readonly MINIMUM: number = 100_000_000;
  private static readonly FREE: number = 1_000_000;
  private static readonly ROOMY: number = 5_000_000_000;
  private static readonly LOGGED: number = 1_000_000;
  private static readonly TAGS: Migration = new Migration("create-tags", ["CREATE TABLE tags (note INTEGER NOT NULL) STRICT"]);
  private static readonly FULL: Migration = new Migration("fill", ["PRAGMA max_page_count = 1", "CREATE TABLE filler (value BLOB) STRICT"]);
  private static readonly LOGGING: Migration = new Migration("fill", ["PRAGMA max_page_count = 5000", "CREATE TABLE filler (value BLOB) STRICT",
    "INSERT INTO filler WITH RECURSIVE counted (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM counted WHERE n < 5000) SELECT randomblob(10000) FROM counted"]);

  @TestMethod
  public async measuresTheFreeSpaceOnceTheFailedMigrationsLogIsGoneAndCountsTheCopyTheNextStartMakes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const logs: boolean[] = [];
    using _clone = new FileCloneFixture(false);
    using _drive = new DriveSpaceFixture(folder.path, target => {
      const isLogged = (statSync(`${file}-wal`, { throwIfNoEntry: false })?.size ?? 0) > MigrationSpaceTests.LOGGED;
      logs.push(isLogged);
      return isLogged ? 0 : target === directory.backupsFolder ? MigrationSpaceTests.ROOMY : MigrationSpaceTests.FREE;
    });

    const exception = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.LOGGING]);

    const used = Math.ceil((await stat(file)).size * 1.1);
    Assert.areEqual("false,true,false", logs.join());
    Assert.areEqual(MigrationSpaceTests.FREE, exception.freeBytes);
    Assert.areEqual(MigrationSpaceTests.FREE + MigrationSpaceTests.MINIMUM + used, exception.neededBytes);
    Assert.areEqual(`fill,${file},${path.dirname(file)}`, [exception.migrationId, exception.file, exception.folder].join());
    Assert.isTrue(exception.cause instanceof MigrationException);
  }

  @TestMethod
  public async saysHowMuchSpaceTheCopyNeedsWhenTheDriveIsTooFullToEmptyTheLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    const open = new DatabaseSync(file);
    try {
      open.exec("PRAGMA wal_autocheckpoint = 0; INSERT INTO notes (title) VALUES ('In the log')");
      using _drive = new DriveSpaceFixture(folder.path, () => 2);
      using _clone = new FileCloneFixture();
      using _full = new SqliteIoFailureFixture("notes.sqlite", 13, Resources.truncateLogStatement);

      const used = Math.ceil(((await stat(file)).size + (await stat(`${file}-wal`)).size) * 1.1);
      const exception = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.TAGS]),
        BackupSpaceException);

      Assert.areEqual(`${used},2`, [exception.neededBytes, exception.freeBytes].join());
    }
    finally {
      open.close();
    }
  }

  @TestMethod
  public async passesOnAnyOtherFailureToEmptyTheLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    using _failing = new SqliteIoFailureFixture("notes.sqlite", 266, Resources.truncateLogStatement);

    await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.TAGS]), DatabaseIoException);
  }

  @TestMethod
  public async countsAFreshCopyOnRetryEvenWithAnUpdateBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    await UpdateBackup.createAsync(directory, new Date(), new TextOutputFixture());
    using _drive = new DriveSpaceFixture(folder.path, () => MigrationSpaceTests.FREE);

    const exception = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.FULL]);

    const used = Math.ceil((await stat(directory.locateModuleDatabase("notes"))).size * 1.1);
    Assert.areEqual(MigrationSpaceTests.FREE + MigrationSpaceTests.MINIMUM + used, exception.neededBytes);
  }

  @TestMethod
  public async countsTheCopyWhenAnEarlierMigrationOfTheSameStartChangedTheDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    await UpdateBackup.createAsync(directory, new Date(), new TextOutputFixture());
    using _drive = new DriveSpaceFixture(folder.path, () => MigrationSpaceTests.FREE);

    const exception = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.TAGS, MigrationSpaceTests.FULL]);

    const used = Math.ceil((await stat(directory.locateModuleDatabase("notes"))).size * 1.1);
    Assert.areEqual(MigrationSpaceTests.FREE + MigrationSpaceTests.MINIMUM + used, exception.neededBytes);
  }

  @TestMethod
  public async leavesOutTheCopyWhenTheBackupsAreOnAnotherDrive(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    using _drive = new DriveSpaceFixture(folder.path, t => t === directory.backupsFolder ? MigrationSpaceTests.ROOMY : MigrationSpaceTests.FREE, directory.backupsFolder);

    const exception = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.FULL]);

    Assert.areEqual(MigrationSpaceTests.FREE + MigrationSpaceTests.MINIMUM, exception.neededBytes);
  }

  @TestMethod
  public async asksForNoCopyOfADatabaseWhoseFirstMigrationFailed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using _drive = new DriveSpaceFixture(folder.path, () => MigrationSpaceTests.FREE);

    const exception = await MigrationSpaceTests.failAsync(new DataDirectory(folder.path), [MigrationSpaceTests.FULL]);

    Assert.areEqual(MigrationSpaceTests.FREE + MigrationSpaceTests.MINIMUM, exception.neededBytes);
  }

  @TestMethod
  public async checksSpaceBeforeCopyingALargeDatabaseAndCountsTheNextCopyOnMigrationFailure(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    const file = directory.locateModuleDatabase("notes");
    {
      using database = await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES]);
      database.run("INSERT INTO notes (title) VALUES (hex(zeroblob(60000000)))");
    }
    const [update] = await UpdateBackup.createAsync(directory, new Date(), new TextOutputFixture());
    const migrations = [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.FULL];
    const used = Math.ceil((await stat(file)).size * 1.1);
    using _clone = new FileCloneFixture(false);
    {
      using _full = new DriveSpaceFixture(folder.path, () => MigrationSpaceTests.FREE);
      const error = await Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations), BackupSpaceException);
      Assert.areEqual(used, error.neededBytes);
      Assert.areEqual(directory.backupsFolder, error.folder);
      Assert.isTrue((await stat(String(update))).isFile());
    }
    using _drive = new DriveSpaceFixture(folder.path, target => target === directory.backupsFolder ? MigrationSpaceTests.ROOMY : MigrationSpaceTests.FREE);
    const exception = await MigrationSpaceTests.failAsync(directory, migrations);

    Assert.isTrue(used > 130_000_000, String(used));
    Assert.areEqual(2 * used, exception.neededBytes);
  }

  @TestMethod
  public async namesTheTemporaryFoldersDriveWhenTheDatabasesDriveHadRoomAndOtherwiseTheDatabases(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    const databaseFolder = path.dirname(directory.locateModuleDatabase("notes"));
    const temporary = path.join(folder.path, "temporary");
    await mkdir(temporary);
    let free = MigrationSpaceTests.ROOMY;
    using _drive = new DriveSpaceFixture(temporary, t => t === temporary ? MigrationSpaceTests.FREE : t === databaseFolder ? free : MigrationSpaceTests.ROOMY, temporary);

    const sorted = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.FULL]);
    free = MigrationSpaceTests.FREE;
    const written = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.FULL], new Date(0));

    Assert.areEqual(`${temporary},${MigrationSpaceTests.FREE},${MigrationSpaceTests.FREE + MigrationSpaceTests.MINIMUM}`,
      [sorted.folder, sorted.freeBytes, sorted.neededBytes].join());
    Assert.areEqual(databaseFolder, written.folder);
  }

  @TestMethod
  public async namesTheDatabasesDriveWhenTheTemporaryFolderIsOnItToo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = await MigrationSpaceTests.createAsync(folder.path);
    using _drive = new DriveSpaceFixture(folder.path, () => MigrationSpaceTests.ROOMY);

    const exception = await MigrationSpaceTests.failAsync(directory, [ModuleDatabaseFixture.NOTES, MigrationSpaceTests.FULL]);

    Assert.areEqual(path.dirname(directory.locateModuleDatabase("notes")), exception.folder);
  }

  @TestMethod
  public async findsTheFolderSqliteSortsInOnEachPlatform(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "file");
    await writeFile(file, String.empty);
    const missing = path.join(folder.path, "missing");

    Assert.areEqual(folder.path, await MigrationSpace.findTemporaryFolderAsync("win32", { TMPDIR: file, TMP: missing, TEMP: file, USERPROFILE: folder.path }));
    Assert.isNull(await MigrationSpace.findTemporaryFolderAsync("win32", { TMPDIR: folder.path }));
    Assert.areEqual(folder.path, await MigrationSpace.findTemporaryFolderAsync("linux", { SQLITE_TMPDIR: missing, TMPDIR: folder.path, TMP: file }));
  }

  private static async createAsync(root: string): Promise<DataDirectory> {
    const directory = new DataDirectory(root);
    (await ModuleDatabase.openAsync(directory, "notes", [ModuleDatabaseFixture.NOTES])).close();
    return directory;
  }

  private static failAsync(directory: DataDirectory, migrations: readonly Migration[], moment: Date = new Date()): Promise<MigrationSpaceException> {
    return Assert.throwsAsync(() => ModuleDatabase.openAsync(directory, "notes", migrations, moment), MigrationSpaceException);
  }
}
