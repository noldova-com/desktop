/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProcessSupervisorFixture } from "./process-supervisor.fixture.js";
import { SimulatedProcessesFixture } from "./simulated-processes.fixture.js";

@TestClass
export class SimulatedProcessesFixtureTests {
  @TestMethod
  public async reportsAProgramItKilledAsGoneBeforeNodeHasSeenItExit(): Promise<void> {
    using simulated = new SimulatedProcessesFixture();
    const other = await ProcessSupervisorFixture.spawnAsync();
    const exited = once(other, "exit");
    const processId = other.pid ?? Number.NaN;
    simulated.own(processId);

    process.kill(processId, "SIGKILL");
    const isRunning = SimulatedProcessesFixtureTests.isRunning(processId);
    await exited;

    Assert.isFalse(isRunning);
    Assert.areEqual(`${processId} SIGKILL`, simulated.signals.join(","));
  }

  private static isRunning(processId: number): boolean {
    try {
      return process.kill(processId, 0);
    }
    catch {
      return false;
    }
  }
}
