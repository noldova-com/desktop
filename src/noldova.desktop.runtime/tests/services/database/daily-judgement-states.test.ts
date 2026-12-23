/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync } from "node:fs";
import { cp, readdir } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { DatabaseBackup } from "../../../src/services/database/database-backup.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { DailyRunFixture } from "../../fixtures/daily-run.fixture.js";
import { FolderSpaceFixture } from "../../fixtures/folder-space.fixture.js";
import { QuickBackupCheckFixture } from "../../fixtures/quick-backup-check.fixture.js";

@TestClass
export class DailyJudgementStatesTests {
  public static readonly NAMES: string = "abcdefghijkl";
  public static readonly DAY: number = 86_400_000;
  private static readonly EVENTS: readonly string[] = ["lose", "repair", "let go", "damage", "set the clock back", "restore", "nothing"];

  @TestMethod
  @TestData("lose", 0)
  @TestData("lose", 1)
  @TestData("repair", 0)
  @TestData("repair", 1)
  @TestData("let go", 0)
  @TestData("let go", 1)
  @TestData("damage", 0)
  @TestData("damage", 1)
  @TestData("set the clock back", 0)
  @TestData("set the clock back", 1)
  @TestData("restore", 0)
  @TestData("restore", 1)
  @TestData("nothing", 0)
  @TestData("nothing", 1)
  public async losesNothingInAnyOrderThatBeginsWith(first: string, half: number): Promise<void> {
    using _quick = new QuickDrive();
    await using folder = await TemporaryFolderFixture.createAsync();
    let cases = 0;
    for (const lost of [0, 3])
      for (const second of DailyJudgementStatesTests.EVENTS.filter((_event, index) => index % 2 === half))
        for (const third of lost === 0 ? DailyJudgementStatesTests.EVENTS : ["lose"]) {
          const story = [...Array.from({ length: lost }, () => "lose"), first, second, third];
          await playAsync(path.join(folder.path, String(cases++)), story);
        }

    Assert.areEqual(half === 0 ? 32 : 24, cases);
  }

  @TestMethod
  @TestData("one covered, one lost, one held", "a,b", "a,b,x;a,y;a")
  @TestData("three held and a new loss", "a", "a,w;a,x;a,y;a,z")
  @TestData("the same loss twice", "a", "a,x;a,x;a")
  public async losesNothingWhenItIsCutAtAnyStep(what: string, live: string, older: string): Promise<void> {
    using _quick = new QuickDrive();
    await using folder = await TemporaryFolderFixture.createAsync();
    const prepared = path.join(folder.path, "prepared");
    const source = await DailyRunFixture.createAsync(prepared, live);
    const backups = older.split(";");
    for (const [index, names] of backups.entries())
      await source.writeAsync(`2026092${index}`, names);
    const owed = new Set([live, ...backups].flatMap(t => t.split(",")));
    let step = 0;
    for (let isCut = true; isCut;) {
      const root = path.join(folder.path, String(++step));
      await cp(prepared, root, { recursive: true });
      const run = DailyRunFixture.open(root);
      {
        using cut = new CutDrive(step);
        await run.runAsync("20261002");
        isCut = cut.hasCut;
      }
      await requireAllAsync(run, owed, `${what}, cut at ${step}`);
      await BackupRetention.trimAsync(run.directory.backupsFolder, [], new Date("2026-10-03T08:00:00Z"), run.output, new Set(["notes"]));
      await DatabaseBackup.removeLeftoversAsync(run.directory.backupsFolder, run.output);
      await requireAllAsync(run, owed, `${what}, started again after ${step}`);
      const status = await run.runAsync("20261003");
      await requireAllAsync(run, owed, `${what}, the day after ${step}`);
      Assert.isTrue(status.held.length <= 3, `${what} ${step}: ${status.held.length}`);
      Assert.isFalse((await readdir(run.directory.backupsFolder)).some(t => t.endsWith(".tmp")), `${what} ${step}`);
    }

    Assert.isTrue(step > 10, String(step));
  }
}

class QuickDrive implements Disposable {
  private readonly restores: readonly (() => void)[];
  private readonly space: FolderSpaceFixture = new FolderSpaceFixture(() => 1e15);

  public constructor() {
    const flushes = [mock.method(FileFlush, "flushAsync", () => Promise.resolve()), mock.method(FileFlush, "flushFolderAsync", () => Promise.resolve())];
    this.restores = flushes.map(t => () => t.mock.restore());
  }

  public [Symbol.dispose](): void {
    this.space[Symbol.dispose]();
    for (const restore of this.restores)
      restore();
  }
}

