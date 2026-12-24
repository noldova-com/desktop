/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DataDirectory, type OwnedProcess, OwnershipLock, ProcessSupervisor, ShellChange, ShellDatabase, ShellMigrations, ShellSaveKind } from "@noldova/desktop.runtime";

import { HeldLogFixture } from "../../fixtures/held-log.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramRequestFixture } from "../../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { ConsoleHost } from "../../../src/models/console-host.js";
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

    const renewing = mock.method(ProcessRecordStore.prototype, "markSeen");
    const readRenewals = (): readonly number[] => renewing.mock.calls.filter(t => t.arguments[0].some(record => record.processId === earlier.processId)).map(t => t.arguments[1]);
    let running = String.empty;
    let isUnchanged = false;
    let renewed = 0;
    let records: readonly Record<string, unknown>[] = [];
    try {
      const owned = await ProcessRecordStoreTests.startAsync(processes, folder.path);
      await ProgramFixture.readLineAsync(owned);
      await owned.stopAsync();
      const before = readRenewals().length;
      await ProcessSupervisorFixture.waitForAsync(() => readRenewals().length > before);
      renewing.mock.mockImplementation(() => undefined);
      renewed = Number(readRenewals().at(-1));
      running = processes.programs.map(t => t.processId).join(",");
      isUnchanged = held === JSON.stringify(settings.database.readAll(ProcessRecordStoreTests.ALL));
      holder.exec("COMMIT");
      await settings.database.shellSaves.settledAsync();
      records = settings.database.readAll(ProcessRecordStoreTests.ALL);
    }
    finally {
      renewing.mock.restore();
      await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);
    }

    Assert.areEqual(String(earlier.processId), running);
    Assert.isTrue(isUnchanged);
    Assert.areEqual(`${earlier.processId} ${renewed}`, records.map(t => `${String(t["process_id"])} ${String(t["seen"])}`).join(","));
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async startsSeesAndEndsProgramsAndSavesTheirRecordsWhileTheLogsFlushIsHeld(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using held = new HeldLogFixture();
    const processes = ProcessSupervisorFixture.createSeeing(settings);
    await settings.database.shellSaves.saveAsync([new ShellChange("DELETE FROM window_states")], ShellSaveKind.State);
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
  public async keepsTheRecordsOfTwoSupervisorsOfOneDatabaseAndOfAnEarlierRuntimeApart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(folder.path));
    const output = new TextOutputFixture();
    const database = await ShellDatabase.openAsync(lock, ShellMigrations.all, new Date(), output);
    const read = (): string => database.readAll(ProcessRecordStoreTests.ALL).map(t => String(t["process_id"])).join(",");
    database.run(ProcessSupervisorFixture.INSERT, "notes", 7, "tool", "/usr/bin/tool", "boot", 1, 1, 1, 0);
    const first = ProcessSupervisor.create(database, process.platform, process.env, output);
    const second = ProcessSupervisor.create(database, process.platform, process.env, output);
    let expected = String.empty;
    let started = String.empty;
    let ended = String.empty;

    try {
      const kept = await ProcessRecordStoreTests.startAsync(first, folder.path);
      const stopped = await ProcessRecordStoreTests.startAsync(second, folder.path);
      expected = `7,${kept.processId},${stopped.processId} 7,${kept.processId}`;
      await database.shellSaves.settledAsync();
      started = read();
      await stopped.stopAsync();
      await database.shellSaves.settledAsync();
      ended = read();
    }
    finally {
      await Promise.all([first.stopAllAsync(), second.stopAllAsync()]);
      await database.shellSaves.endAsync();
      database.close();
    }

    Assert.areEqual(expected, `${started} ${ended}`);
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async writesNothingForAProgramThatEndsBeforeItsRecordWasSent(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using holder = ProcessRecordStoreTests.connect(settings);
    const store = new ProcessRecordStore(settings.database, settings.database.shellSaves, () => undefined);
    holder.exec("BEGIN IMMEDIATE");

    const sent = ProcessRecordStoreTests.add(store, 1);
    const waiting = ProcessRecordStoreTests.add(store, 2);
    store.markSeen([sent, waiting], 200, 3, () => null);
    store.remove(waiting);
    store.remove(sent);
    store.markSeen([sent, waiting], 300, 4, () => null);
    const kept = ProcessRecordStoreTests.add(store, 3);
    store.markSeen([kept], 400, 5, () => null);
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
    store.markSeen([failed], 200, 3, () => null);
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
    await ProcessSupervisorFixture.recordsRemovedAsync(settings);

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

  @TestMethod
  public async recordsWhichProgramsAreTerminalsAndEachOnesConsoleHostOnceItIsKnown(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const store = new ProcessRecordStore(settings.database, settings.database.shellSaves, () => undefined);
    const program = ProcessRecordStoreTests.add(store, 11);
    const terminal = ProcessRecordStoreTests.add(store, 12, true);
    const asked: number[] = [];
    const seeAsync = async (host: ConsoleHost | null): Promise<string> => {
      store.markSeen([program, terminal], 200, 3, t => {
        asked.push(t.processId);
        return host;
      });
      await settings.database.shellSaves.settledAsync();
      return store.readAll().map(t => `${t.processId} ${String(t.isTerminal)} ${String(t.consoleHost?.processId)} ${String(t.consoleHost?.started)}`).join("|");
    };

    const unknown = await seeAsync(null);
    const known = await seeAsync(new ConsoleHost(21, 150));
    const later = await seeAsync(new ConsoleHost(22, 160));
    settings.database.run("UPDATE owned_processes SET terminal = NULL, console_host = NULL, console_host_started = NULL");

    Assert.areEqual("11 false undefined undefined|12 true undefined undefined", unknown);
    Assert.areEqual("11 false undefined undefined|12 true 21 150", known);
    Assert.areEqual(known, later);
    Assert.areEqual("12,12", asked.join(","));
    Assert.areEqual("null null,null null", store.readAll().map(t => `${String(t.isTerminal)} ${String(t.consoleHost)}`).join(","));
  }

  private static startAsync(processes: ProcessSupervisor, folder: string): Promise<OwnedProcess> {
    return processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder, [ProgramFixture.WAIT]));
  }

  private static add(store: ProcessRecordStore, processId: number, isTerminal: boolean = false): ProcessRecord {
    return store.add("notes", processId, "tool", "/usr/bin/tool", "boot", 100, 100, 0, isTerminal);
  }

  private static connect(settings: SettingsFixture): DatabaseSync {
    return new DatabaseSync(String(settings.database.read("PRAGMA database_list")?.["file"]), { timeout: ProcessSupervisorFixture.HANG_MILLISECONDS });
  }
}
