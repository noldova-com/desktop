/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { cp, lstat, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import type { DailyBackupStatus, HeldBackup } from "@noldova/desktop.runtime";

import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import type { ModuleDailyBackup } from "../../../src/services/database/module-daily-backup.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { CutDriveFixture } from "../../fixtures/cut-drive.fixture.js";
import { DailyRunFixture } from "../../fixtures/daily-run.fixture.js";
import { QuickBackupCheckFixture } from "../../fixtures/quick-backup-check.fixture.js";

@TestClass
export class DailyJudgementStoriesTests {
  @TestMethod
  @TestData("two backups with their own losses", "a,x;a,y;a", "a", "nothing/press/nothing", "check digest compare press", 0, 3)
  @TestData("two backups with their own losses", "a,x;a,y;a", "a", "nothing/press/nothing", "check digest compare press", 1, 3)
  @TestData("two backups with their own losses", "a,x;a,y;a", "a", "nothing/press/nothing", "check digest compare press", 2, 3)
  @TestData("two backups with their own losses", "a,x;a,y;a", "a", "nothing/press/nothing", "cut", 0, 1)
  @TestData("two backups with their own losses", "a,x;a,y;a", "a", "nothing/press/nothing", "break", 0, 1)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "check digest compare press", 0, 3)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "check digest compare press", 1, 3)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "check digest compare press", 2, 3)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "cut", 0, 3)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "cut", 1, 3)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "cut", 2, 3)
  @TestData("a loss that grows while the last backup is damaged", "a,x,y;a,y", "a,y", "nothing/damage newest+lose y/nothing", "break", 0, 1)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "check digest compare press", 0, 3)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "check digest compare press", 1, 3)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "check digest compare press", 2, 3)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "cut", 0, 3)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "cut", 1, 3)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "cut", 2, 3)
  @TestData("a protected backup that was let go", "a,x;a", "a", "nothing/protect+press+gain x/lose x/unprotect/nothing", "break", 0, 1)
  @TestData("three held, a piece comes back", "a,w,x,y,z;a,x,y,z;a,y,z;a,z", "a,z", "nothing/gain w+lose z/lose w/nothing", "check digest compare press", 0, 2)
  @TestData("three held, a piece comes back", "a,w,x,y,z;a,x,y,z;a,y,z;a,z", "a,z", "nothing/gain w+lose z/lose w/nothing", "check digest compare press", 1, 2)
  @TestData("three held, a piece comes back", "a,w,x,y,z;a,x,y,z;a,y,z;a,z", "a,z", "nothing/gain w+lose z/lose w/nothing", "cut", 0, 2)
  @TestData("three held, a piece comes back", "a,w,x,y,z;a,x,y,z;a,y,z;a,z", "a,z", "nothing/gain w+lose z/lose w/nothing", "cut", 1, 2)
  @TestData("three held, a piece comes back", "a,w,x,y,z;a,x,y,z;a,y,z;a,z", "a,z", "nothing/gain w+lose z/lose w/nothing", "break", 0, 1)
  @TestData("the script is gone on the day of a loss", "a,x", "a,x", "lose x+script off/nothing/script on/nothing", "check digest compare press", 0, 1)
  @TestData("the script is gone on the day of a loss", "a,x", "a,x", "lose x+script off/nothing/script on/nothing", "cut", 0, 2)
  @TestData("the script is gone on the day of a loss", "a,x", "a,x", "lose x+script off/nothing/script on/nothing", "cut", 1, 2)
  @TestData("the script is gone on the day of a loss", "a,x", "a,x", "lose x+script off/nothing/script on/nothing", "break", 0, 1)
  @TestData("the script comes and goes", "a,x", "a,x", "nothing/script off/lose x+script on/script off", "check digest compare press", 0, 1)
  @TestData("the script comes and goes", "a,x", "a,x", "nothing/script off/lose x+script on/script off", "cut", 0, 1)
  @TestData("the script comes and goes", "a,x", "a,x", "nothing/script off/lose x+script on/script off", "break", 0, 1)
  @TestData("the first script comes with a loss", "u a,x", "a,x", "lose x/script off/nothing/script on", "check digest compare press", 0, 1)
  @TestData("the first script comes with a loss", "u a,x", "a,x", "lose x/script off/nothing/script on", "cut", 0, 1)
  @TestData("the first script comes with a loss", "u a,x", "a,x", "lose x/script off/nothing/script on", "break", 0, 1)
  @TestData("the first script comes after a day without", "u a,x", "a,x", "script off/lose x+script on/script off/nothing", "check digest compare press", 0, 1)
  @TestData("the first script comes after a day without", "u a,x", "a,x", "script off/lose x+script on/script off/nothing", "cut", 0, 1)
  @TestData("the first script comes after a day without", "u a,x", "a,x", "script off/lose x+script on/script off/nothing", "break", 0, 1)
  @TestData("two equal backups", "a,x;a,x", "a", "nothing/press/nothing", "check digest compare press", 0, 1)
  @TestData("two equal backups", "a,x;a,x", "a", "nothing/press/nothing", "cut", 0, 1)
  @TestData("two equal backups", "a,x;a,x", "a", "nothing/press/nothing", "break", 0, 1)
  @TestData("three equal backups", "a,x;a,x;a,x", "a", "nothing/nothing/lose a", "check digest compare press", 0, 1)
  @TestData("three equal backups", "a,x;a,x;a,x", "a", "nothing/nothing/lose a", "cut", 0, 1)
  @TestData("three equal backups", "a,x;a,x;a,x", "a", "nothing/nothing/lose a", "break", 0, 1)
  @TestData("a chain of backups that cover each other", "a,x,y;a,y,z;a,z,x", "a", "nothing/press/nothing", "check digest compare press", 0, 3)
  @TestData("a chain of backups that cover each other", "a,x,y;a,y,z;a,z,x", "a", "nothing/press/nothing", "check digest compare press", 1, 3)
  @TestData("a chain of backups that cover each other", "a,x,y;a,y,z;a,z,x", "a", "nothing/press/nothing", "check digest compare press", 2, 3)
  @TestData("a chain of backups that cover each other", "a,x,y;a,y,z;a,z,x", "a", "nothing/press/nothing", "cut", 0, 1)
  @TestData("a chain of backups that cover each other", "a,x,y;a,y,z;a,z,x", "a", "nothing/press/nothing", "break", 0, 1)
  @TestData("the clock goes back before a loss", "a,x;a", "a", "clock back/lose a/nothing", "check digest compare press", 0, 1)
  @TestData("the clock goes back before a loss", "a,x;a", "a", "clock back/lose a/nothing", "cut", 0, 1)
  @TestData("the clock goes back before a loss", "a,x;a", "a", "clock back/lose a/nothing", "break", 0, 1)
  @TestData("three held, the clock goes back", "a,w;a,x;a,y;a,d", "a,d", "clock back+gain e/lose e/nothing", "check digest compare press", 0, 3)
  @TestData("three held, the clock goes back", "a,w;a,x;a,y;a,d", "a,d", "clock back+gain e/lose e/nothing", "check digest compare press", 1, 3)
  @TestData("three held, the clock goes back", "a,w;a,x;a,y;a,d", "a,d", "clock back+gain e/lose e/nothing", "check digest compare press", 2, 3)
  @TestData("three held, the clock goes back", "a,w;a,x;a,y;a,d", "a,d", "clock back+gain e/lose e/nothing", "cut", 0, 1)
  @TestData("three held, the clock goes back", "a,w;a,x;a,y;a,d", "a,d", "clock back+gain e/lose e/nothing", "break", 0, 1)
  @TestData("three held and a new loss", "a,w;a,x;a,y;a,z", "a", "nothing/press/nothing", "check digest compare press", 0, 3)
  @TestData("three held and a new loss", "a,w;a,x;a,y;a,z", "a", "nothing/press/nothing", "check digest compare press", 1, 3)
  @TestData("three held and a new loss", "a,w;a,x;a,y;a,z", "a", "nothing/press/nothing", "check digest compare press", 2, 3)
  @TestData("three held and a new loss", "a,w;a,x;a,y;a,z", "a", "nothing/press/nothing", "cut", 0, 1)
  @TestData("three held and a new loss", "a,w;a,x;a,y;a,z", "a", "nothing/press/nothing", "break", 0, 1)
  @TestData("a repair that works a day late", "a,x,y;a,y", "a", "nothing/repair/nothing", "check digest compare press", 0, 1)
  @TestData("a repair that works a day late", "a,x,y;a,y", "a", "nothing/repair/nothing", "cut", 0, 1)
  @TestData("a repair that works a day late", "a,x,y;a,y", "a", "nothing/repair/nothing", "break", 0, 1)
  public async losesNothingWhateverFailsWhen(
    what: string, older: string, live: string, days: string, kinds: string, part: number, parts: number): Promise<void> {
    using drive = new CutDriveFixture();
    await using folder = await TemporaryFolderFixture.createAsync();
    let prepared = await StoryRun.createAsync(path.join(folder.path, "start"), drive, older, live);
    const failures: string[] = [];
    let cases = 0;
    const story = days.split("/");
    const failing = [...story.keys()].filter(t => t % parts === part);
    const followed = new Set<string>();
    for (const [index, day] of story.entries()) {
      for (const kind of failing.includes(index) ? kinds.split(" ") : [])
        for (let step = 1, isReached = true; isReached; step++) {
          const run = await prepared.copyAsync(path.join(folder.path, `case-${cases++}`));
          isReached = await run.playAsync(day, index, kind, step);
          const state = `${index} ${await run.describeAsync()}`;
          for (const [later, next] of followed.has(state) ? [] : story.slice(index + 1).entries())
            await run.playAsync(next, index + 1 + later);
          followed.add(state);
          failures.push(...run.failures.map(t => `${what}, ${kind} ${step} on day ${index}: ${t}`));
          await rm(run.root, { recursive: true });
        }
      prepared = await prepared.copyAsync(path.join(folder.path, `day-${index}`));
      await prepared.playAsync(day, index);
    }

    Assert.areEqual(String.empty, failures.slice(0, 12).join("\n"), `${failures.length} of ${cases}`);
    Assert.isTrue(cases > 5 * failing.length, String(cases));
  }
}

