/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { CutDriveFixture } from "../../fixtures/cut-drive.fixture.js";
import { DailyRunFixture } from "../../fixtures/daily-run.fixture.js";
import { QuickBackupCheckFixture } from "../../fixtures/quick-backup-check.fixture.js";

@TestClass
export class DailyJudgementStatesTests {
  private static readonly NAMES: string = "abcdefghijkl";
  private static readonly DAY: number = 86_400_000;
  private static readonly EVENTS: readonly string[] = [
    "lose", "repair", "let go", "damage", "set the clock back", "restore", "leave out the script", "nothing"
  ];

  @TestMethod
  @TestData("lose", 0)
  @TestData("lose", 1)
  @TestData("lose", 2)
  @TestData("lose", 3)
  @TestData("repair", 0)
  @TestData("repair", 1)
  @TestData("repair", 2)
  @TestData("repair", 3)
  @TestData("let go", 0)
  @TestData("let go", 1)
  @TestData("let go", 2)
  @TestData("let go", 3)
  @TestData("damage", 0)
  @TestData("damage", 1)
  @TestData("damage", 2)
  @TestData("damage", 3)
  @TestData("set the clock back", 0)
  @TestData("set the clock back", 1)
  @TestData("set the clock back", 2)
  @TestData("set the clock back", 3)
  @TestData("restore", 0)
  @TestData("restore", 1)
  @TestData("restore", 2)
  @TestData("restore", 3)
  @TestData("leave out the script", 0)
  @TestData("leave out the script", 1)
  @TestData("leave out the script", 2)
  @TestData("leave out the script", 3)
  @TestData("nothing", 0)
  @TestData("nothing", 1)
  @TestData("nothing", 2)
  @TestData("nothing", 3)
  public async losesNothingInAnyOrderThatBeginsWith(first: string, quarter: number): Promise<void> {
    using _drive = new CutDriveFixture();
    await using folder = await TemporaryFolderFixture.createAsync();
    let cases = 0;
    for (const lost of [0, 3])
      for (const second of DailyJudgementStatesTests.EVENTS.filter((_event, index) => index % 4 === quarter))
        for (const third of lost === 0 ? DailyJudgementStatesTests.EVENTS : ["lose"]) {
          const story = [...Array.from({ length: lost }, () => "lose"), first, second, third];
          await DailyJudgementStatesTests.playAsync(path.join(folder.path, String(cases++)), story);
        }

    Assert.areEqual(18, cases);
  }

  private static async playAsync(root: string, story: readonly string[]): Promise<void> {
    const names = DailyJudgementStatesTests.NAMES;
    const run = await DailyRunFixture.createAsync(root, [...names].join());
    const owed = new Set(names);
    let next = 0;
    let isRepairing = false;
    const repair = QuickBackupCheckFixture.createRepair((_backup, missing) => {
      if (isRepairing)
        run.change(missing.replaceAll("\n", ","), []);
      return Promise.resolve();
    });
    run.repair = repair;
    let now = new Date("2026-10-01T08:00:00Z").getTime();
    let status = await run.runAsync(DailyJudgementStatesTests.dayOf(now));
    for (const [index, event] of [...story, "nothing"].entries()) {
      const told = `${story.join(", ")} at ${index}`;
      now += DailyJudgementStatesTests.DAY;
      if (event === "lose")
        run.change(String.empty, [String(names[next++])]);
      else if (event === "let go" || event === "damage") {
        const [oldest] = status.held;
        if (!Object.isUndefined(oldest)) {
          const { file } = oldest;
          const isSound = QuickBackupCheckFixture.isSound(file);
          const only = isSound ? QuickBackupCheckFixture.readNames(file) : [];
          if (event === "let go") {
            const isGone = await run.withEntryAsync(t => t.letGoAsync([oldest.id ?? "unread"]));
            Assert.areEqual(!Object.isNull(oldest.id) && (!existsSync(file) || existsSync(`${file}-restored`)), isGone, told);
          }
          else if (isSound)
            await CorruptDatabaseFixture.damageAsync(file);
          const elsewhere = DailyJudgementStatesTests.readAll(run);
          for (const name of only.filter(t => !elsewhere.has(t)))
            owed.delete(name);
        }
      }
      else if (event === "set the clock back")
        now -= 3 * DailyJudgementStatesTests.DAY;
      else if (event === "restore" && !Object.isUndefined(status.held[0]))
        await run.protectAsync(status.held[0].file);
      isRepairing = event === "repair";
      run.repair = event === "leave out the script" ? null : repair;
      status = await run.runAsync(DailyJudgementStatesTests.dayOf(now));
      DailyJudgementStatesTests.requireAll(run, owed, told);
      Assert.isTrue(status.held.length <= 3, `${told}: ${status.held.length}`);
    }
  }

  private static requireAll(run: DailyRunFixture, owed: ReadonlySet<string>, told: string): void {
    const present = DailyJudgementStatesTests.readAll(run);
    Assert.areEqual(String.empty, [...owed].filter(t => !present.has(t)).join(), told);
  }

  private static readAll(run: DailyRunFixture): ReadonlySet<string> {
    const files = run.listFiles().map(t => path.join(run.directory.backupsFolder, t));
    const sound: string[] = [run.directory.locateModuleDatabase("notes")];
    for (const file of files)
      if (QuickBackupCheckFixture.isSound(file))
        sound.push(file);
    return new Set(sound.flatMap(t => QuickBackupCheckFixture.readNames(t)));
  }

  private static dayOf(moment: number): string {
    return new Date(moment).toISOString().slice(0, 10).replaceAll("-", String.empty);
  }
}
