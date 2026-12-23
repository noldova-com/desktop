/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { link, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BackupDays } from "../../../src/services/database/backup-days.js";
import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { UncheckedBackup } from "../../../src/services/database/unchecked-backup.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class BackupDaysTests {
  private static readonly COPY: string = "notes-before-migration-2-20261001T080910Z.sqlite";
  private static readonly NONE: ReadonlySet<string> = new Set<string>();
  private static readonly NOTES: ReadonlySet<string> = new Set(["notes"]);
  private static readonly SIX: string = "20261002\n20261003\n20261004\n20261005\n20261006\n20261007\n";

  @TestMethod
  public async removesTheCopyOnTheSeventhOtherDayTheAppStartedWellAndNothingElse(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy);
    const others = ["notes-before-update-20261001T080910Z.sqlite", "tasks-before-migration-2-20261001T080910Z.sqlite", `${BackupDaysTests.COPY}.txt`,
      "my.sqlite", "my.sqlite-days"];
    for (const name of others)
      await writeFile(path.join(folder.path, name), name);
    const output = new TextOutputFixture();

    for (const day of ["2026-10-01", "2026-10-02", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06", "2026-10-07"])
      await BackupDaysTests.startAsync(folder.path, day, output);
    const listed = await readFile(`${copy}-days`, "utf8");
    const isKept = existsSync(copy);
    const early = output.text;
    await BackupDaysTests.startAsync(folder.path, "2026-10-08", output);

    Assert.areEqual(BackupDaysTests.SIX, listed);
    Assert.isTrue(isKept);
    Assert.areEqual(String.empty, early);
    Assert.areEqual([".backup-guard", ...others].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(`The runtime removed the backup ${copy} (1 MB), since the app started well with the changed database on 7 days after it was made and the database passed a full check.\n`,
      output.text);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async countsTheDaysAgainAfterAStartThatFailedOrNeverGotToItsEnd(isEnded: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, BackupDaysTests.SIX);
    const output = new TextOutputFixture();

    const failed = await BackupDays.takeAsync(folder.path, output);
    if (isEnded)
      await failed.countAsync(BackupDaysTests.NONE, BackupDaysTests.NOTES, new Date("2026-10-08T12:00:00Z"));
    const isListed = existsSync(`${copy}-days`);
    await BackupDaysTests.startAsync(folder.path, "2026-10-09", output);

    Assert.isFalse(isListed);
    Assert.isTrue(existsSync(copy));
    Assert.areEqual("20261009\n", await readFile(`${copy}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  @TestData("20261002\n20261003\n20261004\n20261005\n20261006\n20261007\n")
  @TestData("20261002\n20261003\n20261004\n20261005\n20261006\n20261007\n20261008\n")
  public async keepsTheCopyAndItsDaysWhileNothingOpenedItsDatabase(days: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, days);
    const output = new TextOutputFixture();

    for (const day of ["2026-10-09", "2026-10-10", "2026-10-11"])
      await BackupDaysTests.startAsync(folder.path, day, output, new Set(["desktop", "tasks"]));

    Assert.isTrue(existsSync(copy));
    Assert.areEqual(days, await readFile(`${copy}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async countsAnewForTheCopyOfAnotherChangeBeforeTheSevenDaysAreOver(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = path.join(folder.path, BackupDaysTests.COPY);
    const newer = path.join(folder.path, "notes-before-migration-3-20261008T080910Z.sqlite");
    await BackupDaysTests.writeCopyAsync(older, BackupDaysTests.SIX);
    await BackupDaysTests.writeCopyAsync(newer);
    await writeFile(`${newer}-unchecked`, String.empty);
    const output = new TextOutputFixture();

    await BackupDaysTests.startAsync(folder.path, "2026-10-08", output);
    await BackupDaysTests.startAsync(folder.path, "2026-10-09", output);
    const unchecked = await readFile(`${older}-days`, "utf8");
    const isCounted = existsSync(`${newer}-days`);
    await BackupRetention.trimAsync(folder.path, [newer], new Date("2026-10-09T12:00:00Z"), output, BackupDaysTests.NOTES);
    const removed = (await readdir(folder.path)).filter(t => t.startsWith(BackupDaysTests.COPY));
    await rm(`${newer}-unchecked`);
    await BackupDaysTests.startAsync(folder.path, "2026-10-10", output);

    Assert.areEqual(BackupDaysTests.SIX, unchecked);
    Assert.isFalse(isCounted);
    Assert.areEqual(0, removed.length, removed.join());
    Assert.isTrue(existsSync(newer));
    Assert.areEqual("20261010\n", await readFile(`${newer}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async countsDatesAndNotTheTimeThatPassedWhenTheClockIsChanged(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy);
    const output = new TextOutputFixture();

    for (const day of ["2026-10-02", "2026-11-02", "2027-11-02", "2026-10-02", "2026-09-30", "2026-11-02"])
      await BackupDaysTests.startAsync(folder.path, day, output);

    Assert.isTrue(existsSync(copy));
    Assert.areEqual("20261002\n20261102\n20271102\n20260930\n", await readFile(`${copy}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  @TestData("-unreported")
  @TestData("-damaged")
  public async forgetsTheDaysAndKeepsEveryCopyWhileOneOfThatDatabaseWasFoundDamaged(suffix: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    const damaged = path.join(folder.path, "notes-before-migration-3-20261007T080910Z.sqlite");
    await BackupDaysTests.writeCopyAsync(copy, BackupDaysTests.SIX);
    await writeFile(damaged, "damaged");
    await writeFile(`${damaged}${suffix}`, String.empty);
    const output = new TextOutputFixture();

    await BackupDaysTests.startAsync(folder.path, "2026-10-08", output);

    Assert.isTrue(existsSync(copy) && existsSync(damaged));
    Assert.isFalse(existsSync(`${copy}-days`) || existsSync(`${damaged}-days`));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  @TestData("changed")
  @TestData("linked")
  @TestData("folder")
  public async keepsAndNeverReportsAsCompleteWhatIsNotItsOwnUnchangedCopyOrHasASecondName(kind: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    if (kind === "folder")
      await mkdir(copy);
    else
      await writeFile(copy, "copy");
    if (kind === "linked")
      await link(copy, path.join(folder.path, "second.sqlite"));
    await BackupRecord.writeAsync(copy, new TextOutputFixture());
    if (kind === "changed")
      await writeFile(copy, "another text");
    await writeFile(`${copy}-days`, BackupDaysTests.SIX);
    const output = new TextOutputFixture();
    const days = await BackupDays.takeAsync(folder.path, output);

    const complete = await days.countAsync(BackupDaysTests.NOTES, BackupDaysTests.NONE, new Date("2026-10-08T12:00:00Z"));
    for (const backup of UncheckedBackup.list([BackupDaysTests.COPY, `${BackupDaysTests.COPY}-days`], "-days"))
      await days.removeAsync(backup);

    Assert.areEqual(0, complete.length, complete.map(t => t.name).join());
    Assert.isTrue(existsSync(copy));
    Assert.areEqual(`${BackupDaysTests.SIX}20261008\n`, await readFile(`${copy}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async removesTheCopyAtTheNextGoodStartWhenABackupHeldTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, BackupDaysTests.SIX);
    const output = new TextOutputFixture();

    {
      using _guard = await BackupGuard.holdAsync(folder.path);
      await BackupDaysTests.startAsync(folder.path, "2026-10-08", output);
    }
    const isKept = existsSync(copy);
    const said = output.text;
    await BackupDaysTests.startAsync(folder.path, "2026-10-08", output);

    Assert.isTrue(isKept);
    Assert.areEqual(`The runtime kept the older backups in ${folder.path}, since a backup there was still running.\n`, said);
    Assert.areEqual(".backup-guard", (await readdir(folder.path)).join(","));
  }

  @TestMethod
  @TestData("")
  @TestData("20261002")
  @TestData("20261002\nyesterday\n")
  public async countsAnewWhenItCannotReadTheListedDays(text: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, text);
    const output = new TextOutputFixture();

    await BackupDaysTests.startAsync(folder.path, "2026-10-08", output);

    Assert.areEqual("20261008\n", await readFile(`${copy}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async countsADayListedTwiceOnce(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, "20261002\n".repeat(9));

    await BackupDaysTests.startAsync(folder.path, "2026-10-08", new TextOutputFixture());

    Assert.areEqual("20261002\n20261008\n", await readFile(`${copy}-days`, "utf8"));
  }

  @TestMethod
  public async forgetsTheDaysOfOnlyTheNamedDatabases(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    const other = path.join(folder.path, "team-notes-before-migration-2-20261001T080910Z.sqlite");
    for (const file of [copy, other])
      await BackupDaysTests.writeCopyAsync(file);
    const output = new TextOutputFixture();
    const days = await BackupDays.takeAsync(folder.path, output);
    await days.countAsync(new Set(["notes", "team-notes"]), BackupDaysTests.NONE, new Date("2026-10-08T12:00:00Z"));

    await days.forgetAsync(BackupDaysTests.NOTES);

    Assert.isFalse(existsSync(`${copy}-days`));
    Assert.areEqual("20261008\n", await readFile(`${other}-days`, "utf8"));
    Assert.isTrue(existsSync(copy) && existsSync(other));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async leavesTheCopyToTheCallerAndKeepsItWhenItsDaysWereForgottenMeanwhile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, BackupDaysTests.SIX);
    const output = new TextOutputFixture();
    const days = await BackupDays.takeAsync(folder.path, output);

    const complete = await days.countAsync(BackupDaysTests.NOTES, BackupDaysTests.NONE, new Date("2026-10-08T12:00:00Z"));
    const listed = await readFile(`${copy}-days`, "utf8");
    await days.forgetAsync(BackupDaysTests.NOTES);
    for (const backup of complete)
      await days.removeAsync(backup);

    Assert.areEqual(BackupDaysTests.COPY, complete.map(t => t.name).join());
    Assert.areEqual(`${BackupDaysTests.SIX}20261008\n`, listed);
    Assert.isTrue(existsSync(copy));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsTheCopyAndItsDaysWhileADailyBackupIsAwaited(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy, BackupDaysTests.SIX);
    const output = new TextOutputFixture();
    const days = await BackupDays.takeAsync(folder.path, output);
    const asked: string[] = [];

    for (const backup of await days.countAsync(BackupDaysTests.NOTES, BackupDaysTests.NONE, new Date("2026-10-08T12:00:00Z")))
      await days.removeAsync(backup, (owner, name) => {
        asked.push(`${owner} ${name}`);
        return Promise.resolve(true);
      });

    Assert.areEqual(`notes ${BackupDaysTests.COPY}`, asked.join());
    Assert.isTrue(existsSync(copy));
    Assert.areEqual(`${BackupDaysTests.SIX}20261008\n`, await readFile(`${copy}-days`, "utf8"));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async doesNothingWithoutABackupsFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "backups");
    const output = new TextOutputFixture();

    await BackupDaysTests.startAsync(missing, "2026-10-08", output);

    Assert.isFalse(existsSync(missing));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async saysWhenItCannotReadTheFolderOrOneList(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "backups");
    await writeFile(file, "no folder");
    const copy = path.join(folder.path, BackupDaysTests.COPY);
    await BackupDaysTests.writeCopyAsync(copy);
    await mkdir(`${copy}-days`);
    const output = new TextOutputFixture();
    const single = new TextOutputFixture();

    await BackupDays.takeAsync(file, output);
    await BackupDays.takeAsync(folder.path, single);

    Assert.isTrue(output.text.startsWith(`The runtime could not keep count in ${file} of the days the app started well, so a backup may stay longer: `), output.text);
    Assert.isTrue(single.text.startsWith(`The runtime could not keep count in ${copy}-days of the days the app started well, so a backup may stay longer: `), single.text);
    Assert.isTrue(existsSync(copy));
  }

  private static async startAsync(folder: string, day: string, output: TextOutputFixture, started: ReadonlySet<string> = BackupDaysTests.NOTES): Promise<void> {
    const days = await BackupDays.takeAsync(folder, output);
    for (const backup of await days.countAsync(started, BackupDaysTests.NONE, new Date(`${day}T12:00:00Z`)))
      await days.removeAsync(backup);
  }

  private static async writeCopyAsync(file: string, days: string | null = null): Promise<void> {
    await writeFile(file, "copy");
    await BackupRecord.writeAsync(file, new TextOutputFixture());
    if (!Object.isNull(days))
      await writeFile(`${file}-days`, days);
  }
}