class StoryRun {
  public readonly root: string;
  public readonly failures: string[] = [];

  private readonly drive: CutDriveFixture;
  private readonly run: DailyRunFixture;
  private owed: ReadonlySet<string> = new Set();
  private seen: ReadonlySet<string> = new Set();
  private held: readonly HeldBackup[] = [];
  private shown: ReadonlyMap<string, readonly string[]> = new Map();
  private readonly items: Map<string, readonly string[] | null> = new Map();
  private released: Set<string> = new Set();
  private isScripted: boolean = true;
  private now: number = new Date("2026-10-01T08:00:00Z").getTime();

  private constructor(root: string, drive: CutDriveFixture, run: DailyRunFixture) {
    this.root = root;
    this.drive = drive;
    this.run = run;
  }

  public static async createAsync(root: string, drive: CutDriveFixture, older: string, live: string): Promise<StoryRun> {
    const story = new StoryRun(root, drive, await DailyRunFixture.createAsync(root, live));
    for (const [index, names] of older.split(";").entries())
      await story.run.writeAsync(`2026092${index}`, names.replace("u ", String.empty), false, !names.startsWith("u "));
    await story.requireAsync("start");
    return story;
  }

  public async copyAsync(root: string): Promise<StoryRun> {
    const recorded: string[] = [];
    for (const name of this.run.listFiles())
      if (!Object.isNull(await BackupRetention.findOwnAsync(path.join(this.run.directory.backupsFolder, name))))
        recorded.push(name);
    await cp(this.root, root, { recursive: true });
    const copy = new StoryRun(root, this.drive, DailyRunFixture.open(root));
    for (const name of recorded) {
      const file = path.join(copy.run.directory.backupsFolder, name);
      await rm(`${file}-record`);
      await BackupRecord.writeAsync(file, copy.run.output);
    }
    copy.released = new Set([...this.released].map(t => path.join(copy.run.directory.backupsFolder, path.basename(t))));
    copy.owed = this.owed;
    copy.seen = this.seen;
    copy.held = this.held;
    copy.shown = this.shown;
    copy.isScripted = this.isScripted;
    copy.now = this.now;
    copy.failures.push(...this.failures);
    return copy;
  }

