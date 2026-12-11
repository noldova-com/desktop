/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class BackupRetentionTests {
  private static readonly MOMENT: Date = new Date("2026-10-19T12:00:00.123Z");
  private static readonly HEADER: string = "SQLite format 3\u0000";
  private static readonly PLAIN_TEXT: string = "This is plain text, not a SQLite database, and it is long enough to have a header.";

  @TestMethod
  public async keepsTheLastOfEachKindForEachOwnerItIsGivenAndThoseDatedAfterTheStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const removed = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite",
      "desktop-before-migration-9-20261011T080910Z.sqlite", "desktop-before-migration-10-20261010T080910Z.sqlite",
      "notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite"];
    const kept = ["desktop-before-update-20261019T120000Z.sqlite", "desktop-before-update-20271101T080910Z.sqlite",
      "desktop-before-migration-10-20261011T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite", "tasks-before-update-20261001T080910Z.sqlite",
      "tasks-before-update-20261002T080910Z.sqlite"];
    for (const name of [...removed, ...kept])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const others = ["desktop-before-update-20261001T080910Z.sqlite.tmp", "desktop-before-update-20261019T120000Z.sqlite-source"];
    for (const name of [...others, "desktop-before-update-20261001T080910Z.sqlite-wal", "desktop-before-update-20261001T080910Z.sqlite-source"])
      await writeFile(path.join(folder.path, name), name);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop", "notes"], [], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", ...kept, ...others].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsTheBackupsThisStartMadeOrReliedOnOverOnesDatedAfterThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const made = path.join(folder.path, "desktop-before-migration-3-20261019T115950Z.sqlite");
    const relied = path.join(folder.path, "notes-before-update-20261019T115940Z.sqlite");
    const removed = ["desktop-before-migration-2-20261019T115959Z.sqlite", "desktop-before-migration-2-20261001T080910Z.sqlite",
      "notes-before-update-20261019T115959Z.sqlite"];
    const kept = [path.basename(made), path.basename(relied), "desktop-before-update-20261001T080910Z.sqlite",
      "notes-before-migration-1-20261001T080910Z.sqlite"];
    for (const name of [...removed, ...kept])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop", "notes"], [made, relied], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", ...kept].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async countsOnlyRegularFilesThatStartWithTheSqliteHeader(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const real = "desktop-before-update-20261001T080910Z.sqlite";
    await BackupRetentionTests.writeBackupAsync(folder.path, real);
    const directory = "desktop-before-update-20261004T080910Z.sqlite";
    await mkdir(path.join(folder.path, directory));
    const short = "desktop-before-update-20261003T080910Z.sqlite";
    await writeFile(path.join(folder.path, short), "short");
    const plain = "desktop-before-update-20261002T080910Z.sqlite";
    await writeFile(path.join(folder.path, plain), BackupRetentionTests.PLAIN_TEXT);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop"], [], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", real, directory, short, plain].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async doesNothingWithoutABackupsFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "backups");
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(missing, ["desktop"], [], BackupRetentionTests.MOMENT, output);

    Assert.isFalse(existsSync(missing));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsEveryBackupAndSaysSoWhenItCannotHoldTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite"];
    for (const name of older)
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    await writeFile(path.join(folder.path, ".backup-guard"), BackupRetentionTests.PLAIN_TEXT);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop"], [], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", ...older].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.isTrue(output.text.startsWith(`The runtime could not check ${folder.path} for older backups, so it kept them: `), output.text);
  }

  @TestMethod
  public async keepsEveryBackupWhileABackupHoldsTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite"];
    for (const name of older)
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    using guard = await BackupGuard.holdAsync(folder.path);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop"], [], BackupRetentionTests.MOMENT, output);

    Assert.isTrue(guard.isHeld);
    Assert.areEqual([".backup-guard", ...older].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(`The runtime kept the older backups in ${folder.path}, since a backup there was still running.\n`, output.text);
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async keepsEveryFileOfABackupInUseAndGoesOn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const stuck = await BackupRetentionTests.writeStuckAsync(folder.path);
    const holder = new DatabaseSync(path.join(folder.path, stuck));
    const output = new TextOutputFixture();

    try {
      await BackupRetention.trimAsync(folder.path, ["desktop"], [], BackupRetentionTests.MOMENT, output);
    }
    finally {
      holder.close();
    }

    await BackupRetentionTests.assertStuckKeptAsync(folder.path, stuck, output);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async keepsEveryFileOfABackupItCannotRemoveAndGoesOn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const stuck = await BackupRetentionTests.writeStuckAsync(folder.path);
    const file = path.join(folder.path, stuck);
    const output = new TextOutputFixture();
    const rm = fs.promises.rm;
    const removal = mock.method(fs.promises, "rm", (target: fs.PathLike, options?: fs.RmOptions): Promise<void> => String(target) === file
      ? Promise.reject(Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${file}'`), { code: "EBUSY" }))
      : rm(target, options));
    syncBuiltinESMExports();

    try {
      await BackupRetention.trimAsync(folder.path, ["desktop"], [], BackupRetentionTests.MOMENT, output);
    }
    finally {
      removal.mock.restore();
      syncBuiltinESMExports();
    }

    await BackupRetentionTests.assertStuckKeptAsync(folder.path, stuck, output);
  }

  private static async writeStuckAsync(folder: string): Promise<string> {
    const stuck = "desktop-before-update-20261001T080910Z.sqlite";
    for (const name of [stuck, ...BackupRetentionTests.stuckKept(stuck)])
      await BackupRetentionTests.writeBackupAsync(folder, name);
    (await BackupGuard.holdAsync(folder)).release();
    return stuck;
  }

  private static async assertStuckKeptAsync(folder: string, stuck: string, output: TextOutputFixture): Promise<void> {
    Assert.areEqual([".backup-guard", stuck, ...BackupRetentionTests.stuckKept(stuck)].sort().join(","), (await readdir(folder)).sort().join(","));
    const said = `The runtime could not remove the older backup ${path.join(folder, stuck)}, so what it could not remove stays: `;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  private static stuckKept(stuck: string): readonly string[] {
    return ["desktop-before-update-20261003T080910Z.sqlite", `${stuck}-wal`, `${stuck}-journal`, `${stuck}-source`];
  }

  private static async writeBackupAsync(folder: string, name: string): Promise<void> {
    await writeFile(path.join(folder, name), `${BackupRetentionTests.HEADER}${name}`);
  }
}
