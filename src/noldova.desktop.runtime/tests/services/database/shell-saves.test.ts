/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ShellChange, ShellSaveKind } from "@noldova/desktop.runtime";

import { HeldLogFixture } from "../../fixtures/held-log.fixture.js";
import { LoggedNotesFixture } from "../../fixtures/logged-notes.fixture.js";
import { RefusedThreadFixture } from "../../fixtures/refused-thread.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { ShellSaves } from "../../../src/services/database/shell-saves.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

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

    const first = await saves.saveAsync([ShellSavesTests.insert("first")], ShellSaveKind.State);
    const isHeld = await WaitFixture.untilAsync(() => held.isHeld, ShellSavesTests.WAIT_LIMIT_MILLISECONDS);
    const second = await saves.saveAsync([ShellSavesTests.insert("second")], ShellSaveKind.State);
    settings.database.run("INSERT INTO notes (title) VALUES (?)", "own");
    const isStillHeld = held.isHeld;
    held.release();

    Assert.isTrue(isHeld);
    Assert.isTrue(isStillHeld);
    Assert.areEqual("null null", `${first} ${second}`);
    Assert.areEqual("first,second,own", ShellSavesTests.read(settings));
  }

  @TestMethod
  public async writesOnBothConnectionsBeforeTheThreadCopiesTheLogAndCountsTheDatabasesOwnWrites(): Promise<void> {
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
    const saved = await saves.saveAsync([ShellSavesTests.insert("saved")], ShellSaveKind.State);
    settings.database.run("INSERT INTO notes (title) VALUES (?)", "own");
    const isStillHeld = held.isHeld;
    held.release();

    Assert.isTrue(isHeld);
    Assert.isTrue(isStillHeld);
    Assert.isNull(saved);
    Assert.areEqual("saved,own", ShellSavesTests.read(settings));
  }

  @TestMethod
  public async writesOnBothConnectionsWhenNoThreadCanStartForTheLog(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using notes = new LoggedNotesFixture(path.join(folder.path, "notes.sqlite"));
    using _refused = new RefusedThreadFixture("shellLogScript");
    const output = new TextOutputFixture();
    const saves = new ShellSaves(notes.database, notes.file, output);

    const first = await saves.saveAsync([ShellSavesTests.insert("first")], ShellSaveKind.State);
    const second = await saves.saveAsync([ShellSavesTests.insert("second")], ShellSaveKind.State);
    saves.note();
    await saves.endAsync();

    Assert.areEqual("null null", `${first} ${second}`);
    Assert.areEqual("1,1000", notes.readSettings());
    Assert.areEqual(2, output.text.split("\n").length);
    Assert.isTrue(output.text.includes(RefusedThreadFixture.REASON), output.text);
  }

  @TestMethod
  public async keepsFlushingEachSaveOfTheDatabasesOwnConnection(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();

    await settings.database.shellSaves.saveAsync([], ShellSaveKind.Record);
    settings.database.run("CREATE TABLE notes (title TEXT NOT NULL) STRICT");

    Assert.areEqual("2,0,1", ["synchronous", "wal_autocheckpoint", "checkpoint_fullfsync"].map(t => String(settings.database.read(`PRAGMA ${t}`)?.[t])).join(","));
  }

  @TestMethod
  public async refusesChangesOnceItHasEnded(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    settings.database.run("CREATE TABLE notes (title TEXT NOT NULL) STRICT");
    const saves = settings.database.shellSaves;
    const before = saves.hasEnded;

    const last = saves.saveAsync([ShellSavesTests.insert("last")], ShellSaveKind.State);
    await saves.endAsync();
    const refused = await saves.saveAsync([ShellSavesTests.insert("refused")], ShellSaveKind.State);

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