  public async playAsync(changes: string, index: number, kind: string = "none", step: number = 0): Promise<boolean> {
    let isRepairing = false;
    this.run.repair = null;
    for (const change of changes.split("+")) {
      await this.changeAsync(change);
      isRepairing ||= change === "repair";
    }
    this.run.repair = this.isScripted ? QuickBackupCheckFixture.createRepair((_backup, missing) => {
      if (isRepairing)
        this.run.change(missing.replaceAll("\n", ","), []);
      return Promise.resolve();
    }) : null;
    const before = this.run.listFiles().length;
    let steps = 0;
    let isReached = false;
    this.run.checker.onStart = what => {
      if (what !== kind || ++steps !== step)
        return null;
      isReached = true;
      return "fail";
    };
    let entry: ModuleDailyBackup | null = null;
    const pressed: Promise<void>[] = [];
    this.run.onStarted = (_daily, opened) => {
      entry = opened;
    };
    this.run.checker.beforeStartAsync = async () => {
      if (kind !== "press" || ++steps !== step || Object.isNull(entry))
        return;
      isReached = true;
      pressed.push(this.pressAsync(entry));
      for (let round = 0; round < 20; round++)
        await setImmediate();
    };
    await BackupRetention.trimAsync(this.run.directory.backupsFolder, [], new Date(this.now), this.run.output, new Set(["notes"]));
    if (kind === "cut" || kind === "break")
      this.drive.failAt(step, kind === "cut");
    await this.run.useAsync(this.run.newestMoment, async (opened, moveAsync) => {
      await Promise.all(pressed);
      await this.showAsync(await opened.readStatusAsync());
      await this.requireAsync(`day ${index}, judged`);
      await moveAsync(new Date(this.now));
      await Promise.all(pressed);
      await this.showAsync(await opened.readStatusAsync());
    });
    isReached ||= (kind === "cut" || kind === "break") && this.drive.hasFailed;
    this.drive.repair();
    this.run.checker.onStart = () => null;
    this.run.checker.beforeStartAsync = () => Promise.resolve();
    await this.requireAsync(`day ${index}`);
    this.now += 86_400_000;
    const after = this.run.listFiles().length;
    if (kind !== "cut" && kind !== "break" && after > Math.max(4, before))
      this.failures.push(`day ${index}: ${after} files`);
    return isReached;
  }

