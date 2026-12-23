/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { type OwnedProcess, type ProcessSupervisor, ShellChange } from "@noldova/desktop.runtime";

import { HeldLogFixture } from "../../fixtures/held-log.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import type { ProcessRecord } from "../../../src/models/process-record.js";
import { ProcessRecordStore } from "../../../src/services/process/process-record-store.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ProcessRecordStoreTests {
  private static readonly ALL: string = "SELECT id, process_id, seen, clock_offset FROM owned_processes ORDER BY id";

  @TestMethod
  public async renewsWhenItLastSawEachRunningProgramWhileItRuns(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.createSeeing(settings);
    const first = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    const second = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    await Promise.all([ProgramFixture.readLineAsync(first), ProgramFixture.readLineAsync(second)]);

    await ProcessSupervisorFixture.waitForAsync(() => {
      const rows = settings.database.readAll(ProcessSupervisorFixture.SEEN);
      return rows.length === 2 && rows.every(t => Number(t["seen"]) > Number(t["started"]));
    });
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async startsSeesAndEndsProgramsWhileAnotherConnectionHoldsAWrite(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.createSeeing(settings);
    const earlier = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    await ProcessSupervisorFixture.waitForAsync(() => ProcessSupervisorFixture.recordCountOf(settings) === 1);
    using holder = ProcessRecordStoreTests.connect(settings);
    holder.exec("BEGIN IMMEDIATE");
    const held = JSON.stringify(settings.database.readAll(ProcessRecordStoreTests.ALL));

    const owned = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    await ProgramFixture.readLineAsync(owned);
    await owned.stopAsync();
    const running = processes.programs.map(t => t.processId).join(",");
    const isUnchanged = held === JSON.stringify(settings.database.readAll(ProcessRecordStoreTests.ALL));
    holder.exec("COMMIT");
    const records = (await ProcessSupervisorFixture.recordsAsync(settings)).map(t => t["process_id"]).join(",");
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(String(earlier.processId), running);
    Assert.isTrue(isUnchanged);
    Assert.areEqual(String(earlier.processId), records);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async startsSeesAndEndsProgramsAndSavesTheirRecordsWhileTheLogsFlushIsHeld(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using held = new HeldLogFixture();
    const processes = ProcessSupervisorFixture.createSeeing(settings);
    await settings.database.shellSaves.saveAsync([new ShellChange("DELETE FROM window_states")], true);
    await ProcessSupervisorFixture.waitForAsync(() => held.isHeld);

    const owned = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    await ProcessSupervisorFixture.waitForAsync(() => settings.database.readAll(ProcessSupervisorFixture.SEEN).some(t => Number(t["seen"]) > Number(t["started"])));
    await owned.stopAsync();
    const records = await ProcessSupervisorFixture.recordsAsync(settings);
    const isStillHeld = held.isHeld;
    held.release();

    Assert.areEqual(0, records.length);
    Assert.isTrue(isStillHeld);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async writesNothingForAProgramThatEndsBeforeItsRecordWasSent(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using holder = ProcessRecordStoreTests.connect(settings);
    const store = new ProcessRecordStore(settings.database, settings.database.shellSaves, () => undefined);
    holder.exec("BEGIN IMMEDIATE");

    const sent = ProcessRecordStoreTests.add(store, 1);
    const waiting = ProcessRecordStoreTests.add(store, 2);
    store.markSeen([sent, waiting], 200, 3);
    store.remove(waiting);
    store.remove(sent);
    store.markSeen([sent, waiting], 300, 4);
    const kept = ProcessRecordStoreTests.add(store, 3);
    store.markSeen([kept], 400, 5);
    const isOwed = store.isOwed;
    holder.exec("COMMIT");
    await settings.database.shellSaves.settledAsync();

    Assert.isTrue(isOwed);
    Assert.isFalse(store.isOwed);
    Assert.areEqual("[{\"id\":3,\"process_id\":3,\"seen\":400,\"clock_offset\":5}]", JSON.stringify(settings.database.readAll(ProcessRecordStoreTests.ALL)));
  }

  @TestMethod
  public async removesARecordThatFailedToBeWrittenAndOnesItOnlyRead(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 7, "tool", "/usr/bin/tool", "boot", 1, 1, 1, 0);
    const failures: string[] = [];
    const store = new ProcessRecordStore(settings.database, settings.database.shellSaves, (t, u) => failures.push(`${t} ${u}`));
    const [earlier] = store.readAll();
    settings.database.run("ALTER TABLE owned_processes RENAME TO moved");

    const failed = ProcessRecordStoreTests.add(store, 1);
    await settings.database.shellSaves.settledAsync();
    const isOwed = store.isOwed;
    store.markSeen([failed], 200, 3);
    await settings.database.shellSaves.settledAsync();
    settings.database.run("ALTER TABLE moved RENAME TO owned_processes");
    store.remove(failed);
    if (!Object.isUndefined(earlier))
      store.remove(earlier);
    const next = ProcessRecordStoreTests.add(store, 2);
    await settings.database.shellSaves.settledAsync();

    Assert.isTrue(isOwed);
    Assert.areEqual("no such table: owned_processes true,no such table: owned_processes false", failures.join(","));
    Assert.areEqual(3, next.id);
    Assert.areEqual("3", settings.database.readAll(ProcessRecordStoreTests.ALL).map(t => t["id"]).join(","));
  }

  @TestMethod
  public async keepsAProgramRunningWhoseRecordItCannotSaveAndSavesItWholeOnceItCan(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.createSeeing(settings);
    settings.database.run("ALTER TABLE owned_processes RENAME TO moved");

    const owned = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    const line = await ProgramFixture.readLineAsync(owned);
    await ProcessSupervisorFixture.waitForAsync(() => settings.diagnostics.text.length > 0);
    settings.database.run("ALTER TABLE moved RENAME TO owned_processes");
    await ProcessSupervisorFixture.waitForAsync(() => ProcessSupervisorFixture.recordCountOf(settings) === 1);
    const [record] = settings.database.readAll(ProcessSupervisorFixture.RECORDS);
    settings.database.run("ALTER TABLE owned_processes RENAME TO moved");
    await ProcessSupervisorFixture.waitForAsync(() => settings.diagnostics.text.split("\n").length === 3);
    await owned.stopAsync();
    settings.database.run("ALTER TABLE moved RENAME TO owned_processes");
    await ProcessSupervisorFixture.waitForAsync(() => ProcessSupervisorFixture.recordCountOf(settings) === 0);

    Assert.areEqual(ProgramFixture.READY, line);
    Assert.areEqual(JSON.stringify({ module: "notes", program: owned.program, process_id: owned.processId }), JSON.stringify(record));
    const outage = "The runtime could not save the records of its programs, so it keeps them and tries again; if it ends abruptly before that, the next start may leave programs running: no such table: owned_processes\n";
    Assert.areEqual(`${outage}${outage}`, settings.diagnostics.text);
  }

  @TestMethod
  public async triesOnceMoreToSaveWhatItOwesAsTheRuntimeStops(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = settings.processes;
    settings.database.run("ALTER TABLE owned_processes RENAME TO moved");
    const owned = await ProcessRecordStoreTests.startAsync(processes, folder.path);
    await ProgramFixture.readLineAsync(owned);
    await ProcessSupervisorFixture.waitForAsync(() => settings.diagnostics.text.length > 0);
    settings.database.run("ALTER TABLE moved RENAME TO owned_processes");

    await processes.saveRecordsAsync();
    const saved = ProcessSupervisorFixture.recordCountOf(settings);
    await processes.stopAllAsync();
    await processes.saveRecordsAsync();

    Assert.areEqual(1, saved);
    Assert.areEqual(0, ProcessSupervisorFixture.recordCountOf(settings));
  }

  @TestMethod
  public async leavesAProgramRunningWhoseRecordWasStillOwedWhenTheRuntimeCrashed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using holder = ProcessRecordStoreTests.connect(settings);
    const later = ProcessSupervisorFixture.create(settings);
    holder.exec("BEGIN IMMEDIATE");
    const owned = await ProcessRecordStoreTests.startAsync(settings.processes, folder.path);
    await ProgramFixture.readLineAsync(owned);

    await later.cleanUpAsync();
    const running = settings.processes.programs.length;
    holder.exec("COMMIT");
    await settings.database.shellSaves.settledAsync();
    await later.cleanUpAsync();
    await owned.exited;

    Assert.areEqual(1, running);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  private static startAsync(processes: ProcessSupervisor, folder: string): Promise<OwnedProcess> {
    return processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramFixture.request(folder, [ProgramFixture.WAIT]));
  }

  private static add(store: ProcessRecordStore, processId: number): ProcessRecord {
    return store.add("notes", processId, "tool", "/usr/bin/tool", "boot", 100, 100, 0);
  }

  private static connect(settings: SettingsFixture): DatabaseSync {
    return new DatabaseSync(String(settings.database.read("PRAGMA database_list")?.["file"]), { timeout: ProcessSupervisorFixture.HANG_MILLISECONDS });
  }
}
