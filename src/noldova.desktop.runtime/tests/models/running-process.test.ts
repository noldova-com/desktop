/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProcessRecord } from "../../src/models/process-record.js";
import { RunningProcess } from "../../src/models/running-process.js";
import { ProcessClockFixture } from "../fixtures/process-clock.fixture.js";
import { ProcessSupervisorFixture } from "../fixtures/process-supervisor.fixture.js";
import { ProcessTableFixture } from "../fixtures/process-table.fixture.js";
import { ProgramRequestFixture } from "../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../fixtures/program.fixture.js";
import { SettingsFixture } from "../fixtures/settings.fixture.js";
import { SimulatedProcessesFixture } from "../fixtures/simulated-processes.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { WindowsProcessApiFixture } from "../fixtures/windows-process-api.fixture.js";

@TestClass
export class RunningProcessTests {
  @TestMethod
  public asksItsProgramToEndAndReleasesAnOutputOnlyWhenItHasOne(): void {
    const record = new ProcessRecord(1, "notes", 4_210, "cmd", "cmd.exe", "boot", 0, 0, 0, 0);
    const calls: string[] = [];
    const programs = [
      new RunningProcess(record, new Date(), Promise.resolve(0), "SIGTERM", () => calls.push("begin")),
      new RunningProcess(record, new Date(), Promise.resolve(0), "SIGHUP", () => calls.push("begin terminal"), () => calls.push("release terminal"))
    ];

    for (const program of programs) {
      program.beginEnd();
      program.releaseOutput();
    }

    Assert.areEqual("begin,begin terminal,release terminal", calls.join(","));
  }

  @TestMethod
  public async boundsWhatAProgramThatExitedDuringTheGracePeriodStartedByWhenItExitedOnWindows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    using simulated = new SimulatedProcessesFixture();
    const program = await ProgramFixture.locateWindowsProgramAsync(folder.path);
    const clock = new ProcessClockFixture(1_000_000);
    let leader = 0;
    let reads = 0;
    const windows = new WindowsProcessApiFixture();
    windows.rest = () => {
      reads++;
      clock.time = 1_010_000 + ProcessSupervisorFixture.HOUR;
      return [
        `900831\t${leader}\t${1_009_000}\tC:\\Tools\\child.exe`,
        `900832\t${leader}\t${1_010_051}\tC:\\Other\\child.exe`,
        `900833\t${leader}\t${1_010_000 + ProcessSupervisorFixture.HOUR - 1}\tC:\\Other\\child.exe`
      ].join("\n");
    };
    const processes = ProcessSupervisorFixture.create(settings, "win32", { SystemRoot: ProcessSupervisorFixture.SYSTEM_ROOT }, new ProcessTableFixture([]), clock, windows);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT], undefined, program));
    leader = owned.processId;
    for (const processId of [900_831, 900_832, 900_833])
      simulated.add(processId, 0);
    await ProgramFixture.readLineAsync(owned);
    clock.time = 1_010_000;
    reads = 0;

    const exit = await owned.stopAsync();

    Assert.isTrue(exit.isClean);
    Assert.areEqual(2, reads);
    Assert.areEqual("900831 SIGKILL", simulated.signals.join(","));
    Assert.isTrue(simulated.isAlive(900_832) && simulated.isAlive(900_833));
    Assert.areEqual(ProcessSupervisorFixture.line(owned, "It did not end within the grace period, so processes 900831 were ended forcefully."), settings.diagnostics.text);
  }
}
