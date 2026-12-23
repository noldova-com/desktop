/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import type { DailyBackupStatus } from "@noldova/desktop.runtime";

import { BackupChecks } from "../../../src/services/database/backup-checks.js";
import { BackupGuard } from "../../../src/services/database/backup-guard.js";
import { BackupHold } from "../../../src/services/database/backup-hold.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import type { ModuleDailyBackup } from "../../../src/services/database/module-daily-backup.js";
import { FilePresence } from "../../../src/services/files/file-presence.js";
import { OneStepFile } from "../../../src/services/files/one-step-file.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { DailyRunFixture } from "../../fixtures/daily-run.fixture.js";
import { FolderSpaceFixture } from "../../fixtures/folder-space.fixture.js";
import { QuickBackupCheckFixture } from "../../fixtures/quick-backup-check.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class DailyJudgementTests {
  private static readonly KEPT: string = "Some saved data is missing, so an older backup that has it is kept.";
  private static readonly NOT_COMPARED: string = "The last backup couldn't be compared with an older one, so both are kept.";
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
    run.repair = { script: DailyJudgementTests.SCRIPT, repairAsync: (backup, missing) => {
      asked.push(`${path.basename(backup)} ${missing}`);
      run.change(missing, []);
      return Promise.resolve();
    } };
    const starting = mock.method(run.checker, "startAsync", settings.processes.startAsync.bind(settings.processes));

    const first = await run.runAsync("20261002");
    const early = await run.listAsync();
    const second = await run.runAsync("20261003");
    starting.mock.restore();

    Assert.areEqual(`${DailyRunFixture.nameOf("20261001")} lost`, asked.join());
    Assert.areEqual("20261001,20261002", early);
    Assert.areEqual(DailyJudgementTests.KEPT, first.problem);
    Assert.areEqual("2026-10-01T08:00:00.000Z", first.held.map(t => t.madeAt).join());
    Assert.areEqual("20261003", await run.listAsync());
    Assert.areEqual(`null,0,null`, [String(second.problem), second.held.length, String(second.stoppedSince)].join());
    Assert.areEqual(`The older daily backup ${run.locate("20261001")} stays, because it has data the database lacks.\n`, run.output.text);
    Assert.isFalse((await readdir(run.directory.backupsFolder)).some(t => t.includes("20261001")));
  }

  @TestMethod
  public async neverDeletesANewerBackupThatGotTheNameOfOneLetGo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,first");
    const shown = await run.runAsync("20261002");
    const former = await readFile(`${run.locate("20261001")}-held`, "utf8");
    await letGoAsync(run, shown);
    await rm(run.locate("20261002"));
    await run.writeAsync("20261001", "a,second");
    await writeFile(`${run.locate("20261001")}-let-go`, `${former.split("\n").slice(0, 2).join(" ")}\n`);

    const status = await run.runAsync("20261002");

    Assert.areEqual("20261001,20261002", await run.listAsync());
    Assert.areEqual(1, status.held.length);
    Assert.areEqual("a,second", QuickBackupCheckFixture.readNames(run.locate("20261001")).join());
  }

  @TestMethod
  public async checksAnOlderBackupBeforeItBelievesThatNothingIsMissing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a", true);
    const steps: string[] = [];
    run.checker.onStart = (what, file) => {
      steps.push(`${what} ${path.basename(file).slice(12, 20)}`);
      return what === "compare" ? String.empty : null;
    };

    const status = await run.runAsync("20261002");

    Assert.areEqual("check 20261002,check 20261001,digest 20261001", steps.join());
    Assert.areEqual("20261001,20261002", await run.listAsync());
    Assert.areEqual(DailyJudgementTests.NOT_COMPARED, status.problem);
    Assert.isTrue(run.output.text.startsWith(`The older daily backup ${run.locate("20261001")} is damaged, so it stays and is not used for a repair: `), run.output.text);
    const said = run.output.text;
    run.checker.onStart = () => null;
    await run.runAsync("20261003");
    Assert.areEqual(said, run.output.text);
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
    await holdThreeAsync(run);
    await run.writeAsync("20261001", "a,new");
    const before = await run.listAsync();
    const asked: string[] = [];
    run.repair = QuickBackupCheckFixture.createRepair((_backup, missing) => {
      asked.push(missing);
      return Promise.resolve();
    });
    const entries: ModuleDailyBackup[] = [];
    const first = await run.runAsync("20261002", entries);
    const isDue = await entries[0]?.isDueAsync(new Date("2026-10-02T10:00:00Z"));
    const second = await run.runAsync("20261003");
    const during = await run.listAsync();
    run.change("lost0,new", []);
    const third = await run.runAsync("20261004");

    Assert.areEqual("20260928,20260929,20260930,20261001", before);
    Assert.areEqual(before, during);
    for (const status of [first, second])
      Assert.areEqual(`3 older backups are kept, so no new one is made.|2026-10-01T08:00:00.000Z|3|${run.locate("20261001")}`,
        [status.problem, status.stoppedSince, status.held.length, status.file].join("|"));
    Assert.isFalse(existsSync(`${run.locate("20261001")}-held`));
    Assert.areEqual("lost0,lost1,lost2,new,lost0,lost1,lost2,new,lost1,lost2", asked.join());
    Assert.areEqual("false", String(isDue));
    Assert.areEqual("20260929,20260930,20261004", await run.listAsync());
    Assert.areEqual(`${DailyJudgementTests.KEPT}|null|2`, [third.problem, String(third.stoppedSince), third.held.length].join("|"));
  }

  @TestMethod
  public async holdsABackupThatOnlyTheCopyItThrowsAwayCovers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a,b");
    await holdThreeAsync(run);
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
    await holdThreeAsync(run);
    await run.writeAsync("20261001", "a");

    const status = await run.runAsync("20261002");

    Assert.areEqual("20260928,20260929,20260930,20261002", await run.listAsync());
    Assert.areEqual(`3|null|${DailyJudgementTests.KEPT}`, [status.held.length, String(status.stoppedSince), status.problem].join("|"));
  }

  @TestMethod
  public async countsBackupsARestoreProtectsAndNamesHowManyThereAre(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await holdThreeAsync(run);
    for (const day of ["20260926", "20260927"]) {
      await run.writeAsync(day, `a,only${day}`);
      await run.protectAsync(day);
      await writeFile(`${run.locate(day)}-held`, String.empty);
    }
    await run.writeAsync("20261001", "a");

    const covered = await run.runAsync("20261002");
    run.change(String.empty, ["a"]);
    const full = await run.runAsync("20261003");

    Assert.areEqual(`5|null`, [covered.held.length, String(covered.stoppedSince)].join("|"));
    Assert.areEqual("5 older backups are kept, so no new one is made.", full.problem);
    Assert.areEqual("20260926,20260927,20260928,20260929,20260930,20261002", await run.listAsync());
  }

  @TestMethod
  @TestData("sound", "20260928,20261002")
  @TestData("damaged", "20260928,20261001,20261002")
  @TestData("gone meanwhile", "20261001,20261002")
  public async holdsOneBackupForALossWhileTheOtherOneIs(how: string, left: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20260928", "a,x,y", how === "damaged");
    await writeFile(`${run.locate("20260928")}-held`, String.empty);
    await run.writeAsync("20261001", "a,y,x");
    let hasGone = false;
    const { existsAsync } = FilePresence;
    const presence = mock.method(FilePresence, "existsAsync", async (file: string): Promise<boolean> => {
      if (how === "gone meanwhile" && !hasGone && file === run.locate("20260928") && run.checker.started.length > 5) {
        hasGone = true;
        for (const suffix of [String.empty, "-held", "-record"])
          await rm(`${file}${suffix}`);
      }
      return existsAsync(file);
    });

    const status = await run.runAsync("20261002");
    presence.mock.restore();

    Assert.areEqual(left, await run.listAsync(), how);
    Assert.areEqual(how === "damaged" ? 2 : 1, status.held.length);
  }

  @TestMethod
  @TestData("the same", String.empty, String.empty, true)
  @TestData("smaller", "y", String.empty, true)
  @TestData("grown", String.empty, "a", false)
  @TestData("another", "x,y", "a", false)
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

    const isGone = await letGoAsync(run, shown);
    const left = await run.listAsync();
    const isGoneNow = await letGoAsync(run, later);

    Assert.areEqual(isExpected, isGone, what);
    Assert.areEqual(isExpected, !left.includes("20261001"), what);
    Assert.isTrue(isGoneNow);
    Assert.isFalse((await run.listAsync()).includes("20261001"));
    Assert.isFalse((await readdir(run.directory.backupsFolder)).some(t => t.endsWith("-let-go")));
  }

  @TestMethod
  public async letsTwoGoAtTheSameTimeAndLeavesTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await holdThreeAsync(run);
    await run.writeAsync("20261001", "a");
    const status = await run.runAsync("20261002");
    let changes = 0;

    const results = await run.withEntryAsync(entry => {
      entry.onChanged(() => changes++);
      return Promise.all(status.held.slice(0, 2).map(t => entry.letGoAsync([t.id])));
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
      await run.protectAsync("20261001");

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
    await run.protectAsync("20261001");
    let asked = 0;
    run.repair = QuickBackupCheckFixture.createRepair(() => {
      asked++;
      return Promise.resolve();
    });
    const shown = await run.runAsync("20261002");
    const isGone = await letGoAsync(run, shown);

    const same = await run.runAsync("20261003");
    run.change(String.empty, ["a"]);
    const grown = await run.runAsync("20261004");

    Assert.isTrue(isGone);
    Assert.areEqual("0,2", [same.held.length, grown.held.length].join());
    Assert.areEqual(3, asked);
    Assert.isTrue(existsSync(run.locate("20261001")));
  }

  @TestMethod
  @TestData("the drive is full")
  @TestData("the new copy fails its check")
  public async judgesNothingOnADayWhen(what: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20260930", "a,x");
    await run.writeAsync("20261001", "a,y");
    await writeFile(`${run.locate("20260930")}-held`, "as it was");
    const before = (await readdir(run.directory.backupsFolder)).join();
    run.checker.onStart = t => t === "check" ? "row 1 missing" : null;
    using _space = new FolderSpaceFixture(() => what === "the drive is full" ? 0 : 1e15);

    await run.runAsync("20261002");

    Assert.areEqual(before, (await readdir(run.directory.backupsFolder)).filter(t => t !== ".backup-guard").join(), what);
    Assert.areEqual("as it was", await readFile(`${run.locate("20260930")}-held`, "utf8"));
    Assert.areEqual(what === "the drive is full" ? String.empty : "check", run.checker.started.join());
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
  @TestData("whole")
  @TestData("damaged")
  public async keepsAHeldBackupWhenTheModuleNoLongerComparesAndItsMarkIs(mark: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    await run.runAsync("20261002");
    const written = await readFile(`${run.locate("20261001")}-held`, "utf8");
    if (mark === "damaged")
      await writeFile(`${run.locate("20261001")}-held`, written.slice(0, 80));
    run.repair = null;

    const status = await run.runAsync("20261003");
    const kept = await readFile(`${run.locate("20261001")}-held`, "utf8");

    Assert.areEqual("20261001,20261003", await run.listAsync());
    Assert.areEqual(mark === "whole" ? DailyJudgementTests.KEPT : DailyJudgementTests.NOT_COMPARED, status.problem);
    Assert.areEqual(mark === "whole" ? written : `${String(written.split("\n")[0])}\nunknown\n`, kept);
    Assert.isTrue(await letGoAsync(run, status));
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
  public async letsABackupGoThatCannotBeReadWhole(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    run.checker.onStart = (what, file) => what === "digest" || (what === "check" && file === run.locate("20261001")) ? "fail" : null;

    const status = await run.runAsync("20261002");
    const isGone = await letGoAsync(run, status);

    Assert.areEqual(DailyJudgementTests.NOT_COMPARED, status.problem);
    Assert.isTrue(isGone);
    Assert.areEqual("20261002", await run.listAsync());
    Assert.isTrue(run.output.text.includes(`The daily backup ${run.locate("20261001")} could not be read whole: Fixture ended\n`), run.output.text);
  }

  @TestMethod
  public async saysThatABackupItCannotDeleteIsStillThereAndTriesAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await mkdir(run.locate("20261001"));
    await writeFile(`${run.locate("20261001")}-held`, String.empty);
    run.checker.onStart = t => t === "digest" ? "fail" : null;

    const status = await run.withEntryAsync(t => t.readStatusAsync());
    const isGone = await letGoAsync(run, status);

    Assert.areEqual(1, status.held.length);
    Assert.isFalse(isGone);
    Assert.isTrue(existsSync(`${run.locate("20261001")}-let-go`));
    Assert.areEqual(0, (await run.withEntryAsync(t => t.readStatusAsync())).held.length);
  }

  @TestMethod
  public async letsNothingGoBeforeTheRuntimeCanReadItAndIgnoresWhatIsNoLongerThere(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    const entries: ModuleDailyBackup[] = [];
    const status = await run.runAsync("20261002", entries);

    const isGone = await entries[0]?.letGoAsync(status.held.map(t => t.id));
    const isUnknownGone = await entries[0]?.letGoAsync(["0 1"]);

    Assert.areEqual("false,true", [isGone, isUnknownGone].join());
    Assert.areEqual("20261001,20261002", await run.listAsync());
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

    await run.runAsync("20261002");
    const mark = await readFile(`${run.locate("20261001")}-held`, "utf8");

    Assert.isTrue(run.output.text.includes("could not bring back from the daily backup"), run.output.text);
    Assert.isFalse(`${run.output.text}${mark}`.includes("private-value"));
  }

  @TestMethod
  public async leavesEverythingWhenItCannotProtectAHeldBackup(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20260930", "a");
    await run.writeAsync("20261001", "a,x");
    const { replaceAsync } = OneStepFile;
    const failing = mock.method(OneStepFile, "replaceAsync", (file: string, text: string): Promise<void> =>
      file.endsWith("-held") ? Promise.reject(new Error("The drive refused.")) : replaceAsync(file, text));

    const status = await run.runAsync("20261002");
    failing.mock.restore();

    Assert.areEqual("20260930,20261001", await run.listAsync());
    Assert.areEqual("The backup couldn't be made.", status.problem);
    Assert.areEqual(run.locate("20261001"), status.file);
  }

  @TestMethod
  public async neverWritesOverAHeldBackupOfTheSameSecond(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261002", "a,x");
    await writeFile(`${run.locate("20261002")}-held`, String.empty);
    await rm(`${run.locate("20261002")}-record`);

    await run.runAsync("20261002");

    Assert.areEqual("a,x", QuickBackupCheckFixture.readNames(run.locate("20261002")).join());
    Assert.isTrue(run.output.text.includes("A kept daily backup already has the name "), run.output.text);
  }

  @TestMethod
  public async leavesOutAHeldBackupThatGoesWhileItReads(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const run = await DailyRunFixture.createAsync(folder.path, "a");
    await run.writeAsync("20261001", "a,x");
    await writeFile(`${run.locate("20261001")}-held`, String.empty);
    const { unlessMissingAsync } = FilePresence;
    let reads = 0;
    const presence = mock.method(FilePresence, "unlessMissingAsync", (read: Promise<unknown>) => {
      reads++;
      return reads === 3 ? Promise.resolve(null) : unlessMissingAsync(read);
    });

    const holds = await BackupHold.listAsync(run.directory.backupsFolder, "notes-daily-");
    presence.mock.restore();

    Assert.areEqual(0, holds.length);
    Assert.areEqual(3, reads);
  }
}

async function holdThreeAsync(run: DailyRunFixture): Promise<void> {
  for (const [index, day] of ["20260928", "20260929", "20260930"].entries()) {
    await run.writeAsync(day, `a,lost${index}`);
    await writeFile(`${run.locate(day)}-held`, String.empty);
  }
}

function letGoAsync(run: DailyRunFixture, shown: DailyBackupStatus): Promise<boolean> {
  return run.withEntryAsync(t => t.letGoAsync(shown.held.map(u => u.id)));
}
