/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ShellChange } from "@noldova/desktop.runtime";

import { HeldLogFixture } from "../../fixtures/held-log.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class ShellSavesTests {
  private static readonly WRITES: number = 250;
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;

  @TestMethod
  public async writesOnBothConnectionsWhileTheLogsFlushIsHeld(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    settings.database.run("CREATE TABLE notes (title TEXT NOT NULL) STRICT");
    using held = new HeldLogFixture();
    const saves = settings.database.shellSaves;

    const first = await saves.saveAsync([ShellSavesTests.insert("first")], true);
    const isHeld = await WaitFixture.untilAsync(() => held.isHeld, ShellSavesTests.WAIT_LIMIT_MILLISECONDS);
    const second = await saves.saveAsync([ShellSavesTests.insert("second")], true);
    settings.database.run("INSERT INTO notes (title) VALUES (?)", "own");
    const isStillHeld = held.isHeld;
    held.release();

    Assert.isTrue(isHeld);
    Assert.isTrue(isStillHeld);
    Assert.areEqual("null null", `${first} ${second}`);
    Assert.areEqual("first,second,own", ShellSavesTests.read(settings));
  }

  @TestMethod
  public async writesOnBothConnectionsWhileTheCopyOfTheLogIsHeldAndCountsTheDatabasesOwnWrites(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    settings.database.run("CREATE TABLE notes (title TEXT NOT NULL) STRICT");
    using held = new HeldLogFixture();
    const saves = settings.database.shellSaves;
    saves.start();
    saves.start();

    settings.database.transaction(() => {
      for (let i = 0; i < ShellSavesTests.WRITES; i++)
        settings.database.run("DELETE FROM notes WHERE title = ?", String(i));
    });
    const isHeld = await WaitFixture.untilAsync(() => held.isHeld, ShellSavesTests.WAIT_LIMIT_MILLISECONDS);
    const saved = await saves.saveAsync([ShellSavesTests.insert("saved")], true);
    settings.database.run("INSERT INTO notes (title) VALUES (?)", "own");
    const isStillHeld = held.isHeld;
    held.release();

    Assert.isTrue(isHeld);
    Assert.isTrue(isStillHeld);
    Assert.isNull(saved);
    Assert.areEqual("saved,own", ShellSavesTests.read(settings));
  }

  @TestMethod
  public async keepsFlushingEachSaveOfTheDatabasesOwnConnection(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();

    await settings.database.shellSaves.saveAsync([], false);
    settings.database.run("CREATE TABLE notes (title TEXT NOT NULL) STRICT");

    Assert.areEqual("2,0,1", ["synchronous", "wal_autocheckpoint", "checkpoint_fullfsync"].map(t => String(settings.database.read(`PRAGMA ${t}`)?.[t])).join(","));
  }

  @TestMethod
  public async refusesChangesOnceItHasEnded(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    settings.database.run("CREATE TABLE notes (title TEXT NOT NULL) STRICT");
    const saves = settings.database.shellSaves;
    const before = saves.hasEnded;

    const last = saves.saveAsync([ShellSavesTests.insert("last")], true);
    await saves.endAsync();
    const refused = await saves.saveAsync([ShellSavesTests.insert("refused")], true);

    Assert.isFalse(before);
    Assert.isTrue(saves.hasEnded);
    Assert.isNull(await last);
    Assert.areEqual("the thread that writes the shell's database ended before it saved this", refused);
    Assert.areEqual("last", ShellSavesTests.read(settings));
  }

  private static insert(title: string): ShellChange {
    return new ShellChange("INSERT INTO notes (title) VALUES (?)", title);
  }

  private static read(settings: SettingsFixture): string {
    return settings.database.readAll("SELECT title FROM notes ORDER BY rowid").map(t => String(t["title"])).join(",");
  }
}
