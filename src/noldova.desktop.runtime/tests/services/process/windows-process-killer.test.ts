/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ProcessSettings } from "@noldova/desktop.runtime";

import { ProcessClockFixture } from "../../fixtures/process-clock.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProcessTableFixture } from "../../fixtures/process-table.fixture.js";
import { ProgramRequestFixture } from "../../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { SimulatedProcessesFixture } from "../../fixtures/simulated-processes.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";

@TestClass
export class WindowsProcessKillerTests {
  private static readonly END_MILLISECONDS: number = 500;
  private static readonly LISTING_MILLISECONDS: number = 600;

  @TestMethod
  public async closesAProgramsInputThenKillsWhatItStartedBeforeItExitedFromTheTopDownOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    let started = 0;
    let earlyReads = 0;
    let lateReads = 0;
    const clock = new ProcessClockFixture(Date.now());
    const windows = new WindowsProcessApiFixture();
    windows.rest = () => {
      if (simulated.signals.length === 0 && ++earlyReads === 2)
        clock.time += ProcessSupervisorFixture.CLEAN_EXIT_LIMITS.graceMilliseconds;
      if (simulated.signals.length === 0)
        return [
          `${900_101}\t${leader}\t${started + 1}\t${program}`,
          `${900_102}\t${900_101}\t${started + 2}\t`,
          `${900_103}\t${leader}\t${started - ProcessSupervisorFixture.HOUR}\tC:\\old.exe`,
          `${900_104}\t${900_103}\t${started + 3}\tC:\\unrelated.exe`,
          `${900_105}\t${900_101}\t${started + 4}\tC:\\ended.exe`
        ].join("\n");
      lateReads++;
      return [
        `${900_101}\t${leader}\t${started + 1}\t${program}`,
        `${900_106}\t${900_101}\t${started + 5}\tC:\\late.exe`,
        `${900_107}\t${900_101}\t${started + 6}\tC:\\reused.exe`
      ].join("\n");
    };
    windows.replaced.set(900_107, WindowsProcessApiFixture.END);
    const table = new ProcessTableFixture([]);
    const processes = ProcessSupervisorFixture.create(settings, "win32", { SystemRoot: ProcessSupervisorFixture.SYSTEM_ROOT }, table, clock, windows, ProcessSupervisorFixture.CLEAN_EXIT_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    leader = owned.processId;
    started = owned.started.getTime();
    simulated.own(leader);
    simulated.add(900_101, 0, true);
    simulated.add(900_102, 0);
    simulated.add(900_103, 0);
    simulated.add(900_104, 0);
    simulated.add(900_106, 0);
    simulated.add(900_107, 0);
    await ProgramFixture.readLineAsync(owned);
    clock.time = started + 1_000;
    earlyReads = 0;

    const exit = await owned.stopAsync();

    Assert.isTrue(exit.isClean);
    Assert.areEqual(2, earlyReads);
    Assert.areEqual(1, lateReads);
    Assert.areEqual(0, table.reads);
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(
      [900_101, 900_102, 900_105, 900_106, 900_107].join(","),
      windows.opened.filter(t => t.endsWith(` ${WindowsProcessApiFixture.END}`)).map(t => t.split(" ")[0]).join(","));
    Assert.areEqual("900101 SIGKILL,900102 SIGKILL,900106 SIGKILL", simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(900_103) && simulated.isAlive(900_104) && simulated.isAlive(900_107));
    Assert.areEqual(
      ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900101, 900102, 900106 were ended forcefully.") +
      ProcessSupervisorFixture.line(owned, "Processes 900101 were still running after they were ended forcefully."),
      settings.diagnostics.text);
  }

  @TestMethod
  public async countsAProcessItMayNotOpenOrReadAsRunningAndSkipsOneThatIsGoneOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const clock = ProcessSupervisorFixture.WINDOWS;
    const now = clock.now();
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 900_861, "tool", "C:\\Tools\\tool.exe", clock.boot, now - 10_000, now - 10_000, now - 1_000, clock.offset());
    for (const processId of [900_862, 900_863, 900_864])
      simulated.add(processId, 0);
    const windows = new WindowsProcessApiFixture([[
      `900862\t900861\t${now - 5_000}\tC:\\Tools\\denied.exe`,
      `900863\t900861\t${now - 5_000}\tC:\\Tools\\unreadable.exe`,
      `900864\t900861\t${now - 5_000}\tC:\\Tools\\child.exe`,
      `900865\t900861\t${now - 5_000}\tC:\\Tools\\gone.exe`
    ].join("\n")]);
    windows.denied.set(900_862, WindowsProcessApiFixture.END);
    windows.unreadable.set(900_863, WindowsProcessApiFixture.END);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows);

    await processes.cleanUpAsync();

    Assert.areEqual("900864 SIGKILL", simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(900_862) && simulated.isAlive(900_863));
    Assert.areEqual(0, windows.openHandles);
    Assert.areEqual(
      "The module notes's program tool (process 900861): An earlier runtime left processes 900864 running, so they were ended.\n" +
      "The module notes's program tool (process 900861): Processes 900862, 900863 were still running after they were ended forcefully.\n",
      settings.diagnostics.text);
  }

  @TestMethod
  public async givesWhatItKilledTheWholeEndTimeAfterItListsTheProcessesOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const clock = ProcessSupervisorFixture.WINDOWS;
    const now = clock.now();
    settings.database.run(ProcessSupervisorFixture.INSERT, "notes", 900_871, "tool", "C:\\Tools\\tool.exe", clock.boot, now - 10_000, now - 10_000, now - 1_000, clock.offset());
    simulated.add(900_872, 0);
    const row = `900872\t900871\t${now - 5_000}\tC:\\Tools\\child.exe`;
    const windows = new WindowsProcessApiFixture([row, () => {
      mock.timers.tick(WindowsProcessKillerTests.LISTING_MILLISECONDS);
      return row;
    }]);
    windows.unseenExits.set(900_872, 2);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, new ProcessTableFixture([]), new ProcessSettings(300, WindowsProcessKillerTests.END_MILLISECONDS));

    mock.timers.enable({ apis: ["Date"], now: Date.now() });
    try {
      await ProcessSupervisorFixture.boundAsync(processes.cleanUpAsync(), () => settings.diagnostics.text);
    }
    finally {
      mock.timers.reset();
    }

    Assert.areEqual(2, windows.listings);
    Assert.areEqual(0, windows.unseenExits.get(900_872));
    Assert.areEqual("The module notes's program tool (process 900871): An earlier runtime left processes 900872 running, so they were ended.\n", settings.diagnostics.text);
  }
}
