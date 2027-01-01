/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { type OwnedProcess, ProcessRequest } from "@noldova/desktop.runtime";

import type { IBackupCheck } from "../../../src/interfaces/i-backup-check.js";
import type { DamagedBackup } from "../../../src/models/damaged-backup.js";
import { BackupChecks } from "../../../src/services/database/backup-checks.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { BackupCheckStarterFixture } from "../../fixtures/backup-check-starter.fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { FailingReadsFixture } from "../../fixtures/failing-reads.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class BackupChecksTests {
  private static readonly MOMENT: Date = new Date("2026-10-19T12:00:00Z");
  private static readonly OLDER: string = "notes-before-migration-2-20261001T080910Z.sqlite";
  private static readonly NEWER: string = "notes-before-migration-2-20261002T080910Z.sqlite";

  @TestMethod
  public async recordsASoundBackupAndOnlyThenRemovesTheOlderOneOfItsSeries(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.OLDER);
    await rm(path.join(folder.path, `${BackupChecksTests.OLDER}-unchecked`));
    await BackupRecord.writeAsync(path.join(folder.path, BackupChecksTests.OLDER), settings.diagnostics);
    const seen: string[] = [];
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture((moduleId, request) => {
      seen.push(`${moduleId} ${String(existsSync(path.join(folder.path, BackupChecksTests.OLDER)))}`);
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, () => seen.push("damaged"), async () => {
      seen.push("trimmed");
    });

    checks.start();
    await checks.running;

    Assert.areEqual("desktop true,trimmed", seen.join());
    Assert.areEqual([".backup-guard", BackupChecksTests.NEWER, `${BackupChecksTests.NEWER}-record`].join(), (await readdir(folder.path)).sort().join());
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async checksTheNewestBackupFirstAndSkipsThoseItThenRemoves(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const other = "notes-before-migration-1-20260901T080910Z.sqlite";
    for (const name of [BackupChecksTests.OLDER, other, BackupChecksTests.NEWER])
      await BackupChecksTests.writeAsync(folder.path, name);
    const checked: string[] = [];
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture((moduleId, request) => {
      checked.push(path.basename(String(request.arguments.at(-1))));
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, () => undefined, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.areEqual([BackupChecksTests.NEWER, other].join(), checked.join());
    Assert.isFalse(existsSync(path.join(folder.path, BackupChecksTests.OLDER)));
  }

  @TestMethod
  public async takesATurnForTheRecordAndTheRemovalButNotForTheCheck(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const older = path.join(folder.path, BackupChecksTests.OLDER);
    const record = path.join(folder.path, `${BackupChecksTests.NEWER}-record`);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await writeFile(older, "unrecorded");
    const seen: string[] = [];
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture((moduleId, request) => {
      seen.push("check");
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, BackupChecksTests.failOnDamage, async () => {
      seen.push("trimmed");
    }, async action => {
      seen.push(`turn ${String(existsSync(record))} ${String(existsSync(older))}`);
      await action();
      seen.push(`done ${String(existsSync(record))} ${String(existsSync(older))}`);
    });

    checks.start();
    await checks.running;

    Assert.areEqual("check,turn false true,trimmed,done true false", seen.join());
  }

  @TestMethod
  public async keepsADamagedBackupAndNamesTheNewestCheckedOneUntilThePersonHasSeenIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const update = path.join(folder.path, "notes-before-update-20260901T080910Z.sqlite");
    for (const file of [update, path.join(folder.path, "notes-before-migration-1-20260801T080910Z.sqlite")]) {
      await writeFile(file, "checked");
      await BackupRecord.writeAsync(file, settings.diagnostics);
    }
    await writeFile(path.join(folder.path, BackupChecksTests.OLDER), "unrecorded");
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await CorruptDatabaseFixture.damageAsync(file);
    const damaged: DamagedBackup[] = [];
    const trimmed: string[] = [];
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, t => damaged.push(t), async () => {
      trimmed.push("trimmed");
    });

    checks.start();
    checks.start();
    await checks.running;

    Assert.areEqual(["notes", file, update].join(), damaged.map(t => [t.owner, t.file, t.checkedFile].join()).join(";"));
    Assert.areEqual(0, trimmed.length);
    Assert.isTrue(existsSync(file));
    Assert.isTrue(existsSync(`${file}-unreported`));
    Assert.isFalse(existsSync(`${file}-unchecked`));
    Assert.isFalse(existsSync(`${file}-record`));
    Assert.isTrue(settings.diagnostics.text.startsWith(`The backup ${file} is damaged, and so is the database it was cloned from: `), settings.diagnostics.text);
    Assert.isTrue(settings.diagnostics.text.endsWith(`. The last backup that passed its check is ${update}.\n`), settings.diagnostics.text);

    const logged = settings.diagnostics.text;
    const again: DamagedBackup[] = [];
    const next = new BackupChecks(folder.path, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, t => again.push(t), () => Promise.resolve());
    next.start();
    next.start();
    await next.running;
    next.settle("tasks");
    await next.settling;
    Assert.areEqual(["notes", file, update].join(), again.map(t => [t.owner, t.file, t.checkedFile].join()).join(";"));
    Assert.isTrue(existsSync(`${file}-unreported`));

    next.settle("notes");
    next.settle("notes");
    await next.settling;
    const last = new BackupChecks(folder.path, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());
    last.start();
    await last.running;
    Assert.isTrue(existsSync(`${file}-damaged`));
    Assert.isFalse(existsSync(`${file}-unreported`));
    Assert.areEqual(logged, settings.diagnostics.text);
  }

  @TestMethod
  public async keepsADamagedBackupNobodyHasSeenOverALaterOneThatPassesUntilAWindowHasShownIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.OLDER);
    const later = path.join(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.OLDER);
    await CorruptDatabaseFixture.damageAsync(file);
    const first = new BackupChecks(folder.path, settings.processes, settings.diagnostics, () => undefined, () => BackupChecksTests.trimAsync(folder.path, settings.diagnostics));
    first.start();
    await first.running;
    await first.endAsync();

    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    const second = new BackupChecks(folder.path, settings.processes, settings.diagnostics, () => undefined, () => BackupChecksTests.trimAsync(folder.path, settings.diagnostics));
    second.start();
    await second.running;
    await second.endAsync();

    const kept = [".backup-guard", BackupChecksTests.OLDER, `${BackupChecksTests.OLDER}-unreported`, BackupChecksTests.NEWER, `${BackupChecksTests.NEWER}-record`];
    Assert.areEqual(kept.join(), (await readdir(folder.path)).sort().join());
    const shown: DamagedBackup[] = [];
    const window = new BackupChecks(folder.path, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, t => shown.push(t), () => BackupChecksTests.trimAsync(folder.path, settings.diagnostics));
    window.start();
    await window.running;
    window.settle("notes");
    await window.endAsync();
    Assert.areEqual(["notes", file, later].join(), shown.map(t => [t.owner, t.file, t.checkedFile].join()).join(";"));
    Assert.isTrue(existsSync(`${file}-damaged`));

    await BackupChecksTests.trimAsync(folder.path, settings.diagnostics);

    Assert.areEqual([".backup-guard", BackupChecksTests.NEWER, `${BackupChecksTests.NEWER}-record`].join(), (await readdir(folder.path)).sort().join());
  }

  @TestMethod
  public async saysWhyItCouldNotNoteThatTheDamageWasSeen(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await writeFile(file, "damaged");
    await writeFile(`${file}-unreported`, String.empty);
    await mkdir(path.join(`${file}-damaged`, "kept"), { recursive: true });
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, () => undefined, () => Promise.resolve());

    checks.start();
    await checks.running;
    checks.settle("notes");
    await checks.endAsync();

    Assert.isTrue(existsSync(`${file}-unreported`));
    Assert.isTrue(settings.diagnostics.text.startsWith(`The runtime could not note that the damage of the backup ${file} was seen, so the next start reports it again: `), settings.diagnostics.text);
  }

  @TestMethod
  public async leavesADamagedBackupThatChangedDuringItsCheckForTheNextStart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await CorruptDatabaseFixture.damageAsync(file);
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(async (moduleId, request) => {
      await utimes(file, 1, 1);
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.areEqual([".backup-guard", BackupChecksTests.NEWER, `${BackupChecksTests.NEWER}-unchecked`].join(), (await readdir(folder.path)).sort().join());
    Assert.areEqual(`The backup ${file} changed during its check, so the next start checks it again.\n`, settings.diagnostics.text);
  }

  @TestMethod
  public async neverRecordsABackupThatReplacedTheCheckedOneNorRemovesTheOlderOne(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    const older = path.join(folder.path, BackupChecksTests.OLDER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await writeFile(older, "checked");
    await BackupRecord.writeAsync(older, settings.diagnostics);
    const write = BackupRecord.writeAsync;
    const replacing = mock.method(BackupRecord, "writeAsync", async (...values: Parameters<typeof BackupRecord.writeAsync>): Promise<void> => {
      await writeFile(path.join(folder.path, "replacement"), "never checked");
      await rename(path.join(folder.path, "replacement"), file);
      await write.apply(BackupRecord, values);
    });
    const trimmed: string[] = [];
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, async () => {
      trimmed.push("trimmed");
    });

    try {
      checks.start();
      await checks.running;
    }
    finally {
      replacing.mock.restore();
    }

    Assert.areEqual(1, replacing.mock.callCount());
    Assert.areEqual(0, trimmed.length);
    Assert.areEqual([".backup-guard", BackupChecksTests.OLDER, `${BackupChecksTests.OLDER}-record`, BackupChecksTests.NEWER, `${BackupChecksTests.NEWER}-unchecked`].join(),
      (await readdir(folder.path)).sort().join());
    Assert.areEqual(`The backup ${file} changed during its check, so the next start checks it again.\n`, settings.diagnostics.text);
  }

  @TestMethod
  public async reportsAFileThatIsNoDatabaseAsDamagedWithoutACheckedBackup(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await writeFile(file, "no database ".repeat(1_000));
    await writeFile(`${file}-unchecked`, String.empty);
    const damaged: DamagedBackup[] = [];
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, t => damaged.push(t), () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.areEqual(1, damaged.length);
    Assert.isNull(damaged[0]?.checkedFile);
    Assert.areEqual(`The backup ${file} is damaged, and so is the database it was cloned from: file is not a database. There is no older backup that passed its check.\n`,
      settings.diagnostics.text);
  }

  @TestMethod
  public async leavesABackupItCouldNotReadForTheNextStart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await mkdir(file);
    await writeFile(`${file}-unchecked`, String.empty);
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.isTrue(existsSync(`${file}-unchecked`));
    Assert.isTrue(settings.diagnostics.text.startsWith(`The check of the backup ${file} ended without a result, so the next start checks it again: `), settings.diagnostics.text);
    Assert.isTrue(/unable to open database file|disk I\/O error/u.test(settings.diagnostics.text), settings.diagnostics.text);
  }

  @TestMethod
  public async leavesABackupThatChangedDuringItsCheckForTheNextStart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(async (moduleId, request) => {
      await utimes(file, 1, 1);
      return settings.processes.startAsync(moduleId, request);
    }), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.isTrue(existsSync(`${file}-unchecked`));
    Assert.isFalse(existsSync(`${file}-record`));
    Assert.areEqual(`The backup ${file} changed during its check, so the next start checks it again.\n`, settings.diagnostics.text);
  }

  @TestMethod
  @TestData("at every try", true, "1 2 3")
  @TestData("once the check has passed", true, "2")
  @TestData("right after it was written", false, "3")
  public async leavesABackupWhoseRecordCannotBeReadAndChecksTheNext(_name: string, isRecorded: boolean, failing: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const other = "notes-before-migration-1-20260901T080910Z.sqlite";
    for (const name of [BackupChecksTests.NEWER, other])
      await BackupChecksTests.writeAsync(folder.path, name);
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    if (isRecorded)
      await BackupRecord.writeAsync(file, settings.diagnostics);
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    using reads = new FailingReadsFixture(`${file}-record`, failing.split(" ").map(Number));
    checks.start();
    await checks.running;

    Assert.isTrue(reads.failures > 0);
    const left = [String.empty, "-record", "-unchecked"].map(t => `${BackupChecksTests.NEWER}${t}`);
    Assert.areEqual([".backup-guard", other, `${other}-record`, ...left].join(), (await readdir(folder.path)).sort().join());
    Assert.isTrue(settings.diagnostics.text.includes(`could not read the record of the backup ${file}, so it keeps that backup`), settings.diagnostics.text);
  }

  @TestMethod
  public async checksTheNextBackupWhenAFolderTakesTheRecordsPlace(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const other = "notes-before-migration-1-20260901T080910Z.sqlite";
    for (const name of [BackupChecksTests.NEWER, other])
      await BackupChecksTests.writeAsync(folder.path, name);
    await mkdir(path.join(folder.path, `${BackupChecksTests.NEWER}-record`));
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.isTrue(existsSync(path.join(folder.path, `${BackupChecksTests.NEWER}-record`)));
    Assert.isTrue(existsSync(path.join(folder.path, `${BackupChecksTests.NEWER}-unchecked`)));
    Assert.isTrue(existsSync(path.join(folder.path, `${other}-record`)));
    Assert.isFalse(existsSync(path.join(folder.path, `${other}-unchecked`)));
  }

  @TestMethod
  public async onlyRemovesTheMarkerOfABackupWhoseRecordAlreadyMatches(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await BackupRecord.writeAsync(file, settings.diagnostics);
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.isFalse(existsSync(`${file}-unchecked`));
    Assert.isTrue(existsSync(`${file}-record`));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async keepsTheMarkerWhenTheRecordCannotBeWrittenAndRecordsTheBackupAtTheNextStart(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await writeFile(`${file}-record`, "of another file");
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.isTrue(existsSync(`${file}-unchecked`));
    Assert.isTrue(settings.diagnostics.text.startsWith(`The runtime could not record the verified backup ${file}`), settings.diagnostics.text);
    Assert.isFalse(existsSync(`${file}-record`));

    const next = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());
    next.start();
    await next.running;
    Assert.isFalse(existsSync(`${file}-unchecked`));
    Assert.isTrue(existsSync(`${file}-record`));
  }

  @TestMethod
  public async saysWhyItCouldNotStartACheckAndNeverRejects(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await checks.running;

    Assert.areEqual(`The runtime could not finish checking the backups in ${folder.path}, so the next start checks them again: Error: refused\n`, settings.diagnostics.text);
  }

  @TestMethod
  public async endsARunningCheckAtOnceAndStartsNoOther(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.OLDER);
    const started = Promise.withResolvers<OwnedProcess>();
    let count = 0;
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(async (moduleId, request) => {
      count++;
      const held = await settings.processes.startAsync(moduleId,
        new ProcessRequest(request.program, ["-e", "setInterval(() => undefined, 60000)"], request.workingFolder, request.environment, [], request.signal));
      started.resolve(held);
      return held;
    }), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    const held = await started.promise;
    await checks.endAsync();
    checks.start();
    await checks.running;

    Assert.isTrue(held.hasExited);
    Assert.areEqual(1, count);
    Assert.areEqual(2, (await readdir(folder.path)).filter(t => t.endsWith("-unchecked")).length);
    Assert.isFalse(settings.diagnostics.text.includes("backup"), settings.diagnostics.text);
  }

  @TestMethod
  public async saysNothingOfACheckRefusedBecauseItIsEnding(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    await BackupChecksTests.writeAsync(folder.path, BackupChecksTests.NEWER);
    const asked = Promise.withResolvers<void>();
    const refusing = Promise.withResolvers<IBackupCheck>();
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture(() => {
      asked.resolve();
      return refusing.promise;
    }), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());

    checks.start();
    await asked.promise;
    const ending = checks.endAsync();
    refusing.reject(new Error("stopping"));
    await ending;

    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async checksADatabaseInUseAndTellsWhetherItIsSound(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const [sound, damaged] = [path.join(folder.path, "sound.sqlite"), path.join(folder.path, "damaged.sqlite")];
    using open = new DatabaseSync(sound);
    open.exec("PRAGMA journal_mode = WAL; CREATE TABLE items (name TEXT) STRICT; INSERT INTO items VALUES ('kept')");
    await CorruptDatabaseFixture.writeAsync(damaged);
    const checks = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());
    const found: (string | null)[] = [];

    for (const file of [sound, damaged])
      checks.checkDatabase(file, async t => {
        found.push(t);
      });
    await checks.running;

    Assert.areEqual(2, found.length);
    Assert.isNull(found[0]);
    Assert.isTrue(found[1]?.includes("index i") ?? false, String(found[1]));
    Assert.areEqual("1", String(open.prepare("SELECT count(*) AS count FROM items").get()?.["count"]));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async tellsNothingOfADatabaseItCouldNotCheckAndSaysWhy(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "missing.sqlite");
    const unread = new BackupChecks(folder.path, settings.processes, settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());
    const refused = new BackupChecks(folder.path, new BackupCheckStarterFixture(() => Promise.reject(new Error("No process."))), settings.diagnostics,
      BackupChecksTests.failOnDamage, () => Promise.resolve());
    let told = 0;

    for (const checks of [unread, refused]) {
      checks.checkDatabase(file, async () => {
        told++;
      });
      await checks.running;
    }

    const said = `The check of the database ${file} ended without a result, so the copy made before its last change stays and the next start tries again: `;
    Assert.areEqual(0, told);
    Assert.areEqual(3, settings.diagnostics.text.split(said).length, settings.diagnostics.text);
    Assert.isTrue(settings.diagnostics.text.endsWith(`${said}Error: No process.\n`), settings.diagnostics.text);
  }

  @TestMethod
  public async checksNoDatabaseOnceItIsEndingAndSaysNothingOfACheckThatEndCut(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const started = Promise.withResolvers<void>();
    let starts = 0;
    const checks = new BackupChecks(folder.path, new BackupCheckStarterFixture((_moduleId, request) => {
      starts++;
      started.resolve();
      return new Promise((_resolve, reject) => request.signal?.addEventListener("abort", () => reject(new Error("Ended.")), { once: true }));
    }), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());
    let told = 0;
    const tellAsync = async (): Promise<void> => {
      told++;
    };

    checks.checkDatabase(path.join(folder.path, "first.sqlite"), tellAsync);
    checks.checkDatabase(path.join(folder.path, "second.sqlite"), tellAsync);
    await started.promise;
    await checks.endAsync();

    Assert.areEqual("1,0", [starts, told].join());
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async findsNothingToCheckWithoutAFolderOrABackupBesideItsMarker(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(path.join(folder.path, `${BackupChecksTests.NEWER}-unchecked`), String.empty);

    for (const place of [folder.path, path.join(folder.path, "missing")]) {
      const checks = new BackupChecks(place, new BackupCheckStarterFixture(BackupChecksTests.refuseAsync), settings.diagnostics, BackupChecksTests.failOnDamage, () => Promise.resolve());
      checks.start();
      await checks.running;
    }

    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  private static async writeAsync(folder: string, name: string): Promise<void> {
    const file = path.join(folder, name);
    const database = new DatabaseSync(file);
    try {
      database.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('kept')");
    }
    finally {
      database.close();
    }
    await writeFile(`${file}-unchecked`, String.empty);
  }

  private static trimAsync(folder: string, diagnostics: Writable): Promise<void> {
    return BackupRetention.trimAsync(folder, [], BackupChecksTests.MOMENT, diagnostics, new Set(["notes"]));
  }

  private static refuseAsync(): Promise<IBackupCheck> {
    return Promise.reject(new Error("refused"));
  }

  private static failOnDamage(damaged: DamagedBackup): void {
    Assert.isNull(damaged);
  }
}
