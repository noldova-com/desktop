/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class BackupRetentionTests {
  private static readonly MOMENT: Date = new Date("2026-10-19T12:00:00.123Z");

  @TestMethod
  public async keepsTheLastOfEachKindForEachOwnerItIsGivenAndThoseDatedAfterTheStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const removed = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261001T080910Z.sqlite-wal",
      "desktop-before-update-20261002T080910Z.sqlite", "desktop-before-migration-9-20261009T080910Z.sqlite",
      "desktop-before-migration-10-20261010T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite"];
    const kept = ["desktop-before-update-20261019T120000Z.sqlite", "desktop-before-update-20271101T080910Z.sqlite",
      "desktop-before-migration-11-20261011T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite", "tasks-before-update-20261001T080910Z.sqlite",
      "tasks-before-update-20261002T080910Z.sqlite", "desktop-before-update-20261001T080910Z.sqlite.tmp"];
    for (const name of [...removed, ...kept])
      await writeFile(path.join(folder.path, name), name);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop", "notes"], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", ...kept].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async doesNothingWithoutABackupsFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "backups");
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(missing, ["desktop"], BackupRetentionTests.MOMENT, output);

    Assert.isFalse(existsSync(missing));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsEveryBackupAndSaysSoWhenItCannotHoldTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite",
      "desktop-before-update-20261003T080910Z.sqlite"];
    for (const name of older)
      await writeFile(path.join(folder.path, name), name);
    await writeFile(path.join(folder.path, ".backup-guard"), "This is plain text, not a SQLite database, and it is long enough to have a header.");
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop"], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", ...older].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.isTrue(output.text.startsWith(`The runtime could not check ${folder.path} for older backups, so it kept them: `), output.text);
  }

  @TestMethod
  public async keepsAnOlderBackupItCannotRemoveAndGoesOn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const stuck = path.join(folder.path, "desktop-before-update-20261001T080910Z.sqlite");
    await mkdir(stuck);
    await writeFile(path.join(stuck, "inside"), "kept");
    const removed = ["desktop-before-update-20261002T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite",
      "notes-before-update-20261002T080910Z.sqlite"];
    const kept = ["desktop-before-update-20261003T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite"];
    for (const name of [...removed, ...kept])
      await writeFile(path.join(folder.path, name), name);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, ["desktop", "notes"], BackupRetentionTests.MOMENT, output);

    Assert.areEqual([".backup-guard", path.basename(stuck), ...kept].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.isTrue(output.text.startsWith(`The runtime could not remove the older backup ${stuck}, so it is kept: `), output.text);
  }
}
