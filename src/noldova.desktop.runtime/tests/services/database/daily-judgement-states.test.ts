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
  @TestData("lose", "lose")
  @TestData("lose", "repair")
  @TestData("lose", "let go")
  @TestData("lose", "damage")
  @TestData("lose", "set the clock back")
  @TestData("lose", "restore")
  @TestData("lose", "leave out the script")
  @TestData("lose", "nothing")
  @TestData("repair", "lose")
  @TestData("repair", "repair")
  @TestData("repair", "let go")
  @TestData("repair", "damage")
  @TestData("repair", "set the clock back")
  @TestData("repair", "restore")
  @TestData("repair", "leave out the script")
  @TestData("repair", "nothing")
  @TestData("let go", "lose")
  @TestData("let go", "repair")
  @TestData("let go", "let go")
  @TestData("let go", "damage")
  @TestData("let go", "set the clock back")
  @TestData("let go", "restore")
  @TestData("let go", "leave out the script")
  @TestData("let go", "nothing")
  @TestData("damage", "lose")
  @TestData("damage", "repair")
  @TestData("damage", "let go")
  @TestData("damage", "damage")
  @TestData("damage", "set the clock back")
  @TestData("damage", "restore")
  @TestData("damage", "leave out the script")
  @TestData("damage", "nothing")
  @TestData("set the clock back", "lose")
  @TestData("set the clock back", "repair")
  @TestData("set the clock back", "let go")
  @TestData("set the clock back", "damage")
  @TestData("set the clock back", "set the clock back")
  @TestData("set the clock back", "restore")
  @TestData("set the clock back", "leave out the script")
  @TestData("set the clock back", "nothing")
  @TestData("restore", "lose")
  @TestData("restore", "repair")
  @TestData("restore", "let go")
  @TestData("restore", "damage")
  @TestData("restore", "set the clock back")
  @TestData("restore", "restore")
  @TestData("restore", "leave out the script")
  @TestData("restore", "nothing")
  @TestData("leave out the script", "lose")
  @TestData("leave out the script", "repair")
  @TestData("leave out the script", "let go")
  @TestData("leave out the script", "damage")
  @TestData("leave out the script", "set the clock back")
  @TestData("leave out the script", "restore")
  @TestData("leave out the script", "leave out the script")
  @TestData("leave out the script", "nothing")
  @TestData("nothing", "lose")
  @TestData("nothing", "repair")
  @TestData("nothing", "let go")
  @TestData("nothing", "damage")
  @TestData("nothing", "set the clock back")
  @TestData("nothing", "restore")
  @TestData("nothing", "leave out the script")
  @TestData("nothing", "nothing")
  public async losesNothingInAnyOrderThatBeginsWith(first: string, second: string): Promise<void> {
    using _drive = new CutDriveFixture();
    await using folder = await TemporaryFolderFixture.createAsync();
    let cases = 0;
    for (const lost of [0, 3])
      for (const third of lost === 0 ? DailyJudgementStatesTests.EVENTS : ["lose"]) {
        const story = [...Array.from({ length: lost }, () => "lose"), first, second, third];
        await DailyJudgementStatesTests.playAsync(path.join(folder.path, String(cases++)), story);
      }

    Assert.areEqual(9, cases);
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
