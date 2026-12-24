/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { LeftProgram, LeftProgramEnd, type OwnedProcess, ProcessSettings, type ProcessSupervisor } from "@noldova/desktop.runtime";

import { PlatformFixture } from "../fixtures/platform.fixture.js";
import { ProcessSupervisorFixture } from "../fixtures/process-supervisor.fixture.js";
import { ProcessTableFixture } from "../fixtures/process-table.fixture.js";
import { ProgramRequestFixture } from "../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../fixtures/program.fixture.js";
import { SettingsFixture } from "../fixtures/settings.fixture.js";
import { SimulatedProcessesFixture } from "../fixtures/simulated-processes.fixture.js";
import { WindowsProcessApiFixture } from "../fixtures/windows-process-api.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class LeftProgramTests {
  private static readonly QUICK: ProcessSettings = new ProcessSettings(300, 500, 5_000, 1_000, 1_000, 20);
  private static readonly SERVER: number = 900_101;
  private static readonly SUCCESSOR: number = 900_102;
  private static readonly READS: number = 5_000;

  private static repeat(rows: () => Promise<string>): readonly (() => Promise<string>)[] {
    return Array.from({ length: LeftProgramTests.READS }, () => rows);
  }

  private static startAsync(processes: ProcessSupervisor, folder: string, program?: string): Promise<OwnedProcess> {
    return processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder, [ProgramFixture.EXIT, "0"], undefined, program));
  }

  private static async leftOfAsync(owned: OwnedProcess): Promise<LeftProgram> {
    const left = await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read.");
    if (Object.isNull(left))
      throw new Error("The program left nothing.");
    return left;
  }

  private static endOfAsync(left: LeftProgram): Promise<LeftProgramEnd> {
    return ProcessSupervisorFixture.boundAsync(left.ended, () => "What the program left did not end.");
  }

  private static async readAgainAsync(table: ProcessTableFixture): Promise<void> {
    const reads = table.reads;
    await ProcessSupervisorFixture.waitForAsync(() => table.reads > reads + 1);
  }

  private static strangerLine(owned: OwnedProcess, processId: number): string {
    return ProcessSupervisorFixture.line(owned, `It was no longer running, and nothing showed that processes ${processId} were what it started, so they were left running.`);
  }

  @TestMethod
  public async sharesAStopThatRunsAndStopsAgainOnceItEnded(): Promise<void> {
    const stops: PromiseWithResolvers<readonly number[]>[] = [];
    const left = new LeftProgram(Promise.resolve(LeftProgramEnd.Ended), () => {
      const stop = Promise.withResolvers<readonly number[]>();
      stops.push(stop);
      return stop.promise;
    });

    const first = left.stopAsync();
    const isShared = first === left.stopAsync();
    stops[0]?.resolve([7]);
    const remaining = await first;
    const second = left.stopAsync();
    stops[1]?.resolve([]);

    Assert.isTrue(isShared);
    Assert.areEqual("7", remaining.join(","));
    Assert.areEqual(0, (await second).length);
    Assert.areEqual(2, stops.length);
  }

  @TestMethod
  public async stopsAServerAProgramLeftRightAsTheProgramEndsAndDoesNothingOnASecondStop(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.create(settings);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.LEAVER]));
    const child = Number(await ProgramFixture.readLineAsync(owned));

    await owned.exited;
    await owned.stopAsync();
    Assert.isTrue(ProgramFixture.isRunning(child), "The server ended with the program that left it.");
    const left = await LeftProgramTests.leftOfAsync(owned);
    const remaining = await left.stopAsync();

    Assert.areEqual(0, remaining.length);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.isTrue(await ProgramFixture.waitForEndAsync(child, 1_000));
    Assert.areEqual(0, (await left.stopAsync()).length);
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async leavesNothingWhenTheProgramFailed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.create(settings);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.PARENT, "3"]));
    const child = Number(await ProgramFixture.readLineAsync(owned));

    const left = await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read.");

    Assert.isNull(left);
    Assert.isTrue(await ProgramFixture.waitForEndAsync(child, 1_000));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async leavesNothingWhenTheProgramWasStopped(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.create(settings);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.PARENT, ProgramFixture.WAIT]));
    await ProgramFixture.readLineAsync(owned);

    await owned.stopAsync();

    Assert.isNull(await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read."));
  }

  @TestMethod
  public async saysThatAServerThatEndedByItselfEndedOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await LeftProgramTests.leftOfAsync(owned);
    await LeftProgramTests.readAgainAsync(table);
    simulated.remove(LeftProgramTests.SERVER);

    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(String.empty, settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async stopsAServerThatRestartedUnderAParentThatStayedOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await LeftProgramTests.leftOfAsync(owned);
    simulated.add(LeftProgramTests.SUCCESSOR, leader);
    await LeftProgramTests.readAgainAsync(table);
    simulated.remove(LeftProgramTests.SERVER);
    await LeftProgramTests.readAgainAsync(table);

    const remaining = await left.stopAsync();

    Assert.areEqual(0, remaining.length);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(`-${leader} SIGTERM`, simulated.signals.join(","));
    Assert.isFalse(simulated.isAlive(LeftProgramTests.SUCCESSOR));
  }

  @TestMethod
  public async leavesAServerThatReplacedItselfBetweenTwoReadsAndSaysItIsLostOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await LeftProgramTests.leftOfAsync(owned);
    simulated.remove(LeftProgramTests.SERVER);
    simulated.add(LeftProgramTests.SUCCESSOR, leader);

    Assert.areEqual(LeftProgramEnd.Lost, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(String(LeftProgramTests.SUCCESSOR), (await left.stopAsync()).join(","));
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(LeftProgramTests.SUCCESSOR));
    Assert.areEqual(LeftProgramTests.strangerLine(owned, LeftProgramTests.SUCCESSOR), settings.diagnostics.text);
  }

  @TestMethod
  public async doesNotKillAGroupWhoseNumberWasReusedBetweenTheTwoSignalsOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    simulated.add(LeftProgramTests.SERVER, leader, true);
    const left = await LeftProgramTests.leftOfAsync(owned);

    const stopping = left.stopAsync();
    await ProcessSupervisorFixture.waitForAsync(() => simulated.signals.length > 0);
    simulated.remove(LeftProgramTests.SERVER);
    simulated.add(LeftProgramTests.SUCCESSOR, leader);
    const remaining = await stopping;

    Assert.areEqual(String(LeftProgramTests.SUCCESSOR), remaining.join(","));
    Assert.areEqual(LeftProgramEnd.Lost, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(`-${leader} SIGTERM`, simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(LeftProgramTests.SUCCESSOR));
    Assert.areEqual(LeftProgramTests.strangerLine(owned, LeftProgramTests.SUCCESSOR), settings.diagnostics.text);
  }

  @TestMethod
  public async keepsFollowingAServerThatSurvivedAStopAndStopsItAgainOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    simulated.add(LeftProgramTests.SERVER, leader, true);
    const left = await LeftProgramTests.leftOfAsync(owned);

    const remaining = await left.stopAsync();
    const listed = processes.programs.map(t => `${t.processId} ${t.hasExited}`).join(",");
    simulated.add(LeftProgramTests.SERVER, leader);
    const after = await left.stopAsync();

    Assert.areEqual(String(LeftProgramTests.SERVER), remaining.join(","));
    Assert.areEqual(`${leader} true`, listed);
    Assert.areEqual(0, after.length);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(`-${leader} SIGTERM,-${leader} SIGKILL,-${leader} SIGTERM`, simulated.signals.join(","));
    Assert.areEqual(0, processes.programs.length);
  }

  @TestMethod
  public async keepsFollowingAServerItMayNotSignalOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    simulated.fail(-leader, "SIGTERM", "denied");
    const left = await LeftProgramTests.leftOfAsync(owned);

    const remaining = await left.stopAsync();

    Assert.areEqual(String(LeftProgramTests.SERVER), remaining.join(","));
    Assert.areEqual(ProcessSupervisorFixture.line(owned, "'denied'"), settings.diagnostics.text);
    Assert.areEqual(1, processes.programs.length);
  }

  @TestMethod
  public async followsNothingWhenTheFirstReadFailsOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture([new Error("The table could not be read."), rows]);
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read.");
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.isNull(left);
    Assert.areEqual(2, table.reads);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(LeftProgramTests.SERVER));
    Assert.isTrue(settings.diagnostics.text.includes("The table could not be read."), settings.diagnostics.text);
  }

  @TestMethod
  public async followsNothingWhenNoProcessOfTheGroupStartedBeforeTheProgramEndedOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture([rows, rows], () => ProcessSupervisorFixture.LINUX.now() + 5_000);
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read.");
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.isNull(left);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(LeftProgramTests.strangerLine(owned, LeftProgramTests.SERVER), settings.diagnostics.text);
  }

  @TestMethod
  public async saysThatAGroupWithOnlyEndedProcessesEndedOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    let state = String.empty;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00${state}`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await LeftProgramTests.leftOfAsync(owned);
    state = " Z";

    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(String.empty, simulated.signals.join(","));
  }

  @TestMethod
  public async reportsAReadThatFailsAgainAndAgainOnceAndAStopThatCannotReadOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    let hasFailed = false;
    const rows = (): Promise<string> => hasFailed ? Promise.reject(new Error("The table could not be read.")) : Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await LeftProgramTests.leftOfAsync(owned);
    hasFailed = true;
    await LeftProgramTests.readAgainAsync(table);
    await LeftProgramTests.readAgainAsync(table);
    const reported = settings.diagnostics.text.split("The table could not be read.").length - 1;
    const remaining = await left.stopAsync();
    hasFailed = false;
    const after = await left.stopAsync();

    Assert.areEqual(1, reported);
    Assert.areEqual(String(LeftProgramTests.SERVER), remaining.join(","));
    Assert.areEqual(0, after.length);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
  }

  @TestMethod
  public async endsWithTheProgramsOfItsModuleOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);
    const left = await LeftProgramTests.leftOfAsync(owned);

    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(0, (await left.stopAsync()).length);
    Assert.areEqual(`-${leader} SIGTERM`, simulated.signals.join(","));
  }

  @TestMethod
  public async leavesNothingWhenTheFirstReadShowsOnlyEndedProcessesOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00 Z`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader);

    const left = await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read.");

    Assert.isNull(left);
    Assert.areEqual(1, table.reads);
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(String.empty, settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async returnsWhatStillRunsOnceAStopOfItsModuleUnderWayEndsOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve(simulated.list(t => `${t} 1 ${leader} 00:00`));
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path);
    leader = owned.processId;
    simulated.add(LeftProgramTests.SERVER, leader, true);
    const left = await LeftProgramTests.leftOfAsync(owned);

    const stopping = processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);
    await ProcessSupervisorFixture.waitForAsync(() => simulated.signals.length > 0);
    const remaining = await left.stopAsync();
    await stopping;

    Assert.areEqual(String(LeftProgramTests.SERVER), remaining.join(","));
    Assert.areEqual(LeftProgramEnd.Lost, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(String(LeftProgramTests.SERVER), (await left.stopAsync()).join(","));
    Assert.areEqual(`-${leader} SIGTERM,-${leader} SIGKILL`, simulated.signals.join(","));
  }

  @TestMethod
  public async followsWhatSeveralProgramsLeftWithOneReadOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const leaders = new Map<number, number>();
    const shifts = [0];
    const rows = (): Promise<string> => {
      const shift = shifts.pop() ?? 0;
      return Promise.resolve(simulated.list(t => `${t + shift} 1 ${leaders.get(t)} 00:00`));
    };
    const table = new ProcessTableFixture(LeftProgramTests.repeat(rows));
    const processes = ProcessSupervisorFixture.createLinux(settings, table, LeftProgramTests.QUICK);
    const lefts: LeftProgram[] = [];
    for (const server of [LeftProgramTests.SERVER, LeftProgramTests.SUCCESSOR]) {
      const owned = await LeftProgramTests.startAsync(processes, folder.path);
      leaders.set(server, owned.processId);
      simulated.add(server, owned.processId);
      lefts.push(await LeftProgramTests.leftOfAsync(owned));
    }
    await LeftProgramTests.readAgainAsync(table);

    shifts.push(100);
    const ends = await Promise.all(lefts.map(t => LeftProgramTests.endOfAsync(t)));

    Assert.areEqual(`${LeftProgramEnd.Lost},${LeftProgramEnd.Lost}`, ends.join(","));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(String.empty, simulated.signals.join(","));
  }

  @TestMethod
  public async leavesNothingWhenItsJobEmptiesRightAfterTheProgramOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    const rows = `${LeftProgramTests.SERVER}\t900399\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\server.exe`;
    let listingsAfterRead = 0;
    windows.rest = () => rows;
    windows.held = [LeftProgramTests.SERVER];
    windows.onJobListing = () => {
      if (windows.listings > 0 && ++listingsAfterRead === 2)
        simulated.remove(LeftProgramTests.SERVER);
    };
    simulated.add(LeftProgramTests.SERVER, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path, program);

    const left = await ProcessSupervisorFixture.boundAsync(owned.left, () => "What the program left was not read.");

    Assert.isNull(left);
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async keepsFollowingAJobItCouldNotReadOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    const rows = `${LeftProgramTests.SERVER}\t900399\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\server.exe`;
    windows.rest = () => rows;
    windows.held = [LeftProgramTests.SERVER];
    simulated.add(LeftProgramTests.SERVER, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path, program);
    const left = await LeftProgramTests.leftOfAsync(owned);

    windows.jobListingFailure = new Error("The job could not be read.");
    await ProcessSupervisorFixture.waitForAsync(() => settings.diagnostics.text.includes("The job could not be read."));
    const listed = processes.programs.length;
    windows.jobListingFailure = null;
    simulated.remove(LeftProgramTests.SERVER);

    Assert.areEqual(1, listed);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.openHandles);
  }

  @TestMethod
  public async keepsFollowingWhatSurvivedAStopUntilItsJobIsEmptyOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    const rows = `${LeftProgramTests.SERVER}\t900399\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\server.exe`;
    windows.rest = () => rows;
    windows.held = [LeftProgramTests.SERVER];
    simulated.add(LeftProgramTests.SERVER, 0, true);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path, program);

    const left = await LeftProgramTests.leftOfAsync(owned);
    const remaining = await left.stopAsync();
    const listed = processes.programs.map(t => `${t.processId} ${t.hasExited}`).join(",");
    simulated.remove(LeftProgramTests.SERVER);

    Assert.areEqual(String(LeftProgramTests.SERVER), remaining.join(","));
    Assert.areEqual(`${owned.processId} true`, listed);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async endsWhatItsJobHoldsOnAStopOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    const rows = `${LeftProgramTests.SERVER}\t900399\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\server.exe`;
    windows.rest = () => rows;
    windows.held = [LeftProgramTests.SERVER];
    simulated.add(LeftProgramTests.SERVER, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, LeftProgramTests.QUICK);
    const owned = await LeftProgramTests.startAsync(processes, folder.path, program);

    const left = await LeftProgramTests.leftOfAsync(owned);
    const remaining = await left.stopAsync();

    Assert.areEqual(0, remaining.length);
    Assert.areEqual(LeftProgramEnd.Ended, await LeftProgramTests.endOfAsync(left));
    Assert.areEqual(`${LeftProgramTests.SERVER} SIGKILL`, simulated.signals.join(","));
    Assert.areEqual(0, windows.openHandles);
  }
}
