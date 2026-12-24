/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, RecentCommandUse, RecentCommands, RecentCommandsQuery, Request, SettingKey, SettingValue, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { RecentCommandsStore } from "../../../src/services/recent-commands/recent-commands-store.js";
import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { ShellDatabaseFixture } from "../../fixtures/shell-database.fixture.js";

@TestClass
export class RecentCommandsStoreTests {
  @TestMethod
  public async givesARecordedCommandWhileItsSaveWaitsAndLogsOneThatFails(): Promise<void> {
    using held = new HeldWriterFixture();
    await using shell = await ShellDatabaseFixture.createAsync();
    const store = new RecentCommandsStore(shell.database, shell.diagnostics);
    store.record(new RecentCommandUse("d1", "notes.newNote"));
    await shell.database.shellSaves.settledAsync();
    held.hold();
    held.fail(1);

    const recorded = store.record(new RecentCommandUse("d1", "desktop.openSettings"));
    const isHeld = await held.waitUntilHeldAsync();
    const during = store.read("d1");
    held.release();
    await shell.database.shellSaves.settledAsync();

    Assert.isTrue(isHeld);
    Assert.areEqual("desktop.openSettings,notes.newNote", recorded.ids.join(","));
    Assert.areEqual("desktop.openSettings,notes.newNote", during.ids.join(","));
    Assert.areEqual(1, held.synchronous);
    Assert.areEqual(0, store.read("d2").ids.length);
    Assert.areEqual("notes.newNote", new RecentCommandsStore(shell.database, shell.diagnostics).read("d1").ids.join(","));
    Assert.isTrue(shell.diagnostics.text.includes("desktop.openSettings") && shell.diagnostics.text.includes(HeldWriterFixture.REASON), shell.diagnostics.text);
  }

  @TestMethod
  public async savesACommandWhoseSaveFailedInItsPlaceWithTheNextOneOfItsDevice(): Promise<void> {
    using held = new HeldWriterFixture();
    await using shell = await ShellDatabaseFixture.createAsync();
    const store = new RecentCommandsStore(shell.database, shell.diagnostics);
    store.record(new RecentCommandUse("d1", "notes.newNote"));
    await shell.database.shellSaves.settledAsync();
    held.fail(1);
    store.record(new RecentCommandUse("d1", "desktop.openSettings"));
    await shell.database.shellSaves.settledAsync();

    store.record(new RecentCommandUse("d2", "notes.other"));
    await shell.database.shellSaves.settledAsync();
    const before = RecentCommandsStoreTests.readSaved(shell);
    store.record(new RecentCommandUse("d1", "notes.last"));
    await shell.database.shellSaves.settledAsync();
    const commits = held.commits;
    store.end();
    await shell.database.shellSaves.settledAsync();

    Assert.areEqual("notes.newNote|notes.other", before);
    Assert.areEqual("notes.last,desktop.openSettings,notes.newNote|notes.other", RecentCommandsStoreTests.readSaved(shell));
    Assert.areEqual(commits, held.commits);
  }

  @TestMethod
  public async savesACommandWhoseSaveFailedInItsPlaceAsItEnds(): Promise<void> {
    using held = new HeldWriterFixture();
    await using shell = await ShellDatabaseFixture.createAsync();
    const store = new RecentCommandsStore(shell.database, shell.diagnostics);
    held.hold();
    held.fail(1);
    store.record(new RecentCommandUse("d1", "desktop.openSettings"));
    store.record(new RecentCommandUse("d1", "notes.newNote"));
    held.release();
    await shell.database.shellSaves.settledAsync();
    const before = RecentCommandsStoreTests.readSaved(shell);

    store.end();
    await shell.database.shellSaves.endAsync();

    Assert.areEqual("notes.newNote|", before);
    Assert.areEqual("notes.newNote,desktop.openSettings|", RecentCommandsStoreTests.readSaved(shell));
  }

  @TestMethod
  public savesACommandWhoseSaveFailedBeforeTheRuntimeStops(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const first = await fixture.startAsync();
      const { connection: writer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      held.fail(1);
      writer.sendMessages(
        new Request("main:1", ShellMethods.recordCommand, new RecentCommandUse("d1", "notes.newNote").toJson()),
        new Request("main:2", ShellMethods.setSetting, new SettingValue(new SettingKey(QualifiedName.parse("desktop.mode")), "Dark").toJson()));
      const setting = await writer.readAnswerAsync("main:2");
      first.requestStop("test");
      await first.waitForStopAsync();

      await fixture.startAsync();
      const { connection: reader } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      reader.sendMessages(new Request("main:3", ShellMethods.recentCommands, new RecentCommandsQuery("d1").toJson()));

      Assert.isFalse(setting.hasFailed);
      Assert.areEqual("notes.newNote", RecentCommands.fromJson((await reader.readResponseAsync()).payload).ids.join(","));
    });
  }

  @TestMethod
  public keepsRecentCommandsAcrossRuntimes(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const first = await fixture.startAsync();
      const { connection: writer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      writer.sendMessages(
        new Request("main:1", ShellMethods.recordCommand, new RecentCommandUse("d1", "notes.newNote").toJson()),
        new Request("main:2", ShellMethods.recordCommand, new RecentCommandUse("d1", "desktop.openSettings").toJson()));
      await RuntimeHostFixture.readMessagesAsync(writer, 4);
      first.requestStop("test");
      await first.waitForStopAsync();

      await fixture.startAsync();
      const { connection: reader } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      reader.sendMessages(new Request("main:3", ShellMethods.recentCommands, new RecentCommandsQuery("d1").toJson()));

      Assert.areEqual("desktop.openSettings,notes.newNote", RecentCommands.fromJson((await reader.readResponseAsync()).payload).ids.join(","));
    });
  }

  private static readSaved(shell: ShellDatabaseFixture): string {
    const store = new RecentCommandsStore(shell.database, shell.diagnostics);
    return ["d1", "d2"].map(t => store.read(t).ids.join(",")).join("|");
  }
}