  public async describeAsync(): Promise<string> {
    const files: string[] = [];
    for (const name of (await readdir(this.run.directory.backupsFolder)).sort()) {
      const file = this.locate(name);
      if (name.endsWith(".sqlite"))
        files.push(`${name} ${String((await this.readItemsAsync(file))?.join())} ${String(!Object.isNull(await BackupRetention.findOwnAsync(file)))}`);
      else
        files.push(name.endsWith("-let-go") ? `${name} ${await readFile(file, "utf8")}` : name);
    }
    return [
      ...files, QuickBackupCheckFixture.readNames(this.run.directory.locateModuleDatabase("notes")).join(),
      [...this.owed].sort().join(), [...this.seen].sort().join(),
      [...this.released].map(t => path.basename(t)).join(), this.held.map(t => `${path.basename(t.file)} ${String(t.id)}`).join(),
      [...this.shown].map(([name, items]) => `${name} ${items.join()}`).join(), String(this.isScripted), String(this.now)
    ].join("|");
  }

  private async changeAsync(change: string): Promise<void> {
    const [kind, name] = change.split(" ");
    const [oldest] = this.held;
    if (kind === "lose")
      this.run.change(String.empty, [String(name)]);
    else if (kind === "gain")
      this.run.change(String(name), []);
    else if (kind === "script")
      this.isScripted = name === "on";
    else if (kind === "clock")
      this.now -= 4 * 86_400_000;
    else if (kind === "damage") {
      await CorruptDatabaseFixture.damageAsync(this.locate(String(this.run.listFiles().at(-1))));
      this.forget([...this.seen], await this.readAsync(true), await this.readAsync(false));
    }
    else if (kind === "protect" && !Object.isUndefined(oldest))
      await this.run.protectAsync(this.locate(path.basename(oldest.file)));
    else if (kind === "unprotect")
      for (const file of this.run.listFiles())
        await rm(`${this.locate(file)}-restored`, { force: true });
    else if (kind === "press") {
      this.run.repair = this.isScripted ? QuickBackupCheckFixture.createRepair() : null;
      await this.run.withEntryAsync(t => this.pressAsync(t));
      await this.requireAsync(change);
    }
  }

