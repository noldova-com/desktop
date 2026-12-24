/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PlatformFixture } from "../fixtures/platform.fixture.js";
import { ProcessSupervisorFixture } from "../fixtures/process-supervisor.fixture.js";
import { ProgramRequestFixture } from "../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../fixtures/program.fixture.js";
import { SettingsFixture } from "../fixtures/settings.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class KeptProgramTests {
  @TestMethod
  @PlatformFixture.posixOnly()
  public async leavesAProgramsGroupAfterACleanExitUntilItsModuleStops(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const processes = ProcessSupervisorFixture.create(settings);
    const owned = await processes.startAsync(ProcessSupervisorFixture.MODULE, ProgramRequestFixture.create(folder.path, [ProgramFixture.PARENT, "0"]));
    const child = Number(await ProgramFixture.readLineAsync(owned));

    await owned.exited;
    await ProcessSupervisorFixture.programExitedAsync(processes);
    const keptAfterExit = ProgramFixture.isRunning(child);
    const listedAfterExit = processes.programs.map(t => `${t.processId} ${t.hasExited}`);
    const recordedAfterExit = (await ProcessSupervisorFixture.recordsAsync(settings)).length;
    await processes.stopOwnedByAsync(ProcessSupervisorFixture.MODULE);

    Assert.isTrue(keptAfterExit);
    Assert.areEqual(`${owned.processId} true`, listedAfterExit.join(","));
    Assert.areEqual(1, recordedAfterExit);
    Assert.isTrue(await ProgramFixture.waitForEndAsync(child, 1_000));
    Assert.areEqual(0, processes.programs.length);
    Assert.areEqual(0, (await ProcessSupervisorFixture.recordsAsync(settings)).length);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }
}
