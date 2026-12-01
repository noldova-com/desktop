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
import { WindowsProcessApiFixture } from "./windows-process-api.fixture.js";

@TestClass
export class WindowsProcessApiFixtureTests {
  @TestMethod
  public async reportsAProgramItTerminatedAsExitedAtOnceAsWindowsSignalsItsHandle(): Promise<void> {
    const windows = new WindowsProcessApiFixture();
    const other = await ProcessSupervisorFixture.spawnAsync();
    const exited = once(other, "exit");
    try {
      const handle = windows.openProcess(other.pid ?? Number.NaN, WindowsProcessApiFixture.END);
      Assert.isFalse(Object.isNumber(handle));
      const opened = Object.isNumber(handle) ? 0n : handle;

      const ended = windows.terminateProcess(opened);
      const hasExited = windows.hasExited(opened);
      windows.closeHandle(opened);

      Assert.isTrue(ended);
      Assert.isTrue(hasExited);
    }
    finally {
      other.kill("SIGKILL");
      await exited;
    }
  }

  @TestMethod
  public keepsASimulatedProcessThatResistsTheEndRunning(): void {
    using simulated = new SimulatedProcessesFixture();
    simulated.add(900_951, 0, true);
    const windows = new WindowsProcessApiFixture();
    const handle = windows.openProcess(900_951, WindowsProcessApiFixture.END);
    const opened = Object.isNumber(handle) ? 0n : handle;

    const ended = windows.terminateProcess(opened);

    Assert.isTrue(ended);
    Assert.isFalse(windows.hasExited(opened));
    windows.closeHandle(opened);
  }
}
