/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync, writeFileSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { FailingReadsFixture } from "../../fixtures/failing-reads.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class BackupRetentionTests {
  private static readonly MOMENT: Date = new Date("2026-10-19T12:00:00.123Z");
  private static readonly HEADER: string = "SQLite format 3\u0000";
  private static readonly NEWEST: string = "desktop-before-update-20261003T080910Z.sqlite";

  @TestMethod
  public async keepsTheNewestRecordedBackupOfActiveOwnersAndThoseDatedAfterTheStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const removed = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite",
      "desktop-before-migration-9-20261011T080910Z.sqlite", "desktop-before-migration-10-20261010T080910Z.sqlite",
      "notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite",
      "team-notes-before-migration-1-20261001T080910Z.sqlite", "team-notes-before-update-20261001T080910Z.sqlite"];
    const kept = ["desktop-before-update-20261019T120000Z.sqlite", "desktop-before-update-20271101T080910Z.sqlite",
      "desktop-before-migration-10-20261011T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite",
      "team-notes-before-migration-1-20261002T080910Z.sqlite", "team-notes-before-update-20261002T080910Z.sqlite", "team-notes-daily-1-20261002T080910Z.sqlite",
      "team-notes-daily-2-20261001T080910Z.sqlite", "team-notes-daily-20261001T080910Z.sqlite", "tasks-daily-20261001T080910Z.sqlite", "tasks-daily-20261002T080910Z.sqlite"];
    for (const name of [...removed, ...kept])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const others = ["desktop-before-update-20261001T080910Z.sqlite.tmp", "desktop-before-update-20261019T120000Z.sqlite-wal", "notes.sqlite",
      "notes-before-update-20261001T080910Z.sqlite-other"];
    for (const name of [...others, "desktop-before-update-20261001T080910Z.sqlite-wal", "tasks-before-update-20261001T080910Z.sqlite-wal"])
      await writeFile(path.join(folder.path, name), name);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set(["team-notes"]));

    Assert.areEqual(BackupRetentionTests.list([".backup-guard", ...others], kept), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async findsTheNewestCheckedBackupOfAnyKind(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const daily = "notes-daily-3-20261003T080910Z.sqlite";
    for (const name of ["notes-before-migration-1-20261002T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite",
      "notes-daily-2-20261005T080910Z.sqlite", "notes-daily-20261006T080910Z.sqlite", daily])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    await writeFile(path.join(folder.path, "notes-daily-4-20261004T080910Z.sqlite"), "unchecked");

    Assert.areEqual(path.join(folder.path, daily), await BackupRetention.findNewestAsync(folder.path, "notes"));
  }

  @TestMethod
  public async keepsABackupWhoseRecordCannotBeReadSaysSoAndUsesTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const [unreadable, older] = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite"];
    for (const name of [older, BackupRetentionTests.NEWEST])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    await writeFile(path.join(folder.path, unreadable), "kept");
    await mkdir(path.join(folder.path, `${unreadable}-record`));
    await writeFile(path.join(folder.path, `${unreadable}-linked`), String.empty);
    const [told, output] = [new TextOutputFixture(), new TextOutputFixture()];

    const newest = await BackupRetention.findNewestAsync(folder.path, "desktop");
    await BackupRetention.tellUnreadableAsync(folder.path, "desktop", told);
    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());

    const said = `The runtime could not read the record of the backup ${path.join(folder.path, unreadable)}, so it keeps that backup and uses the others: `;
    Assert.areEqual(path.join(folder.path, BackupRetentionTests.NEWEST), newest);
    Assert.areEqual(BackupRetentionTests.list([".backup-guard", `${unreadable}-linked`], [unreadable, BackupRetentionTests.NEWEST]),
      (await readdir(folder.path)).sort().join(","));
    for (const text of [told.text, output.text]) {
      Assert.isTrue(text.startsWith(said), text);
      Assert.areEqual(2, text.split("\n").length, text);
    }
  }

  @TestMethod
  @TestData(1)
  @TestData(2)
  @TestData(3)
  public async neverRemovesABackupWhenOneReadOfItsRecordFailed(read: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = "desktop-before-update-20261001T080910Z.sqlite";
    for (const name of [older, BackupRetentionTests.NEWEST])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const output = new TextOutputFixture();
    using reads = new FailingReadsFixture(path.join(folder.path, `${older}-record`), [read]);

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());

    const hasFailed = reads.failures > 0;
    Assert.areEqual(read === 1, hasFailed);
    Assert.areEqual(hasFailed, (await readdir(folder.path)).includes(older));
    const said = `could not read the record of the backup ${path.join(folder.path, older)}, so it keeps that backup`;
    Assert.areEqual(hasFailed, output.text.includes(said), output.text);
  }

  @TestMethod
  public async comparesTheDailyBackupWithTheHighestNumberByItsOwnTimeAfterTheClockWasSetBack(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const [before, corrected] = ["notes-daily-1-20260610T080910Z.sqlite", "notes-daily-2-20260605T080910Z.sqlite"];
    const [update, migration] = ["notes-before-update-20260606T080910Z.sqlite", "notes-before-migration-1-20260604T080910Z.sqlite"];
    for (const name of [before, corrected, update, migration])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);

    const listed = await BackupRetention.listOwnCheckedAsync(folder.path, "notes");
    const moment = await BackupRetention.findCheckedMomentAsync(folder.path, "notes");

    Assert.areEqual([update, corrected, before, migration].join(","), listed.map(t => t.name).join(","));
    Assert.areEqual("2026-06-06T08:09:10.000Z", moment?.toISOString());
  }

  @TestMethod
  public async findsNoTimeWithoutABackupsFolderAndMakesNone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "backups");

    Assert.isNull(await BackupRetention.findCheckedMomentAsync(missing, "notes"));
    Assert.isFalse(existsSync(missing));
  }

  @TestMethod
  public async keepsEveryBackupWhileItLooksForTheNewestCheckedOne(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const names = ["notes-before-migration-1-20261002T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261003T080910Z.sqlite"];
    for (const name of names)
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const output = new TextOutputFixture();
    const matchesAsync = BackupRecord.matchesAsync;
    let isRemoving = false;
    const reading = mock.method(BackupRecord, "matchesAsync", async (...values: Parameters<typeof BackupRecord.matchesAsync>): Promise<boolean> => {
      if (!isRemoving) {
        isRemoving = true;
        await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set(["notes"]));
      }
      return matchesAsync(...values);
    });
    let moment: Date | null;
    try {
      moment = await BackupRetention.findCheckedMomentAsync(folder.path, "notes");
    }
    finally {
      reading.mock.restore();
    }
    const kept = (await readdir(folder.path)).sort().join(",");
    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set(["notes"]));

    Assert.areEqual("2026-10-03T08:09:10.000Z", moment?.toISOString());
    Assert.areEqual(BackupRetentionTests.list([".backup-guard"], names), kept);
    Assert.areEqual(`The runtime kept the older backups in ${folder.path}, since a backup there was still running.\n`, output.text);
    Assert.areEqual(BackupRetentionTests.list([".backup-guard"], names.filter(t => !t.includes("20261001"))), (await readdir(folder.path)).sort().join(","));
  }

  @TestMethod
  public async keepsTheBackupsThisStartMadeOverOnesDatedAfterThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const made = path.join(folder.path, "desktop-before-migration-3-20261019T115950Z.sqlite");
    const removed = ["desktop-before-migration-2-20261019T115959Z.sqlite", "desktop-before-migration-2-20261001T080910Z.sqlite"];
    const kept = [path.basename(made), "desktop-before-update-20261001T080910Z.sqlite"];
    for (const name of [...removed, ...kept])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const unrecorded = "desktop-before-migration-2-20261019T115958Z.sqlite";
    await writeFile(path.join(folder.path, unrecorded), `${BackupRetentionTests.HEADER}${unrecorded}`);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, [made], BackupRetentionTests.MOMENT, output, new Set<string>());

    Assert.areEqual(BackupRetentionTests.list([".backup-guard"], kept), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsTheNewestRecordedBackupOverNewerOnesThatChangedOrWereNeverRecorded(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const recorded = "desktop-before-update-20261001T080910Z.sqlite";
    const truncated = "desktop-before-update-20261003T080910Z.sqlite";
    for (const name of [recorded, truncated])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    await writeFile(path.join(folder.path, truncated), BackupRetentionTests.HEADER);
    const directory = "desktop-before-update-20261004T080910Z.sqlite";
    await mkdir(path.join(folder.path, directory));
    const unrecorded = "desktop-before-update-20261002T080910Z.sqlite";
    const older = "desktop-before-update-20260930T080910Z.sqlite";
    for (const name of [unrecorded, older])
      await writeFile(path.join(folder.path, name), `${BackupRetentionTests.HEADER}${name}`);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());

    Assert.areEqual(BackupRetentionTests.list([".backup-guard", directory, unrecorded], [recorded, truncated]), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async removesNothingOfAKindWithoutARecordedBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const unrecorded = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite"];
    for (const name of unrecorded)
      await writeFile(path.join(folder.path, name), `${BackupRetentionTests.HEADER}${name}`);
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());

    Assert.areEqual([".backup-guard", ...unrecorded].sort().join(","), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async removesTheFilesLeftOfABackupItRemovedOnlyInPartAtTheNextStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const old = "desktop-before-update-20261001T080910Z.sqlite";
    const newest = "desktop-before-update-20261002T080910Z.sqlite";
    for (const name of [old, newest])
      await BackupRetentionTests.writeBackupAsync(folder.path, name);
    const sides = [`${old}-wal`, `${old}-journal`];
    const foreign = "notes.sqlite-wal";
    for (const name of [...sides, foreign])
      await writeFile(path.join(folder.path, name), name);
    const first = new TextOutputFixture();
    await BackupRetentionTests.failingRemovalAsync(path.join(folder.path, `${old}-wal`),
      () => BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, first, new Set<string>()));
    const left = (await readdir(folder.path)).sort().join(",");
    const second = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, second, new Set<string>());

    Assert.areEqual(BackupRetentionTests.list([".backup-guard", foreign, ...sides, `${old}-record`], [newest]), left);
    const said = `The runtime could not remove the older backup ${path.join(folder.path, old)}, so what it could not remove stays: `;
    Assert.isTrue(first.text.startsWith(said), first.text);
    Assert.areEqual(BackupRetentionTests.list([".backup-guard", foreign], [newest]), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, second.text);
  }

  @TestMethod
  public async doesNothingWithoutABackupsFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = path.join(folder.path, "backups");
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(missing, [], BackupRetentionTests.MOMENT, output, new Set<string>());

    Assert.isFalse(existsSync(missing));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsEveryBackupAndSaysSoWhenItCannotHoldTheFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite"];
    for (const name of older)
      await writeFile(path.join(folder.path, name), name);
    await writeFile(path.join(folder.path, ".backup-guard"), "This is plain text, not a SQLite database, and it is long enough to have a header.");
    const output = new TextOutputFixture();

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());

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

    await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());

    Assert.isTrue(guard.isHeld);
    Assert.areEqual(BackupRetentionTests.list([".backup-guard"], older), (await readdir(folder.path)).sort().join(","));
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
      await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());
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
    const output = new TextOutputFixture();

    await BackupRetentionTests.failingRemovalAsync(path.join(folder.path, stuck),
      () => BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>()));

    await BackupRetentionTests.assertStuckKeptAsync(folder.path, stuck, output);
  }

  @TestMethod
  public async retriesRemovalWhenThePreviousBackupIsMomentarilyBusy(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const stuck = await BackupRetentionTests.writeStuckAsync(folder.path);
    const output = new TextOutputFixture();

    await BackupRetentionTests.failingRemovalAsync(path.join(folder.path, stuck),
      () => BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>()), 1);

    Assert.areEqual(BackupRetentionTests.list([".backup-guard"], [BackupRetentionTests.NEWEST]), (await readdir(folder.path)).sort().join(","));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  @TestData("a newer one replaces")
  @TestData("the person lets go")
  @TestData("had its seven days")
  public async keepsABackupThatARestoreProtectsWhileItsDeletionIsTriedAgain(which: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const stuck = await BackupRetentionTests.writeStuckAsync(folder.path);
    const file = path.join(folder.path, stuck);
    const output = new TextOutputFixture();

    await BackupRetentionTests.failingRemovalAsync(file, async () => {
      if (which === "a newer one replaces")
        await BackupRetention.trimAsync(folder.path, [], BackupRetentionTests.MOMENT, output, new Set<string>());
      else if (which === "had its seven days")
        await BackupRetention.removeUnneededAsync(file, 7, output);
      else
        await BackupRetention.removeDailyAsync(file, output);
    }, 1, () => writeFileSync(`${file}-restored`, "20261019T110000Z\n"));

    Assert.areEqual(`${BackupRetentionTests.HEADER}${stuck}`, await readFile(file, "utf8"), which);
    Assert.isTrue(existsSync(`${file}-record`) && existsSync(`${file}-restored`));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async keepsACopyNoLongerNeededThatItCannotRemove(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const copy = "desktop-before-migration-2-20261001T080910Z.sqlite";
    await BackupRetentionTests.writeBackupAsync(folder.path, copy);
    const output = new TextOutputFixture();

    await BackupRetentionTests.failingRemovalAsync(path.join(folder.path, copy), () => BackupRetention.removeUnneededAsync(path.join(folder.path, copy), 7, output));

    Assert.areEqual(BackupRetentionTests.list([".backup-guard"], [copy]), (await readdir(folder.path)).sort().join(","));
    const said = `The runtime could not remove the older backup ${path.join(folder.path, copy)}, so what it could not remove stays: `;
    Assert.isTrue(output.text.startsWith(said) && !output.text.includes("The runtime removed"), output.text);
  }

  private static async writeStuckAsync(folder: string): Promise<string> {
    const stuck = "desktop-before-update-20261001T080910Z.sqlite";
    for (const name of [stuck, BackupRetentionTests.NEWEST])
      await BackupRetentionTests.writeBackupAsync(folder, name);
    for (const name of [`${stuck}-wal`, `${stuck}-journal`])
      await writeFile(path.join(folder, name), name);
    (await BackupGuard.holdAsync(folder)).release();
    return stuck;
  }

  private static async assertStuckKeptAsync(folder: string, stuck: string, output: TextOutputFixture): Promise<void> {
    const kept = BackupRetentionTests.list([".backup-guard", `${stuck}-wal`, `${stuck}-journal`], [stuck, BackupRetentionTests.NEWEST]);
    Assert.areEqual(kept, (await readdir(folder)).sort().join(","));
    const said = `The runtime could not remove the older backup ${path.join(folder, stuck)}, so what it could not remove stays: `;
    Assert.isTrue(output.text.startsWith(said), output.text);
  }

  private static async failingRemovalAsync(file: string, action: () => Promise<void>, failures: number = Number.POSITIVE_INFINITY,
    onFailure: () => void = () => undefined): Promise<void> {
    const rm = fs.promises.rm;
    const removal = mock.method(fs.promises, "rm", (target: fs.PathLike, options?: fs.RmOptions): Promise<void> => {
      if (String(target) !== file || failures-- <= 0)
        return rm(target, options);
      onFailure();
      return Promise.reject(Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${file}'`), { code: "EBUSY" }));
    });
    syncBuiltinESMExports();
    try {
      await action();
    }
    finally {
      removal.mock.restore();
      syncBuiltinESMExports();
    }
  }

  private static async writeBackupAsync(folder: string, name: string): Promise<void> {
    const file = path.join(folder, name);
    await writeFile(file, `${BackupRetentionTests.HEADER}${name}`);
    await BackupRecord.writeAsync(file, new TextOutputFixture());
  }

  private static list(others: readonly string[], recorded: readonly string[]): string {
    return [...others, ...recorded, ...recorded.map(t => `${t}-record`)].sort().join(",");
  }
}
