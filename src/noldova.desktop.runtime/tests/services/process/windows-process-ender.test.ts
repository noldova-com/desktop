/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { PosixProcessApi, ProcessClock, ProcessExit, ProcessSettings } from "@noldova/desktop.runtime";

import { ProcessClockFixture } from "../../fixtures/process-clock.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProcessTableFixture } from "../../fixtures/process-table.fixture.js";
import { ProgramRequestFixture } from "../../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { SimulatedProcessesFixture } from "../../fixtures/simulated-processes.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TerminalConsoleFixture } from "../../fixtures/terminal-console.fixture.js";
import { TestStepFixture } from "../../fixtures/test-step.fixture.js";
import { VirtualTimeFixture } from "../../fixtures/virtual-time.fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";

@TestClass
export class WindowsProcessEnderTests {
  private static addOpened(terminal: TerminalConsoleFixture): void {
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.SHELL, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.WINDOWED_PROGRAM);
    terminal.add(TerminalConsoleFixture.LAUNCHED, TerminalConsoleFixture.WINDOWED, 3, TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.OTHER_WINDOW, TerminalConsoleFixture.OTHER_HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
  }

  @TestMethod
  public async putsAProgramInAJobThatHoldsWhatItStartsBeforeItRecordsItOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture([String.empty]);
    const recorded: string[] = [];
    let hasTicked: boolean | null = null;
    windows.onAssign = () => recorded.push(`${settings.database.readAll(ProcessSupervisorFixture.RECORDS).length} ${hasTicked}`);
    const clock = ProcessClock.create("win32");
    const now = clock.now.bind(clock);
    clock.now = (): number => {
      if (Object.isNull(hasTicked)) {
        hasTicked = false;
        process.nextTick(() => hasTicked = true);
      }
      return now();
    };
    const processes = ProcessSupervisorFixture.create(settings, "win32", { SystemRoot: ProcessSupervisorFixture.SYSTEM_ROOT }, PosixProcessApi.create("win32"), clock, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    await ProgramFixture.readLineAsync(owned);

    const exit = await owned.stopAsync();

    Assert.areEqual("0 false", recorded.join(","));
    Assert.areEqual("true", windows.createdJobs.join(","));
    Assert.isTrue(exit.isClean);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async readsTheTableOnceWithoutStartingAProgramForAProgramThatExitsWhenItsInputClosesAndLeftNothingOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture([String.empty]);
    const table = new ProcessTableFixture([]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, table, ProcessSupervisorFixture.CLEAN_EXIT_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    simulated.own(owned.processId);
    await ProgramFixture.readLineAsync(owned);

    const exit = await owned.stopAsync();

    Assert.isTrue(exit.isClean);
    Assert.areEqual(1, windows.listings);
    Assert.areEqual(0, table.reads);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(String.empty, settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async killsAProgramThatKeepsRunningAfterItsInputClosesBeforeWhatItStartedOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    let started = 0;
    const windows = new WindowsProcessApiFixture([
      () => [
        `${leader}\t900201\t${started}\t${program}`,
        `${900_201}\t${leader}\t${started}\t${program}`
      ].join("\n")
    ]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.STUBBORN], undefined, program));
    leader = owned.processId;
    started = await ProcessSupervisorFixture.readStartedAsync(settings);
    simulated.own(leader);
    simulated.add(900_201, 0);
    await ProgramFixture.readLineAsync(owned);
    owned.input.end();

    const exit = await owned.stopAsync();

    Assert.isFalse(exit.isClean);
    Assert.areEqual(`${leader} SIGKILL,900201 SIGKILL`, simulated.signals.join(","));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, `It did not end within the grace period, so processes ${leader}, 900201 were ended forcefully.`), settings.diagnostics.text);
  }

  @TestMethod
  public async letsWhatAProgramStartedEndWithinTheRestOfTheGraceOnceTheProgramHasExitedOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    let started = 0;
    let looks = 0;
    const windows = new WindowsProcessApiFixture();
    windows.rest = () => {
      looks++;
      if (looks === 2)
        simulated.remove(900_201);
      return simulated.isAlive(900_201) ? `${900_201}\t${leader}\t${started + 1}\tC:\\job.exe` : String.empty;
    };
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.CLEAN_EXIT_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    leader = owned.processId;
    started = await ProcessSupervisorFixture.readStartedAsync(settings);
    simulated.own(leader);
    simulated.add(900_201, 0);
    await ProgramFixture.readLineAsync(owned);

    const exit = await owned.stopAsync();

    Assert.isTrue(exit.isClean);
    Assert.areEqual(2, looks);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async endsAStopThatTakesEveryWaitWithinTheStopLimitOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const limits = new ProcessSettings(300, 600);
    let leader = 0;
    let started = 0;
    const windows = new WindowsProcessApiFixture();
    windows.rest = () => [
      `${leader}\t900201\t${started}\t${program}`,
      `${900_201}\t${leader}\t${started}\t${program}`,
      ...simulated.signals.length === 0 ? [] : [`${900_202}\t${leader}\t${started}\t${program}`]
    ].join("\n");
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, limits);
    const steps = new TestStepFixture();
    const owned = await steps.runAsync("starting the program", () => ProcessSupervisorFixture.boundAsync(
      processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.STUBBORN], undefined, program)),
      () => "Starting the program: it did not start."));
    leader = owned.processId;
    started = await ProcessSupervisorFixture.readStartedAsync(settings);
    simulated.add(leader, 0, true);
    simulated.add(900_201, 0, true);
    simulated.add(900_202, 0, true);
    try {
      await steps.runAsync("reading the program's first line", () => ProcessSupervisorFixture.boundAsync(ProgramFixture.readLineAsync(owned),
        () => `Reading the program's first line: process ${leader} printed none.`));
      const took = await steps.runAsync("stopping the module's programs", async () => {
        using time = new VirtualTimeFixture();
        await ProcessSupervisorFixture.boundAsync(processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE),
          () => `Stopping the module's programs: the stop of process ${leader} did not return.`);
        return time.elapsed;
      });

      Assert.areEqual(`${leader} SIGKILL,900201 SIGKILL,900202 SIGKILL`, simulated.signals.filter(t => t.endsWith("SIGKILL")).join(","));
      Assert.areEqual(limits.stopLimit, took);
    }
    finally {
      simulated.own(leader);
      if (!owned.hasExited) {
        process.kill(leader, "SIGKILL");
      }
      await steps.runAsync("ending the program", () => ProcessSupervisorFixture.boundAsync(owned.exited,
        () => `Ending the program: process ${leader} still ran after SIGKILL.`));
    }
  }

  @TestMethod
  public async hasEndedAProgramItKilledOnceItsModulesStopReturnsWhenWindowsReportsItGoneBeforeNodeDoes(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    let started = 0;
    const windows = new WindowsProcessApiFixture([() => `${leader}\t900201\t${started}\t${program}`]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, new ProcessTableFixture([]), new ProcessSettings(300, 5_000));
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.STUBBORN], undefined, program));
    leader = owned.processId;
    started = await ProcessSupervisorFixture.readStartedAsync(settings);
    simulated.endLate(leader, 100);
    await ProgramFixture.readLineAsync(owned);

    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.isTrue(owned.hasExited);
    Assert.areEqual(`${leader} SIGKILL`, simulated.signals.join(","));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, `It did not end within the grace period, so processes ${leader} were ended forcefully.`), settings.diagnostics.text);
  }

  @TestMethod
  public async killsWhatARunningProgramMissingFromTheTableStartedOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    const clock = new ProcessClockFixture(Date.now());
    const windows = new WindowsProcessApiFixture([() => `${900_211}\t${leader}\t${clock.time}\tC:\\child.exe`]);
    windows.rest = () => {
      mock.timers.reset();
      return String.empty;
    };
    const processes = ProcessSupervisorFixture.create(
      settings, "win32", { SystemRoot: ProcessSupervisorFixture.SYSTEM_ROOT }, new ProcessTableFixture([]), clock, windows, ProcessSupervisorFixture.SIMULATED_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.STUBBORN], undefined, program));
    leader = owned.processId;
    simulated.own(leader);
    simulated.add(900_211, 0);
    await ProgramFixture.readLineAsync(owned);
    const listings = windows.listings;

    mock.timers.enable({ apis: ["Date"], now: Date.now() });
    let signals: string;
    let exit: ProcessExit;
    try {
      const stopping = owned.stopAsync();
      await ProcessSupervisorFixture.waitForAsync(() => settings.diagnostics.text.length > 0);
      signals = simulated.signals.join(",");
      process.kill(leader, "SIGKILL");
      exit = await stopping;
    }
    finally {
      mock.timers.reset();
    }

    Assert.isFalse(exit.isClean);
    Assert.areEqual(2, windows.listings - listings);
    Assert.areEqual("900211 SIGKILL", signals);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900211 were ended forcefully."), settings.diagnostics.text);
  }

  @TestMethod
  public async endsWhatAGoneProgramStartedOnlyUntilAnotherProcessTookItsIdOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const now = ProcessSupervisorFixture.WINDOWS.now();
    settings.database.run(
      ProcessSupervisorFixture.INSERT, "notes", 900_701, "tool", "C:\\Tools\\tool.exe", ProcessSupervisorFixture.WINDOWS.boot, now - 10_000, now - 10_000, now - 3_000,
      ProcessSupervisorFixture.WINDOWS.offset());
    for (const processId of [900_701, 900_702, 900_703, 900_704, 900_705])
      simulated.add(processId, 0);
    const windows = new WindowsProcessApiFixture([[
      `900701\t1\t${now - 5_000}\tC:\\Tools\\tool.exe`,
      `900702\t900701\t${now - 5_001}\tC:\\Tools\\child.exe`,
      `900703\t900701\t${now - 4_000}\tC:\\Tools\\child.exe`,
      `900704\t900701\t${now - 5_000}\tC:\\Other\\child.exe`,
      `900705\t900701\t${now - 1_000}\tC:\\Other\\child.exe`
    ].join("\n")]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);

    await processes.cleanUpAsync();

    Assert.areEqual("900702 SIGKILL", simulated.signals.join(","));
    Assert.isTrue([900_701, 900_703, 900_704, 900_705].every(t => simulated.isAlive(t)));
    Assert.areEqual(
      "The module notes's program tool (process 900701): An earlier runtime left processes 900702 running, so they were ended.\n",
      settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async leavesAloneAnEarlierBootsProgramAndWhatAnEndedProgramsIdParentsOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const clock = ProcessSupervisorFixture.WINDOWS;
    const now = clock.now();
    const seen = now - 1_000;
    const executable = "C:\\Tools\\tool.exe";
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 900_501, "tool", executable, String(Number(clock.boot) - 86_400), now, now, now, clock.offset());
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 900_502, "tool", executable, clock.boot, seen, seen, seen, clock.offset());
    for (const processId of [900_501, 900_503, 900_504])
      simulated.add(processId, 0);
    const windows = new WindowsProcessApiFixture([[
      `900501\t1\t${now}\t${executable}`,
      `900503\t900502\t${seen - ProcessSupervisorFixture.HOUR}\tC:\\Windows\\explorer.exe`,
      `900504\t900502\t${seen + 51}\tC:\\Tools\\child.exe`
    ].join("\n")]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);

    await processes.cleanUpAsync();

    Assert.areEqual(1, windows.listings);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(900_501) && simulated.isAlive(900_503) && simulated.isAlive(900_504));
    Assert.areEqual(
      "The module notes's program tool (process 900502): It was no longer running, and nothing showed that processes 900504 were what it started, so they were left running.\n",
      settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async leavesWhatAProcessThatTookAGoneProgramsIdStartedAfterThatProcessExitedOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const clock = ProcessSupervisorFixture.WINDOWS;
    const now = clock.now();
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 900_811, "tool", "C:\\Tools\\tool.exe", clock.boot, now - 10_000, now - 10_000, now - 5_000, clock.offset());
    for (const processId of [900_812, 900_813, 900_814])
      simulated.add(processId, 0);
    const windows = new WindowsProcessApiFixture([[
      `900812\t900811\t${now - 6_000}\tC:\\Tools\\child.exe`,
      `900813\t900811\t${now - 2_000}\tC:\\Other\\holder-child.exe`,
      `900814\t900813\t${now - 1_000}\tC:\\Other\\grandchild.exe`
    ].join("\n")]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);

    await processes.cleanUpAsync();

    Assert.areEqual("900812 SIGKILL", simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(900_813) && simulated.isAlive(900_814));
    Assert.areEqual(
      "The module notes's program tool (process 900811): An earlier runtime left processes 900812 running, so they were ended.\n" +
      "The module notes's program tool (process 900811): It was no longer running, and nothing showed that processes 900813, 900814 were what it started, so they were left running.\n",
      settings.diagnostics.text);
  }

  @TestMethod
  public async forgetsAProgramThatExitsOnItsOwnOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "4"], undefined, program));

    const exit = await owned.exited;
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);
    const stopped = await owned.stopAsync();

    Assert.areEqual(4, exit.code);
    Assert.areEqual(exit, stopped);
    Assert.areEqual(0, windows.listings);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async forgetsAProgramThatExitedCleanlyWhileWindowsStillListsItInItsJobOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    windows.listsExited = true;
    let processId = 0;
    windows.rest = () => `${processId}\t${process.pid}\t${ProcessSupervisorFixture.WINDOWS.now()}\t${program}`;
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));
    processId = owned.processId;

    await owned.exited;
    await owned.left;
    await ProcessSupervisorFixture.recordsRemovedAsync(settings);

    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.listings);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async removesTheRecordOfAProgramWhoseExitWindowsReportsJustAfterNodesWhileItsJobStillListsIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    windows.listsExited = true;
    let processId = 0;
    windows.rest = () => `${processId}\t${process.pid}\t${ProcessSupervisorFixture.WINDOWS.now()}\t${program}`;
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.HANG_GUARD_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));
    processId = owned.processId;
    windows.unseenExits.set(processId, 2);

    await owned.exited;
    await owned.left;
    await ProcessSupervisorFixture.recordsRemovedAsync(settings);

    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.unseenExits.get(processId));
    Assert.areEqual(0, windows.listings);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async endsOnlyTheLeftoversRunByTheirRecordedProgramOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const recorded = ProcessSupervisorFixture.WINDOWS.now() - 2 * ProcessSupervisorFixture.HOUR;
    const records: [number, string][] = [[900_301, "C:\\Tools\\Tool.EXE"], [900_302, "C:\\Tools\\tool.exe"], [900_305, "C:\\Tools\\tool.exe"], [900_306, "C:\\Tools\\tool.exe"]];
    for (const [processId, executable] of records) {
      settings.database.run(
        ProcessSupervisorFixture.INSERT, "notes", processId, "tool", executable, ProcessSupervisorFixture.WINDOWS.boot, recorded, recorded, recorded,
        ProcessSupervisorFixture.WINDOWS.offset());
      simulated.add(processId, 0);
    }
    const windows = new WindowsProcessApiFixture([[
      `900301\t1\t${recorded}\tc:/tools/tool.exe`,
      `900302\t1\t${recorded}\t`,
      `900305\t1\t${recorded}\tC:\\Other\\tool.exe`,
      `900306\t1\t${recorded + ProcessSupervisorFixture.HOUR}\tC:\\Tools\\tool.exe`
    ].join("\n")]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);

    await processes.cleanUpAsync();

    Assert.areEqual("900301 SIGKILL", simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(900_302) && simulated.isAlive(900_305) && simulated.isAlive(900_306));
    Assert.areEqual("The module notes's program tool (process 900301): An earlier runtime left processes 900301 running, so they were ended.\n", settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async logsATableReadThatFailsAndKeepsTheRecordsOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const clock = ProcessSupervisorFixture.WINDOWS;
    const now = clock.now();
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 900_901, "tool", "C:\\Tools\\tool.exe", clock.boot, now, now, now, clock.offset());
    const windows = new WindowsProcessApiFixture([new Error("The process snapshot failed with Windows error 8.")]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);

    await processes.cleanUpAsync();

    Assert.areEqual(1, windows.listings);
    Assert.isTrue(settings.diagnostics.text.startsWith("The module notes's program tool (process 900901): Error: The process snapshot failed with Windows error 8."), settings.diagnostics.text);
    Assert.areEqual(1, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async endsAProcessItsJobHoldsThoughNothingInTheTableTiesItToTheProgramOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    let started = 0;
    const windows = new WindowsProcessApiFixture([
      () => [
        `${leader}\t1\t${started}\t${program}`,
        `${900_302}\t${900_399}\t${started - 1}\tC:\\orphan.exe`
      ].join("\n")
    ]);
    windows.held = [900_302];
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.STUBBORN], undefined, program));
    leader = owned.processId;
    started = await ProcessSupervisorFixture.readStartedAsync(settings);
    simulated.own(leader);
    simulated.add(900_302, 0);
    await ProgramFixture.readLineAsync(owned);
    owned.input.end();

    const exit = await owned.stopAsync();

    Assert.isFalse(exit.isClean);
    Assert.areEqual(`${leader} SIGKILL,900302 SIGKILL`, simulated.signals.join(","));
    Assert.isFalse(simulated.isAlive(900_302));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, `It did not end within the grace period, so processes ${leader}, 900302 were ended forcefully.`), settings.diagnostics.text);
  }

  @TestMethod
  public async keepsAProgramThatExitedCleanlyWhileItsJobHoldsAProcessAndEndsThatProcessAtStopOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const rows = `${900_303}\t${900_399}\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\helper.exe`;
    const windows = new WindowsProcessApiFixture([rows, rows]);
    windows.held = [900_303];
    simulated.add(900_303, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));

    await owned.exited;
    await ProcessSupervisorFixture.programExitedAsync(processes);
    const listed = processes.programs.map(t => `${t.processId} ${t.hasExited}`).join(",");
    const signals = simulated.signals.join(",");
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(`${owned.processId} true`, listed);
    Assert.areEqual(String.empty, signals);
    Assert.areEqual("900303 SIGKILL", simulated.signals.join(","));
    Assert.areEqual(3, windows.listings);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900303 were ended forcefully."), settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async releasesAKeptProgramAndRemovesItsRecordOnceWhatItsJobHeldEndsWithinTheEndWaitOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const rows = `${900_308}\t${900_399}\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\Windows\\System32\\conhost.exe`;
    const windows = new WindowsProcessApiFixture([rows]);
    windows.held = [900_308];
    simulated.add(900_308, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.HANG_GUARD_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));

    await owned.exited;
    await ProcessSupervisorFixture.programExitedAsync(processes);
    const listed = processes.programs.map(t => `${t.processId} ${t.hasExited}`).join(",");
    await processes.saveRecordsAsync();
    simulated.remove(900_308);
    await ProcessSupervisorFixture.recordsRemovedAsync(settings);

    Assert.areEqual(`${owned.processId} true`, listed);
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(String.empty, simulated.signals.join(","));
    Assert.areEqual(1, windows.listings);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async endsAKeptProgramOnAStopWithoutWaitingForItsJobToEmptyOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const rows = `${900_310}\t${900_399}\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\helper.exe`;
    const windows = new WindowsProcessApiFixture([rows, rows]);
    windows.held = [900_310];
    simulated.add(900_310, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.HANG_GUARD_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));

    await owned.exited;
    await ProcessSupervisorFixture.programExitedAsync(processes);
    let isStopped = false;
    const stopping = processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE).then(() => {
      isStopped = true;
    });
    await ProcessSupervisorFixture.waitForAsync(() => isStopped, () => "The stop waited for the kept program's release.");
    await stopping;

    Assert.areEqual("900310 SIGKILL", simulated.signals.join(","));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900310 were ended forcefully."), settings.diagnostics.text);
  }

  @TestMethod
  public async keepsAProgramWhoseJobStillHoldsAProcessAfterTheEndWaitUntilItsPartStopsOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const rows = `${900_311}\t${900_399}\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\helper.exe`;
    const windows = new WindowsProcessApiFixture([rows, rows]);
    windows.held = [900_311];
    simulated.add(900_311, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.HANG_GUARD_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));

    await owned.exited;
    await ProcessSupervisorFixture.programExitedAsync(processes);
    let isPastEndWait = false;
    mock.timers.enable({ apis: ["Date"], now: Date.now() });
    try {
      windows.onJobListing = () => {
        if (!isPastEndWait)
          mock.timers.tick(ProcessSupervisorFixture.HANG_GUARD_LIMITS.endMilliseconds);
        isPastEndWait = true;
      };
      await ProcessSupervisorFixture.waitForAsync(() => isPastEndWait);
    }
    finally {
      windows.onJobListing = () => undefined;
      mock.timers.reset();
    }
    const kept = processes.programs.map(t => `${t.processId} ${t.hasExited}`).join(",");
    const records = (await ProcessSupervisorFixture.recordsAsync(settings)).length;
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(`${owned.processId} true`, kept);
    Assert.areEqual(1, records);
    Assert.areEqual("900311 SIGKILL", simulated.signals.join(","));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async reportsAKeptProgramWhoseJobItCannotListWhileItWaitsForTheJobToEmptyOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const rows = `${900_309}\t${900_399}\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\helper.exe`;
    const windows = new WindowsProcessApiFixture([rows, rows]);
    windows.held = [900_309];
    simulated.add(900_309, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.HANG_GUARD_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "0"], undefined, program));

    await owned.exited;
    await ProcessSupervisorFixture.programExitedAsync(processes);
    windows.jobListingFailure = new Error("The job could not be listed.");
    await ProcessSupervisorFixture.waitForAsync(() => settings.diagnostics.text.includes("The job could not be listed."));
    windows.jobListingFailure = null;
    const listed = processes.programs.map(t => `${t.processId} ${t.hasExited}`).join(",");
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(`${owned.processId} true`, listed);
    Assert.areEqual("900309 SIGKILL", simulated.signals.join(","));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async endsWhatItsJobHoldsAtOnceWhenAProgramExitsWithAnErrorOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture([`${900_304}\t${900_399}\t${ProcessSupervisorFixture.WINDOWS.now()}\tC:\\helper.exe`]);
    windows.held = [900_304];
    simulated.add(900_304, 0);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "3"], undefined, program));

    const exit = await owned.exited;
    await owned.left;
    await ProcessSupervisorFixture.recordsRemovedAsync(settings);

    Assert.areEqual(3, exit.code);
    Assert.areEqual("900304 SIGKILL", simulated.signals.join(","));
    Assert.areEqual("0,1", windows.jobListings.join(","));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900304 were ended forcefully."), settings.diagnostics.text);
  }

  @TestMethod
  public async reportsAProgramWindowsWouldNotPutInAJobAndStillEndsItOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture([String.empty]);
    windows.assignmentError = 8;
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.CLEAN_EXIT_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    await ProgramFixture.readLineAsync(owned);

    const exit = await owned.stopAsync();

    Assert.isTrue(exit.isClean);
    Assert.areEqual(0, windows.openHandles);
    Assert.isTrue(settings.diagnostics.text.startsWith(ProcessSupervisorFixture.line(owned, String.empty).trimEnd()), settings.diagnostics.text);
    Assert.isTrue(
      settings.diagnostics.text.includes(`Process ${owned.processId} could not be put in a job of its own, with Windows error 8, so what it starts is found only by its parent.`),
      settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async forgetsAProgramWindowsWouldNotPutInAJobOnceItExitsOnItsOwnOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const windows = new WindowsProcessApiFixture();
    windows.assignmentError = 8;
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    await ProgramFixture.readLineAsync(owned);

    owned.input.end();
    const exit = await owned.exited;
    await owned.left;
    await ProcessSupervisorFixture.recordsRemovedAsync(settings);

    Assert.isTrue(exit.isClean);
    Assert.areEqual(0, windows.listings);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(0, processes.programs.length);
    Assert.isTrue(settings.diagnostics.text.includes("with Windows error 8"), settings.diagnostics.text);
  }

  @TestMethod
  public async endsOnlyTheProgramsOfATerminalsOwnConsoleThatOutliveItOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2);
    terminal.add(TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.ENDED_PARENT, 2);
    terminal.add(TerminalConsoleFixture.OTHER_WINDOW, TerminalConsoleFixture.OTHER_HOST, 2);
    terminal.add(TerminalConsoleFixture.DETACHED, null, 2);
    terminal.add(TerminalConsoleFixture.EARLIER, TerminalConsoleFixture.HOST, -1);

    const ending = await terminal.stopAsync();

    Assert.areEqual(String(TerminalConsoleFixture.PROGRAM), ending.forced.join(","));
    Assert.areEqual(`${TerminalConsoleFixture.PROGRAM} SIGKILL`, terminal.signals);
    Assert.areEqual(0, terminal.windows.openHandles);
  }

  @TestMethod
  public async letsAProgramOfATerminalsConsoleEndByItselfWithinTheGraceOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2);
    terminal.onListing = count => {
      if (count === 2) {
        terminal.remove(TerminalConsoleFixture.PROGRAM);
        terminal.remove(TerminalConsoleFixture.HOST);
      }
    };

    const ending = await terminal.stopAsync();

    Assert.areEqual(0, ending.forced.length);
    Assert.areEqual(String.empty, terminal.signals);
    Assert.areEqual(2, terminal.windows.listings);
  }

  @TestMethod
  public async leavesTheAppsAProgramOfATerminalsConsoleLaunchesButEndsAConsoleProgramItStartsWhileItIsEndedOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2);
    terminal.add(TerminalConsoleFixture.LAUNCHED, TerminalConsoleFixture.PROGRAM, 3, TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.WINDOWED_PROGRAM);
    terminal.onListing = () => {
      if (terminal.signals === String.empty)
        return;
      terminal.add(TerminalConsoleFixture.LATE, TerminalConsoleFixture.PROGRAM, 4, TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.CONSOLE_PROGRAM);
      terminal.add(TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.PROGRAM, 4, TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.WINDOWED_PROGRAM);
    };

    const ending = await terminal.stopAsync();

    Assert.areEqual(`${TerminalConsoleFixture.PROGRAM},${TerminalConsoleFixture.LATE}`, ending.forced.join(","));
    Assert.areEqual(`${TerminalConsoleFixture.PROGRAM} SIGKILL,${TerminalConsoleFixture.LATE} SIGKILL`, terminal.signals);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async endsTheConsoleProgramsATerminalsShellStartedAndLeavesItsAppsOpenOnWindows(keepsShell: boolean): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.keepsShell = keepsShell;
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.SHELL, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.WINDOWED_PROGRAM);
    terminal.add(TerminalConsoleFixture.LAUNCHED, TerminalConsoleFixture.WINDOWED, 3, TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.OTHER_WINDOW, TerminalConsoleFixture.OTHER_HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.DETACHED, null, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.UNKNOWN, TerminalConsoleFixture.SHELL, 2, TerminalConsoleFixture.SHELL);
    const ended = [...keepsShell ? [TerminalConsoleFixture.SHELL] : [], TerminalConsoleFixture.PROGRAM];

    const ending = await terminal.stopAsync();

    Assert.areEqual(ended.join(","), ending.forced.join(","));
    Assert.areEqual(ended.map(t => `${t} SIGKILL`).join(","), terminal.signals);
    Assert.areEqual(0, ending.left.length);
    Assert.areEqual(0, terminal.windows.openHandles);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async endsATerminalsConsoleProgramsAndLeavesItsAppsOpenWhenItCleansUpOnWindows(keepsShell: boolean): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.keepsShell = keepsShell;
    WindowsProcessEnderTests.addOpened(terminal);
    terminal.add(TerminalConsoleFixture.STARTING, TerminalConsoleFixture.SHELL, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.add(TerminalConsoleFixture.EARLIER, TerminalConsoleFixture.HOST, 3);
    terminal.add(TerminalConsoleFixture.LATE, TerminalConsoleFixture.HOST, TerminalConsoleFixture.SEEN_STEP + 10);
    const ended = [...keepsShell ? [TerminalConsoleFixture.SHELL] : [], TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.STARTING, TerminalConsoleFixture.EARLIER,
      TerminalConsoleFixture.LATE];

    const ending = await terminal.cleanUpAsync();

    Assert.areEqual(ended.join(","), ending.forced.join(","));
    Assert.areEqual(ended.map(t => `${t} SIGKILL`).join(","), terminal.signals);
    Assert.areEqual(0, ending.left.length);
    Assert.areEqual(0, terminal.windows.openHandles);
  }

  @TestMethod
  public async leavesTheAppsATerminalsProgramLaunchesWhileACleanUpEndsItOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.onListing = () => {
      if (terminal.signals === String.empty)
        return;
      terminal.add(TerminalConsoleFixture.LATE, TerminalConsoleFixture.PROGRAM, 4, TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.CONSOLE_PROGRAM);
      terminal.add(TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.PROGRAM, 4, TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.WINDOWED_PROGRAM);
    };

    const ending = await terminal.cleanUpAsync();

    Assert.areEqual(`${TerminalConsoleFixture.PROGRAM},${TerminalConsoleFixture.LATE}`, ending.forced.join(","));
  }

  @TestMethod
  @TestData(true, 0)
  @TestData(true, 1)
  @TestData(false, 0)
  public async leavesWhatATerminalStartedWhenItsConsolesHostIsNotKnownForCertainOnWindows(knowsHost: boolean, hostStep: number): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    WindowsProcessEnderTests.addOpened(terminal);

    const ending = await terminal.cleanUpAsync(true, knowsHost, hostStep);

    Assert.areEqual(knowsHost && hostStep === 0 ? `${TerminalConsoleFixture.PROGRAM} SIGKILL` : String.empty, terminal.signals);
    Assert.areEqual(0, ending.left.length);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async leavesAndTellsWhatAProgramStartedWhoseRecordDoesNotSayWhetherItWasATerminalOnWindows(keepsShell: boolean): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.keepsShell = keepsShell;
    WindowsProcessEnderTests.addOpened(terminal);

    const ending = await terminal.cleanUpAsync(null, false);

    Assert.areEqual(keepsShell ? `${TerminalConsoleFixture.SHELL} SIGKILL` : String.empty, terminal.signals);
    Assert.areEqual([TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.LAUNCHED, TerminalConsoleFixture.OTHER_WINDOW].join(","), ending.left.join(","));
  }

  @TestMethod
  public async endsEverythingAProgramWithoutATerminalStartedWhenItCleansUpOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    WindowsProcessEnderTests.addOpened(terminal);

    const ending = await terminal.cleanUpAsync(false, false);

    Assert.areEqual([TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.LAUNCHED, TerminalConsoleFixture.OTHER_WINDOW].join(","), ending.forced.join(","));
  }

  @TestMethod
  @TestData("terminal", TerminalConsoleFixture.HOST)
  @TestData("program", null)
  @TestData("terminal whose shell has ended", null)
  @TestData("terminal whose shell is still starting", null)
  public tellsOnlyARunningTerminalsConsoleHostOnWindows(what: string, expected: number | null): void {
    using terminal = new TerminalConsoleFixture();
    terminal.endsShellFirst = what === "terminal whose shell has ended";
    if (what === "terminal whose shell is still starting") {
      terminal.add(TerminalConsoleFixture.EARLIER, null, -5);
      terminal.windows.consoleHosts.set(TerminalConsoleFixture.SHELL, TerminalConsoleFixture.EARLIER);
    }

    const host = terminal.findConsoleHost(what === "program");

    Assert.areEqual(expected, host?.processId ?? null);
    Assert.areEqual(Object.isNull(expected), Object.isNull(host));
  }

  @TestMethod
  public async doesNotWaitForTheAppsATerminalsShellStartedOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.WINDOWED, TerminalConsoleFixture.SHELL, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.WINDOWED_PROGRAM);
    terminal.add(TerminalConsoleFixture.OTHER_WINDOW, TerminalConsoleFixture.OTHER_HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.onClose = () => terminal.remove(TerminalConsoleFixture.HOST);

    const ending = await terminal.stopAsync();

    Assert.areEqual(0, ending.forced.length);
    Assert.areEqual(String.empty, terminal.signals);
    Assert.areEqual(1, terminal.windows.listings);
    Assert.areEqual(0, terminal.waited);
  }

  @TestMethod
  @TestData("it stays without a console")
  @TestData("it gets a window of its own")
  @TestData("it ends by itself")
  public async waitsForAConsoleProgramThatIsStillStartingNoLongerThanTheGraceOnWindows(what: string): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.STARTING, TerminalConsoleFixture.SHELL, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.onClose = () => terminal.remove(TerminalConsoleFixture.HOST);
    terminal.onListing = count => {
      if (count === 2 && what === "it gets a window of its own")
        terminal.add(TerminalConsoleFixture.STARTING, TerminalConsoleFixture.OTHER_HOST, 2, TerminalConsoleFixture.SHELL, TerminalConsoleFixture.CONSOLE_PROGRAM);
      if (count === 2 && what === "it ends by itself")
        terminal.remove(TerminalConsoleFixture.STARTING);
    };
    const isEnded = what === "it stays without a console";

    const ending = await terminal.stopAsync();

    Assert.areEqual(isEnded ? String(TerminalConsoleFixture.STARTING) : String.empty, ending.forced.join(","));
    Assert.areEqual(isEnded ? `${TerminalConsoleFixture.STARTING} SIGKILL` : String.empty, terminal.signals);
    Assert.areEqual(isEnded, terminal.windows.listings > 2);
    Assert.areEqual(isEnded, terminal.waited >= TerminalConsoleFixture.GRACE);
  }

  @TestMethod
  public async endsAProgramThatReachesATerminalsConsoleOnlyAfterItsShellHasEndedOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.ENDED_PARENT, 2, TerminalConsoleFixture.ENDED_PARENT, TerminalConsoleFixture.CONSOLE_PROGRAM);
    terminal.onListing = count => {
      if (count === 2)
        terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2);
    };

    const ending = await terminal.stopAsync();

    Assert.areEqual(String(TerminalConsoleFixture.PROGRAM), ending.forced.join(","));
    Assert.areEqual(`${TerminalConsoleFixture.PROGRAM} SIGKILL`, terminal.signals);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async doesNotWaitForAConsoleHostThatOnlyAProgramWhichLetGoOfItKeepsRunningOnWindows(holdsExit: boolean): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.grace = 3_000;
    terminal.holdsExit = holdsExit;
    terminal.add(TerminalConsoleFixture.DETACHED, null, 2, TerminalConsoleFixture.ENDED_PARENT, TerminalConsoleFixture.CONSOLE_PROGRAM);

    const ending = await terminal.stopAsync();

    Assert.areEqual(0, ending.forced.length);
    Assert.areEqual(String.empty, terminal.signals);
    Assert.areEqual(holdsExit, !Object.isNull(terminal.releasedAt));
    Assert.isTrue(terminal.waited <= 500, `The stop waited ${terminal.waited} ms in virtual time.`);
    Assert.areEqual(0, terminal.windows.openHandles);
  }

  @TestMethod
  public async releasesTheOutputOnlyOnceNoProgramIsOnTheConsoleOrOnItsWayThereInTwoReadsInARowOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.grace = 3_000;
    terminal.holdsExit = true;
    let releasedBefore = false;
    terminal.onListing = count => {
      releasedBefore ||= !Object.isNull(terminal.releasedAt) && count <= 7;
      if (count === 2)
        terminal.add(TerminalConsoleFixture.STARTING, TerminalConsoleFixture.ENDED_PARENT, 2, TerminalConsoleFixture.ENDED_PARENT, TerminalConsoleFixture.CONSOLE_PROGRAM);
      if (count === 4)
        terminal.add(TerminalConsoleFixture.STARTING, TerminalConsoleFixture.HOST, 2, TerminalConsoleFixture.ENDED_PARENT, TerminalConsoleFixture.CONSOLE_PROGRAM);
      if (count === 6)
        terminal.remove(TerminalConsoleFixture.STARTING);
    };

    const ending = await terminal.stopAsync();

    Assert.isFalse(releasedBefore);
    Assert.isFalse(Object.isNull(terminal.releasedAt));
    Assert.areEqual(0, ending.forced.length);
    Assert.areEqual(String.empty, terminal.signals);
  }

  @TestMethod
  public async waitsForNoProgramOnItsWayToAConsoleWhoseStarterStillRunsOutsideTheTerminalOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.grace = 3_000;
    terminal.holdsExit = true;
    terminal.add(TerminalConsoleFixture.OTHER_WINDOW, TerminalConsoleFixture.OTHER_HOST, 2);
    terminal.add(TerminalConsoleFixture.STARTING, TerminalConsoleFixture.OTHER_WINDOW, 3, TerminalConsoleFixture.OTHER_WINDOW, TerminalConsoleFixture.CONSOLE_PROGRAM);

    const ending = await terminal.stopAsync();

    Assert.areEqual(0, ending.forced.length);
    Assert.isTrue(terminal.waited <= 500, `The stop waited ${terminal.waited} ms in virtual time.`);
  }

  @TestMethod
  public async keepsTheOutputOfAShellThatRunsThroughTheGraceOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.keepsShell = true;

    const ending = await terminal.stopAsync();

    Assert.areEqual(String(TerminalConsoleFixture.SHELL), ending.forced.join(","));
    Assert.isNull(terminal.releasedAt);
  }

  @TestMethod
  public async leavesAProcessThatTookTheIdOfAProgramOfATerminalsConsoleOnWindows(): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2);
    terminal.windows.replaced.set(TerminalConsoleFixture.PROGRAM, WindowsProcessApiFixture.END);

    const ending = await terminal.stopAsync();

    Assert.areEqual(0, ending.forced.length);
    Assert.areEqual(String.empty, terminal.signals);
    Assert.areEqual(0, terminal.windows.openHandles);
  }

  @TestMethod
  @TestData("the host has ended")
  @TestData("another process took the host's id")
  @TestData("the host is older than the terminal")
  @TestData("the host can't be opened")
  @TestData("the shell has no console")
  @TestData("the shell has ended")
  @TestData("the program isn't a terminal's")
  public async endsNothingByAConsoleItCannotBeSureOfOnWindows(reason: string): Promise<void> {
    using terminal = new TerminalConsoleFixture();
    terminal.add(TerminalConsoleFixture.PROGRAM, TerminalConsoleFixture.HOST, 2);
    if (reason === "the host has ended")
      terminal.onClose = () => terminal.remove(TerminalConsoleFixture.HOST);
    if (reason === "another process took the host's id")
      terminal.onClose = () => terminal.add(TerminalConsoleFixture.HOST, null, 2);
    if (reason === "the host is older than the terminal")
      terminal.add(TerminalConsoleFixture.HOST, null, -1_000);
    if (reason === "the host can't be opened")
      terminal.windows.denied.set(TerminalConsoleFixture.HOST, WindowsProcessApiFixture.QUERY);
    if (reason === "the shell has no console")
      terminal.windows.consoleHosts.delete(TerminalConsoleFixture.SHELL);
    if (reason === "the shell has ended")
      terminal.endsShellFirst = true;

    const ending = await terminal.stopAsync(reason === "the program isn't a terminal's");

    Assert.areEqual(0, ending.forced.length);
    Assert.areEqual(String.empty, terminal.signals);
    Assert.areEqual(0, terminal.windows.openHandles);
  }
}
