/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import path from "node:path";

import "@noldova/context.core";
import { ProcessIdentity } from "@noldova/context.processes";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import { ReusedProcessNumber } from "../../../src/services/terminal-host/reused-process-number.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ReportingProgramFixture } from "../../fixtures/reporting-program.fixture.js";

@TestClass
export class ReusedProcessNumberTests {
  private static readonly WRITTEN: number = 1_700_000_000_000;

  @TestMethod
  public async isProvenOnlyByAnotherProgramThatStartedMoreThanTwoSecondsAfterTheRecord(): Promise<void> {
    Assert.isTrue(await ReusedProcessNumberTests.isProvenAsync(2_001, "/opt/other"));
    Assert.isFalse(await ReusedProcessNumberTests.isProvenAsync(2_000, "/opt/other"));
    Assert.isFalse(await ReusedProcessNumberTests.isProvenAsync(2_001, "/opt/sample"));
  }

  @TestMethod
  public async isNotProvenWhenTheStartOrTheProgramCannotBeRead(): Promise<void> {
    Assert.isFalse(await ReusedProcessNumberTests.isProvenAsync(null, "/opt/other"));
    Assert.isFalse(await ReusedProcessNumberTests.isProvenAsync(new Error("list"), "/opt/other"));
    Assert.isFalse(await ReusedProcessNumberTests.isProvenAsync(2_001, null));
    Assert.isFalse(await ReusedProcessNumberTests.isProvenAsync(2_001, new Error("read")));
  }

  @TestMethod
  @PlatformFixture.linuxOnly()
  public async isNotProvenForAnAppImageWhoseRecordNamesTheProgramInsideIt(): Promise<void> {
    const child = spawn(process.execPath, ["-e", "process.stdout.write('ready'); setInterval(() => {}, 1000);"],
      { env: { APPIMAGE: "/opt/Sample/Sample.AppImage", APPDIR: path.dirname(process.execPath) }, stdio: ["ignore", "pipe", "pipe"] });
    await using _program = await ReportingProgramFixture.followAsync(child);
    const reused = ReusedProcessNumber.create("linux");

    Assert.isFalse(await reused.isProvenAsync(ReusedProcessNumberTests.toRecord(child.pid ?? 0, process.execPath), 0));
    Assert.isTrue(await reused.isProvenAsync(ReusedProcessNumberTests.toRecord(child.pid ?? 0, "/opt/other"), 0));
  }

  private static isProvenAsync(startedAfter: number | Error | null, program: string | Error | null): Promise<boolean> {
    const reused = new ReusedProcessNumber(
      { isSame: (executable, expected) => executable === expected, readImageAsync: () => program instanceof Error ? Promise.reject(program) : Promise.resolve(program) },
      { readAsync: id => startedAfter instanceof Error ? Promise.reject(startedAfter)
        : Promise.resolve(Object.isNull(startedAfter) ? undefined : new ProcessIdentity(id, ReusedProcessNumberTests.WRITTEN + startedAfter)) });
    return reused.isProvenAsync(ReusedProcessNumberTests.toRecord(4100, "/opt/sample"), ReusedProcessNumberTests.WRITTEN);
  }

  private static toRecord(processId: number, program: string): RuntimeDiscovery {
    return new RuntimeDiscovery("tcp://127.0.0.1:1", "token", processId, program, "0.9.0", 1, "z");
  }
}