  private async pressAsync(entry: ModuleDailyBackup): Promise<void> {
    const pressed = this.held.find(t => !Object.isNull(t.id));
    if (Object.isUndefined(pressed) || Object.isNull(pressed.id))
      return;
    const names = this.shown.get(path.basename(pressed.file)) ?? [];
    if (!await entry.letGoAsync([pressed.id]) && !existsSync(`${this.locate(path.basename(pressed.file))}-let-go`))
      return;
    this.released.add(this.locate(path.basename(pressed.file)));
    this.forget(names, await this.readAsync(true, this.released), await this.readAsync(false, this.released));
  }

  private forget(names: readonly string[], guarded: ReadonlySet<string>, present: ReadonlySet<string>): void {
    this.owed = new Set([...this.owed].filter(t => !names.includes(t) || guarded.has(t)));
    this.seen = new Set([...this.seen].filter(t => !names.includes(t) || present.has(t)));
  }

  private async showAsync(status: DailyBackupStatus): Promise<void> {
    this.held = status.held;
    const present = await this.readNewestAsync();
    const shown = new Map<string, readonly string[]>();
    for (const backup of status.held)
      shown.set(path.basename(backup.file), (await this.readItemsAsync(backup.file) ?? []).filter(t => !present.includes(t)));
    this.shown = shown;
  }

  private async requireAsync(when: string): Promise<void> {
    const [guarded, present] = [await this.readAsync(true), await this.readAsync(false)];
    const gone = [...this.owed].filter(t => !guarded.has(t));
    const lost = [...this.seen].filter(t => !present.has(t));
    if (gone.length + lost.length > 0)
      this.failures.push(`${when}: ${[...new Set([...gone, ...lost])].join()} gone`);
    this.owed = new Set([...this.owed].filter(t => guarded.has(t)).concat(...await this.readAsync(true, this.released)));
    this.seen = guarded.size > 0 ? new Set([...this.seen].filter(t => present.has(t)).concat(...await this.readAsync(false, this.released))) : new Set();
  }

  private async readNewestAsync(): Promise<readonly string[]> {
    for (const name of this.run.listFiles().toReversed()) {
      const items = await this.readItemsAsync(this.locate(name));
      if (!Object.isNull(items))
        return items;
    }
    return [];
  }

  private async readAsync(isProtected: boolean, left: ReadonlySet<string> = new Set()): Promise<ReadonlySet<string>> {
    const names = new Set<string>();
    for (const name of this.run.listFiles().filter(t => !isProtected || !t.includes("-unprotected-")))
      if (!left.has(this.locate(name)))
        for (const item of await this.readItemsAsync(this.locate(name)) ?? [])
          names.add(item);
    return names;
  }

  private async readItemsAsync(file: string): Promise<readonly string[] | null> {
    const status = await lstat(file, { bigint: true });
    const key = [file, status.ino, status.size, status.mtimeNs, status.ctimeNs].join();
    const known = this.items.get(key);
    if (!Object.isUndefined(known))
      return known;
    const items = QuickBackupCheckFixture.isSound(file) ? QuickBackupCheckFixture.readNames(file) : null;
    this.items.set(key, items);
    return items;
  }

  private locate(name: string): string {
    return path.join(this.run.directory.backupsFolder, name);
  }
}
