/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BackupDays } from "../../../src/services/database/backup-days.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { RestoreSources } from "../../../src/services/database/restore-sources.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class RestoreSourcesTests {
  private static readonly NONE: ReadonlySet<string> = new Set<string>();
  private static readonly NOTES: ReadonlySet<string> = new Set(["notes"]);
  private static readonly DAILY: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly SERIES: string = "notes-daily-";

  @TestMethod
  @TestData("notes-daily-20261001T080000Z.sqlite", "notes-daily-20261009T080000Z.sqlite")
  @TestData("notes-before-update-20261001T080000Z.sqlite", "notes-before-update-20261009T080000Z.sqlite")
  @TestData("notes-before-migration-2-20261001T080000Z.sqlite", "notes-before-migration-3-20261009T080000Z.sqlite")
  public async keepsTheBackupOfARestoreForSevenOtherGoodDaysAndThenLetsTheUsualRuleTakeIt(name: string, newer: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const backup = path.join(folder.path, name);
    for (const file of [backup, path.join(folder.path, newer)])
      await RestoreSourcesTests.writeBackupAsync(file);
    await RestoreSources.markAsync(backup, "20261002T080000Z");
    const kept: boolean[] = [];

    for (const day of ["02", "03", "03", "04", "05", "06", "07", "08", "09"]) {
      await RestoreSourcesTests.startAsync(folder.path, `2026-10-${day}`, output);
      await RestoreSourcesTests.trimAsync(folder.path, name, newer, output);
      kept.push(existsSync(backup));
    }

    Assert.areEqual([...Array.from({ length: 8 }, () => true), false].join(), kept.join());
    Assert.isFalse(existsSync(`${backup}-restored`));
    Assert.isTrue(existsSync(path.join(folder.path, newer)));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsAMigrationsCopyThatHadItsSevenDaysWhileItIsTheBackupOfARestore(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const backup = path.join(folder.path, "notes-before-migration-2-20261001T080000Z.sqlite");
    await RestoreSourcesTests.writeBackupAsync(backup);
    await RestoreSources.markAsync(backup, "20261002T080000Z");

    await BackupRetention.removeUnneededAsync(backup, 7, output);

    Assert.isTrue(existsSync(backup));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  @TestData("the start never got to its end")
  @TestData("the database was found damaged")
  @TestData("the module failed")
  @TestData("the module did not start")
  @TestData("the text is unreadable")
  public async countsOnlyGoodDaysInARow(what: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const backup = path.join(folder.path, RestoreSourcesTests.DAILY);
    const listed = "20261002T080000Z\n20261003\n20261004\n";
    await RestoreSourcesTests.writeBackupAsync(backup);
    await writeFile(`${backup}-restored`, what === "the text is unreadable" ? "?" : listed);

    const days = await BackupDays.takeAsync(folder.path, output);
    if (what === "the database was found damaged") {
      await days.countAsync(RestoreSourcesTests.NOTES, RestoreSourcesTests.NONE, new Date("2026-10-05T12:00:00Z"));
      await days.forgetAsync(new Set(["tasks"]));
      await days.forgetAsync(RestoreSourcesTests.NOTES);
    }
    if (what === "the module failed")
      await days.countAsync(RestoreSourcesTests.NONE, RestoreSourcesTests.NOTES, new Date("2026-10-05T12:00:00Z"));
    if (what === "the module did not start")
      await days.countAsync(RestoreSourcesTests.NONE, RestoreSourcesTests.NONE, new Date("2026-10-05T12:00:00Z"));
    if (what === "the text is unreadable")
      await days.countAsync(RestoreSourcesTests.NOTES, RestoreSourcesTests.NONE, new Date("2026-10-05T12:00:00Z"));

    const expected = what === "the module did not start" ? listed : what === "the text is unreadable" ? "20261001T080000Z\n20261005\n" : "20261002T080000Z\n";
    Assert.areEqual(expected, await readFile(`${backup}-restored`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async countsAnewWhenTheSameBackupIsRestoredAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const backup = path.join(folder.path, RestoreSourcesTests.DAILY);
    await RestoreSourcesTests.writeBackupAsync(backup);
    await writeFile(`${backup}-restored`, "20261002T080000Z\n20261003\n20261004\n");

    const days = await BackupDays.takeAsync(folder.path, output);
    await RestoreSources.markAsync(backup, "20261005T080000Z");
    await days.countAsync(RestoreSourcesTests.NOTES, RestoreSourcesTests.NONE, new Date("2026-10-05T12:00:00Z"));

    Assert.areEqual("20261005T080000Z\n", await readFile(`${backup}-restored`, "utf8"));
  }

  @TestMethod
  public async countsNoDayUntilADayHasPassedSinceTheRestoreEnded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    const backup = path.join(folder.path, RestoreSourcesTests.DAILY);
    await RestoreSourcesTests.writeBackupAsync(backup);
    await RestoreSources.markAsync(backup, "20261002T235000Z");
    const kept: boolean[] = [];
    const starts = ["03T00:10", "03T23:40", "04T00:10", "05T00:10", "06T00:10", "07T00:10", "08T00:10", "09T00:10", "10T00:10"];

    for (const start of starts) {
      const days = await BackupDays.takeAsync(folder.path, output);
      await days.countAsync(RestoreSourcesTests.NOTES, RestoreSourcesTests.NONE, new Date(`2026-10-${start}:00Z`));
      kept.push(existsSync(`${backup}-restored`));
    }

    Assert.areEqual([...Array.from({ length: 8 }, () => true), false].join(), kept.join());
  }

  @TestMethod
  public async protectsOnlyABackupThatIsStillThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, RestoreSourcesTests.DAILY);

    const missing = await Assert.throwsAsync(() => RestoreSources.protectAsync(file, "20261002T080000Z"), Error);
    await writeFile(file, "backup");
    await RestoreSources.protectAsync(file, "20261002T080000Z");

    Assert.isTrue(missing.message.includes("ENOENT"), missing.message);
    Assert.areEqual("20261002T080000Z\n", await readFile(`${file}-restored`, "utf8"));
  }

  @TestMethod
  public async saysWhenItCannotCount(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const output = new TextOutputFixture();
    await mkdir(path.join(folder.path, `${RestoreSourcesTests.DAILY}-restored`));

    await RestoreSources.takeAsync(folder.path, output);

    Assert.isTrue(output.text.length > 0);
  }

  private static async startAsync(folder: string, day: string, output: TextOutputFixture): Promise<void> {
    const days = await BackupDays.takeAsync(folder, output);
    await days.countAsync(RestoreSourcesTests.NOTES, RestoreSourcesTests.NONE, new Date(`${day}T12:00:00Z`));
  }

  private static trimAsync(folder: string, name: string, newer: string, output: TextOutputFixture): Promise<void> {
    return name.startsWith(RestoreSourcesTests.SERIES)
      ? BackupRetention.keepOnlyAsync(path.join(folder, newer), RestoreSourcesTests.SERIES, output)
      : BackupRetention.trimAsync(folder, [path.join(folder, newer)], new Date("2026-10-20T12:00:00Z"), output, RestoreSourcesTests.NOTES);
  }

  private static async writeBackupAsync(file: string): Promise<void> {
    await writeFile(file, path.basename(file));
    await BackupRecord.writeAsync(file, new TextOutputFixture());
  }
}