class CutDrive implements Disposable {
  private readonly restores: readonly (() => void)[];
  private steps: number = 0;

  public hasCut: boolean = false;

  public constructor(last: number) {
    const { link, rename, rm, writeFile } = fs.promises;
    const change = <T>(actionAsync: () => Promise<T>): Promise<T> => {
      if (++this.steps < last)
        return actionAsync();
      this.hasCut = true;
      return Promise.reject(new Error("The power went."));
    };
    const patches = [
      mock.method(fs.promises, "link", (...values: Parameters<typeof link>) => change(() => link(...values))),
      mock.method(fs.promises, "rename", (...values: Parameters<typeof rename>) => change(() => rename(...values))),
      mock.method(fs.promises, "rm", (...values: Parameters<typeof rm>) => change(() => rm(...values))),
      mock.method(fs.promises, "writeFile", (...values: Parameters<typeof writeFile>) => change(() => writeFile(...values)))
    ];
    syncBuiltinESMExports();
    this.restores = patches.map(t => () => t.mock.restore());
  }

  public [Symbol.dispose](): void {
    for (const restore of this.restores)
      restore();
    syncBuiltinESMExports();
  }
}

async function playAsync(root: string, story: readonly string[]): Promise<void> {
  const names = DailyJudgementStatesTests.NAMES;
  const run = await DailyRunFixture.createAsync(root, [...names].join());
  const owed = new Set(names);
  let next = 0;
  let isRepairing = false;
  run.repair = QuickBackupCheckFixture.createRepair((_backup, missing) => {
    if (isRepairing)
      run.change(missing.replaceAll("\n", ","), []);
    return Promise.resolve();
  });
  let now = new Date("2026-10-01T08:00:00Z").getTime();
  let status = await run.runAsync(dayOf(now));
  for (const [index, event] of [...story, "nothing"].entries()) {
    const told = `${story.join(", ")} at ${index}`;
    now += DailyJudgementStatesTests.DAY;
    if (event === "lose")
      run.change(String.empty, [String(names[next++])]);
    else if (event === "let go" || event === "damage") {
      const [oldest] = status.held;
      const file = Object.isUndefined(oldest) ? null : run.locate(oldest.madeAt.slice(0, 10).replaceAll("-", String.empty));
      if (!Object.isNull(file) && !Object.isUndefined(oldest)) {
        const isSound = await isSoundAsync(file);
        const only = isSound ? QuickBackupCheckFixture.readNames(file) : [];
        if (event === "let go")
          Assert.areEqual(await run.withEntryAsync(t => t.letGoAsync([oldest.id])), !existsSync(file) || existsSync(`${file}-restored`), told);
        else if (isSound)
          await CorruptDatabaseFixture.damageAsync(file);
        const elsewhere = await readAllAsync(run);
        for (const name of only.filter(t => !elsewhere.has(t)))
          owed.delete(name);
      }
    }
    else if (event === "set the clock back")
      now -= 3 * DailyJudgementStatesTests.DAY;
    else if (event === "restore" && !Object.isUndefined(status.held[0]))
      await run.protectAsync(status.held[0].madeAt.slice(0, 10).replaceAll("-", String.empty));
    isRepairing = event === "repair";
    status = await run.runAsync(dayOf(now));
    await requireAllAsync(run, owed, told);
    Assert.isTrue(status.held.length <= 3, `${told}: ${status.held.length}`);
  }
}

async function requireAllAsync(run: DailyRunFixture, owed: ReadonlySet<string>, told: string): Promise<void> {
  const present = await readAllAsync(run);
  Assert.areEqual(String.empty, [...owed].filter(t => !present.has(t)).join(), told);
}

async function readAllAsync(run: DailyRunFixture): Promise<ReadonlySet<string>> {
  const files = (await readdir(run.directory.backupsFolder)).filter(t => t.endsWith(".sqlite")).map(t => path.join(run.directory.backupsFolder, t));
  const sound: string[] = [run.directory.locateModuleDatabase("notes")];
  for (const file of files)
    if (await isSoundAsync(file))
      sound.push(file);
  return new Set(sound.flatMap(t => QuickBackupCheckFixture.readNames(t)));
}

function isSoundAsync(file: string): Promise<boolean> {
  return Promise.try(() => {
    DatabaseBackup.verify(file);
    return true;
  }).catch(() => false);
}

function dayOf(moment: number): string {
  return new Date(moment).toISOString().slice(0, 10).replaceAll("-", String.empty);
}
