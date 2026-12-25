/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { AppDatabases } from "../../../src/services/database/app-databases.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FailedStatFixture } from "../../fixtures/failed-stat.fixture.js";

@TestClass
export class AppDatabasesTests {
  @TestMethod
  public includesEachDatabaseOfTheAppAndTheFilesSqliteKeepsBesideIt(): Promise<void> {
    return AppDatabasesTests.runAsync(async (databases, directory) => {
      const files = [directory.ownershipDatabase, directory.shellDatabase, path.join(directory.backupsFolder, ".backup-guard"),
        directory.locateModuleDatabase("notes"), directory.locateModuleDatabase("terminal"),
        path.join(directory.locateModuleFolder("terminal"), "history.sqlite")].flatMap(t => [t, `${t}-wal`, `${t}-shm`, `${t}-journal`]);
      const missed: string[] = [];
      for (const file of files) {
        if (!await AppDatabasesTests.askAsync(databases, file))
          missed.push(file);
      }

      Assert.areEqual(24, files.length);
      Assert.areEqual(String.empty, missed.join("|"));
    });
  }

  @TestMethod
  public includesNoOtherFileInTheDataDirectoryOrOutsideIt(): Promise<void> {
    return AppDatabasesTests.runAsync(async (databases, directory) => {
      const folder = directory.locateModuleFolder("notes");
      const files = [path.join(folder, "picture.png"), path.join(folder, "copies", "notes.sqlite"), path.join(directory.backupsFolder, "notes-1.sqlite"),
        path.join(directory.modulesFolder, "loose.txt"), path.join(directory.root, "..", "desktop.sqlite")];
      await mkdir(path.join(folder, "copies"));
      const included: string[] = [];
      for (const file of files) {
        if (await AppDatabasesTests.askAsync(databases, file))
          included.push(file);
      }

      Assert.areEqual(String.empty, included.join("|"));
    });
  }

  @TestMethod
  public findsAModulesDatabaseInAFolderThatIsALink(): Promise<void> {
    return AppDatabasesTests.runAsync(async (databases, directory) => {
      const moved = path.join(directory.root, "..", "moved");
      await mkdir(moved);
      await symlink(moved, directory.locateModuleFolder("browser"), "junction");

      Assert.isTrue(await AppDatabasesTests.askAsync(databases, path.join(moved, "browser.sqlite")));
    });
  }

  @TestMethod
  public async includesNothingInADataDirectoryWithoutDatabases(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const databases = new AppDatabases(new DataDirectory(path.join(folder.path, "data")));

    Assert.isFalse(await AppDatabasesTests.askAsync(databases, path.join(folder.path, "notes.txt")));
  }

  @TestMethod
  public passesOnAFailureToReadADatabaseRatherThanCallTheFileAnother(): Promise<void> {
    return AppDatabasesTests.runAsync(async (databases, directory) => {
      const failure = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
      const picture = path.join(directory.locateModuleFolder("notes"), "picture.png");
      await writeFile(picture, "seen");
      const stats = await lstat(picture, { bigint: true });
      using _stat = new FailedStatFixture(directory.shellDatabase, failure);

      Assert.areEqual(failure, await Assert.throwsAsync(() => databases.includesAsync(stats), Error));
    });
  }

  private static async runAsync(test: (databases: AppDatabases, directory: DataDirectory) => Promise<void>): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await Promise.all([directory.backupsFolder, directory.locateModuleFolder("notes"), directory.locateModuleFolder("terminal")]
      .map(t => mkdir(t, { recursive: true })));
    await test(new AppDatabases(directory), directory);
  }

  private static async askAsync(databases: AppDatabases, file: string): Promise<boolean> {
    await writeFile(file, "kept");
    return databases.includesAsync(await lstat(file, { bigint: true }));
  }
}
