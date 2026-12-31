/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import type { DailyBackupStatus } from "@noldova/desktop.runtime";

import { Resources } from "../../../src/resources.js";
import { BackupChecks } from "../../../src/services/database/backup-checks.js";
import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { DailySeries } from "../../../src/services/database/daily-series.js";
import type { ModuleDailyBackup } from "../../../src/services/database/module-daily-backup.js";
import { OneStepFile } from "../../../src/services/files/one-step-file.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { BackupRepairFixture } from "../../fixtures/backup-repair.fixture.js";
import { DailyRunFixture } from "../../fixtures/daily-run.fixture.js";
import { FailingReadsFixture } from "../../fixtures/failing-reads.fixture.js";
import { FolderSpaceFixture } from "../../fixtures/folder-space.fixture.js";
import { QuickBackupCheckFixture } from "../../fixtures/quick-backup-check.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class DailyJudgementTests {
  private static readonly KEPT: string = "Some saved data is missing, so an older backup that has it is kept.";
  private static readonly NOT_COMPARED: string = "The last backup couldn't be compared with an older one, so both are kept.";
  private static readonly SOON: Date = new Date("2026-10-02T07:00:00Z");
  private static readonly SCRIPT: string = [
    "const { DatabaseSync } = require('node:sqlite');",
    "const [copy, older] = process.argv.slice(1).map(t => new DatabaseSync(t, { readOnly: true }).prepare('SELECT name FROM items').all().map(u => u.name));",
    "process.stdout.write(older.filter(t => !copy.includes(t)).join('\\n'));"
  ].join("\n");

  @TestMethod
  public async holdsAnOlderBackupUntilALaterOneHasEverythingItHasInProcessesOfTheirOwn(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,lost");
    const asked: string[] = [];
    run.repair = new BackupRepairFixture(DailyJudgementTests.SCRIPT, (backup, missing) => {
      asked.push(`${path.basename(backup)} ${missing}`);
      run.change(missing, []);
      return Promise.resolve();
    });
    const starting = mock.method(run.checker, "startAsync", settings.processes.startAsync.bind(settings.processes));

    const first = await run.runAsync("20261002");
    const early = await run.listAsync();
    const second = await run.runAsync("20261003");
    starting.mock.restore();

    Assert.areEqual(`${path.basename(run.locate("20261001"))} lost`, asked.join());
    Assert.areEqual("20261001,20261002", early);
    Assert.areEqual(DailyJudgementTests.KEPT, first.problem);
    Assert.areEqual("2026-10-01T08:00:00.000Z", first.held.map(t => t.madeAt).join());
    Assert.areEqual("20261003", await run.listAsync());
    Assert.areEqual(`null,0,null`, [String(second.problem), second.held.length, String(second.stoppedSince)].join());
    Assert.areEqual(`The older daily backup ${run.locate("20261001")} stays, because it has data the database lacks.\n`, run.output.text);
    Assert.isFalse((await readdir(run.directory.backupsFolder)).some(t => t.includes("20261001")));
  }

  @TestMethod
  public async keepsABackupFromBeforeAMigrationUntilTheScriptReadsBothSchemas(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,lost");
    DailyJudgementTests.migrate(run);
    const asked: string[] = [];
    const repairAsync = (_backup: string, missing: string): Promise<void> => {
      asked.push(missing);
      run.change(missing, []);
      return Promise.resolve();
    };
    const starting = mock.method(run.checker, "startAsync", settings.processes.startAsync.bind(settings.processes));

    run.repair = new BackupRepairFixture(DailyJudgementTests.SCRIPT.replace("SELECT name FROM", "SELECT name, note FROM"), repairAsync);
    const first = await run.runAsync("20261002");
    const kept = await run.listAsync();
    const isAsked = asked.length > 0;
    run.repair = new BackupRepairFixture(DailyJudgementTests.SCRIPT, repairAsync);
    const second = await run.runAsync("20261003");
    const third = await run.runAsync("20261004");
    starting.mock.restore();

    Assert.areEqual("20261001,20261002", kept);
    Assert.areEqual("null This older backup couldn't be compared with the newest one.", first.held.map(t => `${String(t.id)} ${String(t.problem)}`).join());
    Assert.isFalse(isAsked);
    Assert.areEqual("lost", asked.join());
    Assert.areEqual("false null", second.held.map(t => `${String(Object.isNull(t.id))} ${String(t.problem)}`).join());
    Assert.areEqual("0 20261004", `${third.held.length} ${await run.listAsync()}`);
  }

  @TestMethod
  public async checksAnOlderBackupBeforeItBelievesThatNothingIsMissing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a", true);
    const steps: string[] = [];
    run.checker.onStart = (what, file) => {
      steps.push(`${what} ${file === run.locate("20261001") ? "older" : "copy"}`);
      return what === "compare" ? String.empty : null;
    };

    const status = await run.runAsync("20261002");

    Assert.areEqual("check copy,check older", steps.join());
    Assert.areEqual("20261001,20261002", await run.listAsync());
    Assert.areEqual(DailyJudgementTests.NOT_COMPARED, status.problem);
    const file = run.locate("20261001");
    Assert.isTrue(run.output.text.startsWith(`The older daily backup ${file} is damaged, so it stays and is not used for a repair: `), run.output.text);
    Assert.areEqual(`null This older backup is damaged. ${file}`, status.held.map(t => `${String(t.id)} ${String(t.problem)} ${t.file}`).join());
  }

  @TestMethod
  public async showsABackupEachDayUntilEverythingIsBackWhateverTheRepairDid(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x,y,z");
    const back = ["x", String.empty, "y", "z"];
    const asked: string[] = [];
    run.repair = QuickBackupCheckFixture.createRepair((_backup, missing) => {
      asked.push(missing.replaceAll("\n", "+"));
      run.change(String(back.shift()), []);
      return Promise.resolve();
    });
    const shown: number[] = [];

    for (const day of ["20261002", "20261003", "20261004", "20261005", "20261006"])
      shown.push((await run.runAsync(day)).held.length);

    Assert.areEqual("1,1,1,1,0", shown.join());
    Assert.areEqual("x+y+z,y+z,y+z,z", asked.join());
    Assert.areEqual("20261006", await run.listAsync());
  }

  @TestMethod
  public async makesNoFourthHeldBackupSaysSinceWhenAndGoesOnOnceARepairWorked(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await DailyJudgementTests.holdThreeAsync(run);
    await run.writeAsync("20261001", "a,new");
    const before = await run.listAsync();
    const asked: string[] = [];
    run.repair = QuickBackupCheckFixture.createRepair((_backup, missing) => {
      asked.push(missing);
      return Promise.resolve();
    });
    const due: boolean[] = [];
    const first = await run.useAsync(new Date("2026-10-02T08:00:00Z"), async entry => {
      const status = await entry.readStatusAsync();
      due.push(await entry.isDueAsync(new Date("2026-10-02T10:00:00Z")));
      const file = run.locate("20260928");
      await rename(file, `${file}.moved`);
      due.push(await entry.isDueAsync(new Date("2026-10-02T10:00:00Z")));
      await rename(`${file}.moved`, file);
      return status;
    });
    const second = await run.runAsync("20261003");
    const during = await run.listAsync();
    run.change("lost0,new", []);
    const third = await run.runAsync("20261004");

    Assert.areEqual("20260928,20260929,20260930,20261001", before);
    Assert.areEqual(before, during);
    for (const status of [first, second])
      Assert.areEqual(`3 older backups are kept, so no new one is made.|2026-10-01T08:00:00.000Z|3|${run.locate("20261001")}`,
        [status.problem, status.stoppedSince, status.held.length, status.file].join("|"));
    Assert.areEqual("lost0,lost1,lost2,new,lost0,lost1,lost2,new,lost1,lost2", asked.join());
    Assert.areEqual("false,true", due.join());
    Assert.areEqual("20260929,20260930,20261004", await run.listAsync());
    Assert.areEqual(`${DailyJudgementTests.KEPT}|null|2`, [third.problem, String(third.stoppedSince), third.held.length].join("|"));
  }

  @TestMethod
  @TestData("the newest passes its check", false, "2026-10-01T08:00:00.000Z 2026-10-01T08:00:00.000Z 3")
  @TestData("none passes its check", true, "null 2026-10-01T08:00:00.000Z 4")
  public async tellsSinceWhenNoBackupIsMadeAlsoWithoutARecordThatFits(name: string, isDamaged: boolean, expected: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    for (const [i, day] of ["20260928", "20260929", "20260930", "20261001"].entries()) {
      await run.writeAsync(day, `a,lost${i}`, isDamaged);
      await rm(`${run.locate(day)}-record`);
    }

    const status = await run.runAsync("20261002");

    Assert.areEqual(expected, [String(status.madeAt), String(status.stoppedSince), status.held.length].join(" "), name);
    Assert.areEqual("20260928,20260929,20260930,20261001", await run.listAsync());
  }

  @TestMethod
  public async holdsABackupThatOnlyTheCopyItThrowsAwayCovers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a,b");
    await DailyJudgementTests.holdThreeAsync(run);
    await run.writeAsync("20261001", "a,b");
    await run.writeAsync("20261002", "a,new");

    const status = await run.runAsync("20261003");
    await BackupRetention.trimAsync(run.directory.backupsFolder, [], new Date("2026-10-03T09:00:00Z"), run.output, new Set(["notes"]));

    Assert.areEqual("20260928,20260929,20260930,20261001,20261002", await run.listAsync());
    Assert.areEqual(`${run.locate("20261002")}|4`, [status.file, status.held.length].join("|"));
  }

  @TestMethod
  public async replacesTheLastBackupWhileThreeAreHeldWhenItLacksNothingOfIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await DailyJudgementTests.holdThreeAsync(run);
    await run.writeAsync("20261001", "a");

    const status = await run.runAsync("20261002");

    Assert.areEqual("20260928,20260929,20260930,20261002", await run.listAsync());
    Assert.areEqual(`3|null|${DailyJudgementTests.KEPT}`, [status.held.length, String(status.stoppedSince), status.problem].join("|"));
  }

  @TestMethod
  public async countsNoBackupThatOnlyARestoreKeeps(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await DailyJudgementTests.holdThreeAsync(run);
    await run.writeAsync("20261001", "a");
    await run.protectAsync(run.locate("20261001"));

    const status = await run.runAsync("20261002");

    Assert.areEqual("3|null", [status.held.length, String(status.stoppedSince)].join("|"));
    Assert.areEqual("20260928,20260929,20260930,20261001,20261002", await run.listAsync());
  }

  @TestMethod
  public async makesThreeMoreBackupsWithoutAComparisonAndGoesOnOnceThereIsOneAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.runAsync("20261001");
    run.repair = null;
    const made: string[] = [];

    for (const day of ["20261002", "20261003", "20261004", "20261005"])
      made.push(`${String((await run.runAsync(day)).stoppedSince)} ${run.listFiles().length}`);
    const status = await run.runAsync("20261005");
    run.repair = QuickBackupCheckFixture.createRepair();
    const again = await run.runAsync("20261006");

    Assert.areEqual("null 2,null 3,null 4,2026-10-04T08:00:00.000Z 4", made.join());
    Assert.areEqual("This older backup couldn't be compared with the newest one.", [...new Set(status.held.map(t => t.problem))].join());
    Assert.areEqual("20261006|0", [await run.listAsync(), again.held.length].join("|"));
  }

  @TestMethod
  public async simplyReplacesABackupOnlyWhileNoneOfTheModuleIsProtected(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20260930", "a,x", false, false);
    await run.writeAsync("20261001", "a,x", false, false);
    run.repair = null;
    const names: string[] = [];

    await run.withEntryAsync(() => Promise.resolve());
    names.push(run.listFiles().join());
    await run.runAsync("20261002");
    names.push(run.listFiles().join());
    run.repair = QuickBackupCheckFixture.createRepair();
    run.change("x", ["a"]);
    await run.runAsync("20261003");
    names.push(run.listFiles().join());
    run.repair = null;
    await run.runAsync("20261004");
    names.push(run.listFiles().join());

    const stamps = ["1002", "1003", "1004"].map(t => `2026${t}T080000Z.sqlite`);
    Assert.areEqual([
      "notes-daily-2-unprotected-20261001T080000Z.sqlite",
      `notes-daily-3-unprotected-${String(stamps[0])}`,
      `notes-daily-3-unprotected-${String(stamps[0])},notes-daily-4-${String(stamps[1])}`,
      `notes-daily-3-unprotected-${String(stamps[0])},notes-daily-4-${String(stamps[1])},notes-daily-5-${String(stamps[2])}`
    ].join("|"), names.join("|"));
  }

  @TestMethod
  @TestData("sound", "20261001,20261002")
  @TestData("damaged", "20260928,20261001,20261002")
  @TestData("gone meanwhile", "20260928,20261002")
  public async holdsOneBackupForALossWhileTheOtherOneIs(how: string, left: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20260928", "a,x,y", how === "damaged");
    await run.writeAsync("20261001", "a,y,x");
    run.checker.beforeStartAsync = async () => {
      if (how === "gone meanwhile" && run.checker.started.length === 1)
        await rm(run.locate("20261001"));
    };

    const status = await run.runAsync("20261002");

    Assert.areEqual(left, await run.listAsync(), how);
    Assert.areEqual(how === "damaged" ? 2 : 1, status.held.length);
  }

  @TestMethod
  @TestData("the same", String.empty, String.empty, true)
  @TestData("smaller", "y", String.empty, false)
  @TestData("grown", String.empty, "a", false)
  @TestData("another", "x", "a", false)
  @TestData("unknown", "fail", String.empty, false)
  public async letsABackupGoForTheLossThatWasShownWhenItIsNow(what: string, back: string, removed: string, isExpected: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x,y");
    const shown = await run.runAsync("20261002");
    if (back === "fail")
      run.checker.onStart = t => t === "compare" ? "fail" : null;
    else
      run.change(back, [removed]);
    const later = await run.runAsync("20261003");

    const isGone = await DailyJudgementTests.letGoAsync(run, shown);
    const left = await run.listAsync();
    run.checker.onStart = () => null;
    const isGoneNow = await DailyJudgementTests.letGoAsync(run, back === "fail" ? shown : later);

    Assert.areEqual(isExpected, isGone, what);
    Assert.areEqual(isExpected, !left.includes("20261001"), what);
    Assert.isTrue(isGoneNow);
    Assert.isFalse((await run.listAsync()).includes("20261001"));
    Assert.isFalse((await readdir(run.directory.backupsFolder)).some(t => t.endsWith("-let-go")));
  }

  @TestMethod
  @TestData("the backup is written to", false)
  @TestData("the folder is gone", true)
  public async looksAgainInTheMomentABackupIsLetGoWhen(what: string, isExpected: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    const shown = await run.runAsync("20261002");

    const isGone = await run.withEntryAsync(async entry => {
      if (isExpected)
        await rm(run.directory.backupsFolder, { recursive: true });
      else
        await run.writeAsync("20261001", "y");
      return entry.letGoAsync(shown.held.map(t => String(t.id)));
    });

    Assert.areEqual(isExpected, isGone, what);
    if (!isExpected)
      Assert.areEqual("20261001,20261002", await run.listAsync());
  }

  @TestMethod
  public async stopsReadingTheFolderWithoutAWordOnceItIsTurnedOff(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a");
    await run.writeAsync("20261002", "a");
    run.onStarted = (_daily, entry) => {
      run.checker.beforeStartAsync = () => {
        entry.turn(false);
        return Promise.resolve();
      };
    };

    await run.withEntryAsync(t => t.readStatusAsync());

    Assert.areEqual("20261001,20261002", await run.listAsync());
    Assert.isFalse(run.checker.started.includes("compare"));
    Assert.areEqual(String.empty, run.output.text);
  }

  @TestMethod
  public async letsTwoGoAtTheSameTimeAndLeavesTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await DailyJudgementTests.holdThreeAsync(run);
    await run.writeAsync("20261001", "a");
    const status = await run.runAsync("20261002");
    let changes = 0;

    const results = await run.withEntryAsync(entry => {
      entry.onChanged(() => changes++);
      return Promise.all(status.held.slice(0, 2).map(t => entry.letGoAsync([String(t.id)])));
    });

    Assert.areEqual("true,true", results.join());
    Assert.areEqual(2, changes);
    Assert.areEqual("20260930,20261002", await run.listAsync());
  }

  @TestMethod
  @TestData("its content changed", "20261001,20261002")
  @TestData("nothing changed", "20261002")
  @TestData("a restore protects it", "20261001,20261002")
  public async finishesLettingGoAfterACrashWhen(what: string, left: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    const shown = await run.runAsync("20261002");
    await writeFile(`${run.locate("20261001")}-let-go`, `${String(shown.held[0]?.id)}\n`);
    if (what === "its content changed")
      await run.writeAsync("20261001", "a,x,y");
    if (what === "a restore protects it")
      await run.protectAsync(run.locate("20261001"));

    await run.runAsync("20261002");
    const files = await run.listAsync();
    const next = await run.runAsync("20261003");

    Assert.areEqual(left, files, what);
    Assert.areEqual(what === "its content changed" ? 1 : 0, next.held.length);
  }

  @TestMethod
  public async asksForNoRepairFromABackupThatWasLetGo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    await run.protectAsync(run.locate("20261001"));
    let asked = 0;
    run.repair = QuickBackupCheckFixture.createRepair(() => {
      asked++;
      return Promise.resolve();
    });
    const shown = await run.runAsync("20261002");
    const isGone = await DailyJudgementTests.letGoAsync(run, shown);

    const same = await run.runAsync("20261003");
    run.change(String.empty, ["a"]);
    const grown = await run.runAsync("20261004");

    Assert.isTrue(isGone);
    Assert.areEqual("0,1", [same.held.length, grown.held.length].join());
    Assert.areEqual(2, asked);
    Assert.isTrue(existsSync(run.locate("20261001")));
  }

  @TestMethod
  @TestData("the drive is full")
  @TestData("the new copy fails its check")
  public async judgesNothingInATryWhen(what: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20260930", "a");
    await run.writeAsync("20261001", "a");
    run.checker.onStart = t => t === "check" ? "row 1 missing" : null;
    using _space = new FolderSpaceFixture(() => what === "the drive is full" ? 0 : 1e15);
    const seen: string[] = [];
    run.onStarted = (_daily, entry) => entry.onChanged(() => seen.push(`${run.listFiles().length} ${run.checker.started.join()}`));

    await run.runAsync("20261002");

    Assert.areEqual(what === "the drive is full" ? "2 " : "2 check", seen[0]);
    Assert.areEqual("20260930,20261001", await run.listAsync());
    Assert.areEqual(what === "the drive is full" ? 0 : 1, run.damaged.length);
  }

  @TestMethod
  public async removesACopyACrashLeftOnlyWhenItsNameProvesThatItIsOurs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    const theirs = ["notes-daily-20261001.sqlite.tmp", "notes-daily-20260230T080000Z.sqlite.tmp", "notes_daily-20261001T080000Z.sqlite.tmp", "copy.tmp"];
    for (const name of [...theirs, "notes-daily-20261001T080000Z.sqlite.tmp", "notes-daily-20261001T080000Z.sqlite.tmp-journal"])
      await writeFile(path.join(run.directory.backupsFolder, name), name);

    await run.runAsync("20261002");

    Assert.areEqual([...theirs].sort().join(), (await readdir(run.directory.backupsFolder)).filter(t => t.includes(".tmp")).sort().join());
  }

  @TestMethod
  @TestData("null", null)
  @TestData("half", "1 2 3")
  public async keepsAHeldBackupWhoseRecordIs(_name: string, record: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    await run.runAsync("20261002");
    await rm(`${run.locate("20261001")}-record`);
    if (!Object.isNull(record))
      await writeFile(`${run.locate("20261001")}-record`, record);

    const status = await run.runAsync("20261003");

    Assert.areEqual("20261001,20261003", await run.listAsync());
    Assert.areEqual(1, status.held.length);
  }

  @TestMethod
  @TestData("check", "This older backup couldn't be read this time.")
  @TestData("digest", "This older backup couldn't be read this time.")
  @TestData("compare", "This older backup couldn't be compared with the newest one.")
  public async keepsABackupItCannotReadUntilItCan(step: string, problem: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a");
    run.checker.onStart = (what, file) => what === step && file === run.locate("20261001") ? "fail" : null;

    const status = await run.runAsync("20261002");
    const kept = await run.listAsync();
    run.checker.onStart = () => null;
    const again = await run.withEntryAsync(t => t.readStatusAsync());

    Assert.areEqual(DailyJudgementTests.NOT_COMPARED, status.problem);
    Assert.areEqual(`null ${problem}`, status.held.map(t => `${String(t.id)} ${String(t.problem)}`).join());
    Assert.areEqual("20261001,20261002", kept);
    Assert.areEqual("0 20261002", `${again.held.length} ${await run.listAsync()}`);
  }

  @TestMethod
  public async saysThatABackupItCannotDeleteIsStillThereAndTriesAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    const shown = await run.runAsync("20261002");
    const removing = mock.method(BackupRetention, "removeDailyAsync", () => Promise.resolve());

    const isGone = await DailyJudgementTests.letGoAsync(run, shown);
    removing.mock.restore();
    const left = await run.listAsync();
    const status = await run.withEntryAsync(t => t.readStatusAsync());

    Assert.isFalse(isGone);
    Assert.areEqual("20261001,20261002", left);
    Assert.areEqual("0 20261002", `${status.held.length} ${await run.listAsync()}`);
    Assert.isFalse((await readdir(run.directory.backupsFolder)).some(t => t.endsWith("-let-go")));
  }

  @TestMethod
  public async letsNothingGoWhileTheRuntimeHasNotReadItAndIgnoresWhatIsNoLongerThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    const entries: ModuleDailyBackup[] = [];
    const ids = (await run.runAsync("20261002", entries)).held.map(t => String(t.id));
    const early: (boolean | undefined)[] = [await entries[0]?.letGoAsync(ids)];
    run.onStarted = (_daily, entry) => {
      run.checker.beforeStartAsync = async () => {
        if (early.length === 1)
          early.push(await entry.letGoAsync(ids));
      };
    };

    const isUnknownGone = await run.withEntryAsync(t => t.letGoAsync(["0 1"]));

    Assert.areEqual("false,false,true", [...early, isUnknownGone].join());
    Assert.areEqual("20261001,20261002", await run.listAsync());
  }

  @TestMethod
  public async letsNothingGoWhileNoBackupIsHealthy(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    const shown = await run.runAsync("20261002");

    const isGone = await run.withEntryAsync(entry => {
      run.checker.onStart = t => t === "check" ? "fail" : null;
      return entry.letGoAsync(shown.held.map(t => String(t.id)));
    });

    Assert.isFalse(isGone);
    Assert.areEqual("20261001,20261002", await run.listAsync());
  }

  @TestMethod
  public async stopsReadingTheFolderForACopyThatHasBecomeDue(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    await run.runAsync("20261002");
    const steps: string[] = [];
    run.onStarted = daily => {
      run.checker.beforeStartAsync = () => {
        if (steps.push("read") !== 1)
          return Promise.resolve();
        run.moment = new Date("2026-10-03T08:00:00Z");
        daily.judge();
        return Promise.resolve();
      };
    };

    const status = await run.withEntryAsync(t => t.readStatusAsync());

    Assert.areEqual("20261001,20261003", await run.listAsync());
    Assert.areEqual(1, status.held.length);
    Assert.areEqual(String.empty, run.output.text.split("\n").filter(t => t.includes("could not")).join());
  }

  @TestMethod
  public async readsTheFolderOnlyOnceTheAppIsIdleAndWritesDownWhyItCouldNot(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    await run.writeAsync("20261002", "a");
    run.isIdle = false;
    const counts: number[] = [];

    const busy = await run.withEntryAsync(t => t.readStatusAsync());
    counts.push(run.checker.started.length);
    run.isIdle = true;
    const reading = mock.method(DailySeries, "readAsync", () => Promise.reject(new TypeError("Fixture could not list")));
    const failed = await run.withEntryAsync(t => t.readStatusAsync());
    reading.mock.restore();
    const status = await run.withEntryAsync(t => t.readStatusAsync());

    Assert.areEqual("0,0,1,0", [busy.held.length, failed.held.length, status.held.length, ...counts].join());
    const said = "The runtime could not look through the daily backups of notes, so all of them stay: TypeError: Fixture could not list\n";
    Assert.isTrue(run.output.text.startsWith(said), run.output.text);
  }

  @TestMethod
  public async leavesACoveredBackupWhileAnotherProcessUsesTheFolderAndLetsItGoTheNextDay(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a");
    const others: BackupGuard[] = [];
    const { runInTurnAsync } = BackupChecks.prototype;
    let turns = 0;
    const turning = mock.method(BackupChecks.prototype, "runInTurnAsync", async function(this: BackupChecks, actionAsync: () => Promise<void>): Promise<void> {
      if (++turns === 2)
        others.push(await BackupGuard.holdAsync(run.directory.backupsFolder));
      await runInTurnAsync.call(this, actionAsync);
    });
    try {
      await run.runAsync("20261002");
    }
    finally {
      turning.mock.restore();
      for (const other of others)
        other.release();
    }
    const left = await run.listAsync();
    await run.runAsync("20261003");

    Assert.areEqual("20261001,20261002", left);
    Assert.areEqual("20261003", await run.listAsync());
  }

  @TestMethod
  @TestData("check", "turned off", "20261001")
  @TestData("compare", "the app quits", "20261001")
  @TestData("digest", "turned off", "20261001")
  @TestData("repair", "the app quits", "20261001,20261002")
  @TestData("failed repair", "turned off", "20261001,20261002")
  public async stopsAtOnceDuringThe(what: string, how: string, left: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    let stop = (): void => {};
    run.onStarted = (daily, entry, checks) => {
      stop = () => {
        if (how === "turned off")
          entry.turn(false);
        else {
          daily.end();
          void checks.endAsync();
        }
      };
    };
    run.checker.onStart = (step, file) => {
      if (step !== what || file.endsWith(".tmp"))
        return null;
      stop();
      return "fail";
    };
    run.repair = QuickBackupCheckFixture.createRepair(() => {
      stop();
      return what === "failed repair" ? Promise.reject(new Error("Fixture failed")) : Promise.resolve();
    });

    await run.runAsync("20261002");
    const files = await run.listAsync();
    run.onStarted = () => {};
    run.checker.onStart = () => null;
    run.repair = QuickBackupCheckFixture.createRepair();
    const next = await run.runAsync("20261003");

    Assert.areEqual(left, files, what);
    Assert.areEqual("20261001,20261003", await run.listAsync());
    Assert.areEqual(1, next.held.length);
    Assert.isFalse(run.output.text.includes("could not"), run.output.text);
  }

  @TestMethod
  public async writesDownNeitherWhatIsMissingNorWhyARepairFailedOnIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,private-value");
    run.repair = QuickBackupCheckFixture.createRepair((_backup, missing) => Promise.reject(new Error(`Fixture failed on ${missing}`)));

    const status = await run.runAsync("20261002");
    const { replaceAsync } = OneStepFile;
    const marks: string[] = [];
    const marking = mock.method(OneStepFile, "replaceAsync", (file: string, text: string): Promise<void> => {
      marks.push(text);
      return replaceAsync(file, text);
    });
    await DailyJudgementTests.letGoAsync(run, status);
    marking.mock.restore();

    Assert.isTrue(run.output.text.includes("could not bring back from the daily backup"), run.output.text);
    Assert.areEqual(1, marks.length);
    Assert.isFalse(`${run.output.text}${marks.join()}`.includes("private-value"));
  }

  @TestMethod
  public async replacesABackupNamedBeforeThereWereNumbersEachDayForAModuleWithoutAScript(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,lost");
    await rename(run.locate("20261001"), path.join(run.directory.backupsFolder, "notes-daily-20261001T080000Z.sqlite"));
    run.repair = null;
    const seen: string[] = [];

    for (const day of ["20261002", "20261003", "20261004", "20261005", "20261006"]) {
      const status = await run.runAsync(day);
      seen.push([run.listFiles().join(), status.held.length, String(status.problem), String(status.stoppedSince)].join(" "));
    }

    Assert.areEqual([2, 3, 4, 5, 6].map((t, index) => `notes-daily-${index + 1}-unprotected-2026100${t}T080000Z.sqlite 0 null null`).join("|"), seen.join("|"));
  }

  @TestMethod
  public async keepsANewerBackupThatCouldNotBeReadUntilTheNextOneForAModuleWithoutAScript(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a", false, false);
    await run.writeAsync("20261002", "a,b", false, false);
    await run.writeAsync("20261003", "a,b", false, false);
    run.repair = null;
    let failures = 0;
    run.checker.onStart = (what, file) => what === "check" && file === run.locate("20261003") && failures++ === 0 ? "fail" : null;

    const held = await run.withEntryAsync(async t => (await t.readStatusAsync()).held);
    const left = await run.listAsync();
    const next = await run.runAsync("20261004");

    Assert.areEqual(1, failures);
    Assert.areEqual("20261002,20261003", left);
    Assert.areEqual(`null ${run.locate("20261003")} ${Resources.heldNotRead}`, held.map(t => `${String(t.id)} ${t.file} ${String(t.problem)}`).join());
    Assert.areEqual("20261004 0", `${await run.listAsync()} ${next.held.length}`);
  }

  @TestMethod
  @TestData("cannot be read", true)
  @TestData("is missing", false)
  public async keepsTheLastCheckedBackupWhenTheRecordOfANewerOne(_name: string, isUnreadable: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyJudgementTests.recordOnlyTheOlderAsync(folder.path);
    const newer = run.locate("20261002");
    if (isUnreadable)
      await mkdir(`${newer}-record`);

    const status = await run.useAsync(DailyJudgementTests.SOON, t => t.readStatusAsync());

    Assert.areEqual("20261001,20261002", await run.listAsync());
    Assert.areEqual(run.locate("20261001"), status.file);
    Assert.areEqual(isUnreadable, run.output.text.includes(`could not read the record of the backup ${newer}, so it keeps that backup`), run.output.text);
  }

  @TestMethod
  public async leavesARestoreItsCheckedBackupWhicheverReadOfItsRecordFails(): Promise<void> {
    const offered: number[] = [];
    let logged = 0;
    for (let read = 1; read <= 8; read++) {
      await using folder = await TemporaryFolderFixture.createAsync();
      const run = await DailyJudgementTests.recordOnlyTheOlderAsync(folder.path);
      const older = run.locate("20261001");
      {
        using _reads = new FailingReadsFixture(`${older}-record`, [read]);
        await run.useAsync(DailyJudgementTests.SOON, () => Promise.resolve());
      }
      offered.push((await BackupRetention.listCheckedAsync(run.directory.backupsFolder, ["notes-daily-"])).length);
      if (run.output.text.includes(`could not read the record of the backup ${older}, so it keeps that backup`))
        logged++;
    }

    Assert.areEqual("1,1,1,1,1,1,1,1", offered.join());
    Assert.isTrue(logged > 0);
  }

  @TestMethod
  @TestData("check")
  @TestData("digest")
  public async leavesARestoreItsCheckedBackupWhenItCouldNotBeReadThisTime(step: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyJudgementTests.recordOnlyTheOlderAsync(folder.path);
    const older = run.locate("20261001");
    let failures = 0;
    run.checker.onStart = (what, file) => what === step && file === older && failures++ === 0 ? "fail" : null;

    const status = await run.useAsync(DailyJudgementTests.SOON, t => t.readStatusAsync());

    Assert.areEqual(1, failures);
    Assert.areEqual(older, status.file);
    Assert.areEqual("20261001,20261002", await run.listAsync());
  }

  @TestMethod
  public async neverWritesOverABackupOfTheSameSecond(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261002", "a,x");
    await rm(`${run.locate("20261002")}-record`);

    await run.runAsync("20261002");

    Assert.areEqual("notes-daily-1-20261002T080000Z.sqlite,notes-daily-2-20261002T080000Z.sqlite", run.listFiles().join());
    Assert.areEqual("a,x", QuickBackupCheckFixture.readNames(run.locate("20261002")).join());
  }

  private static async recordOnlyTheOlderAsync(root: string): Promise<DailyRunFixture> {
    const run = await DailyRunFixture.createAsync(root, "a");
    for (const day of ["20261001", "20261002"])
      await run.writeAsync(day, "a", false, false);
    run.repair = null;
    await rm(`${run.locate("20261002")}-record`);
    return run;
  }

  private static migrate(run: DailyRunFixture): void {
    const database = new DatabaseSync(run.directory.locateModuleDatabase("notes"));
    try {
      database.exec("ALTER TABLE items ADD COLUMN note TEXT");
    }
    finally {
      database.close();
    }
  }

  private static async holdThreeAsync(run: DailyRunFixture): Promise<void> {
    for (const [index, day] of ["20260928", "20260929", "20260930"].entries())
      await run.writeAsync(day, `a,lost${index}`);
  }

  private static letGoAsync(run: DailyRunFixture, shown: DailyBackupStatus): Promise<boolean> {
    return run.withEntryAsync(t => t.letGoAsync(shown.held.map(u => u.id).filter(u => !Object.isNull(u))));
  }
}
