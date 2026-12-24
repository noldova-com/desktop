/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProcessEnding } from "../../src/models/process-ending.js";
import { ProcessRecord } from "../../src/models/process-record.js";
import { ProcessSupervisorFixture } from "../fixtures/process-supervisor.fixture.js";
import { ProcessTableFixture } from "../fixtures/process-table.fixture.js";
import { ProgramRequestFixture } from "../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../fixtures/program.fixture.js";
import { SettingsFixture } from "../fixtures/settings.fixture.js";
import { SimulatedProcessesFixture } from "../fixtures/simulated-processes.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { WindowsProcessApiFixture } from "../fixtures/windows-process-api.fixture.js";

@TestClass
export class ProcessEndingTests {
  @TestMethod
  public tellsAForcedEndFromOneThatMayHaveLeftAProcessRunning(): void {
    const record = new ProcessRecord(1, "notes", 5, "node", "/bin/node", "boot", 1, 2, 3, 0);
    const failure = new Error("The end failed.");
    const clean = new ProcessEnding(record);
    const forced = new ProcessEnding(record, [5]);
    const unsure = [
      new ProcessEnding(record, [5], [5]), new ProcessEnding(record, [], [], [6]), new ProcessEnding(record, [], [], [], failure),
      new ProcessEnding(record, [], [], [], undefined, failure)
    ];

    Assert.areEqual("Ended", ProcessEnding.outcomeOf([clean]));
    Assert.areEqual("Forced", ProcessEnding.outcomeOf([clean, forced]));
    Assert.areEqual("MayStillRun,MayStillRun,MayStillRun,MayStillRun", unsure.map(t => ProcessEnding.outcomeOf([forced, t])).join());
    Assert.areEqual("MayStillRun", ProcessEnding.outcomeOf([]));
    Assert.areEqual("false,false,true,false,true,false", [clean, forced, ...unsure].map(t => t.isUnended).join());
  }

  @TestMethod
  public async killsTheGroupThatOutlastsAnErrorExitAndReportsWhatStaysOnPosix(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    let leader = 0;
    const rows = (): Promise<string> => Promise.resolve([
      simulated.list(t => `  ${t} ${leader} ${leader} 00:00`),
      `${leader + 1} 1 1 1-00:00:00`,
      `${leader + 2} 1 1 01:02:03`,
      String.empty,
      `${leader + 3} 1 1 00:01`
    ].join("\n"));
    const processes = ProcessSupervisorFixture.createLinux(settings, new ProcessTableFixture([rows]));

    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "2"]));
    leader = owned.processId;
    simulated.add(900_001, leader, true);
    await owned.exited;
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.areEqual(`-${leader} SIGTERM,-${leader} SIGKILL`, simulated.signals.join(","));
    Assert.areEqual(
      ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900001 were ended forcefully.") +
      ProcessSupervisorFixture.line(owned, "Processes 900001 were still running after they were ended forcefully."),
      settings.diagnostics.text);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
  }

  @TestMethod
  public async reportsAnEndingItCannotReadAndKeepsTheRecordOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    let leader = 0;
    const windows = new WindowsProcessApiFixture([
      () => `900841\t${leader}\t${ProcessSupervisorFixture.readStarted(settings) + 1}\tC:\\child.exe`,
      new Error("The process snapshot failed with Windows error 8.")
    ]);
    const processes = ProcessSupervisorFixture.createWindows(settings, windows, undefined, ProcessSupervisorFixture.CLEAN_EXIT_LIMITS);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    leader = owned.processId;
    await ProgramFixture.readLineAsync(owned);

    await settings.database.shellSaves.settledAsync();
    const exit = await owned.stopAsync();

    const text = settings.diagnostics.text;
    Assert.isTrue(exit.isClean);
    Assert.isTrue(text.startsWith(ProcessSupervisorFixture.line(owned, String.empty).trimEnd()), text);
    Assert.isTrue(text.includes("The process snapshot failed with Windows error 8."), text);
    Assert.areEqual(String(leader), (await ProcessSupervisorFixture.recordsAsync(settings)).map(t => t["process_id"]).join(","));
  }
}
