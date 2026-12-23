/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import type { Readable } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ReportingProgramFixture } from "./reporting-program.fixture.js";

@TestClass
export class ReportingProgramFixtureTests {
  @TestMethod
  public async saysHowAProgramEndedThatPrintedNothing(): Promise<void> {
    const child = ReportingProgramFixtureTests.start("console.error(\"No room.\"); process.exitCode = 3;");

    const failure = await Assert.throwsAsync(() => ReportingProgramFixture.followAsync(child), Error);

    Assert.areEqual("The program ended before it printed anything: exit code 3, signal null, error output \"No room.\".", failure.message);
  }

  @TestMethod
  public async givesWhatAProgramPrintsFirstAndStopsIt(): Promise<void> {
    const child = ReportingProgramFixtureTests.start("process.stdout.write(\"held\\n\"); setInterval(() => undefined, 1000);");

    const program = await ReportingProgramFixture.followAsync(child);
    const wasRunning = Object.isNull(child.exitCode) && Object.isNull(child.signalCode);
    await program[Symbol.asyncDispose]();

    Assert.areEqual("held", program.output);
    Assert.isTrue(wasRunning);
    Assert.areEqual("SIGTERM", child.signalCode);
  }

  @TestMethod
  public async saysHowAProgramEndedThatWasToRunUntilTheTestStopsIt(): Promise<void> {
    const child = ReportingProgramFixtureTests.start("process.stdout.write(\"held\"); console.error(\"It fell.\"); process.exitCode = 4;");
    const program = await ReportingProgramFixture.followAsync(child);
    await program.waitForEndAsync();

    const failure = await Assert.throwsAsync(() => program[Symbol.asyncDispose](), Error);

    Assert.areEqual("The program ended before the test stopped it: exit code 4, signal null, error output \"It fell.\".", failure.message);
    Assert.areEqual("It fell.", program.errorOutput.trim());
  }

  private static start(script: string): ChildProcessByStdio<null, Readable, Readable> {
    return spawn(process.execPath, ["-e", script], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  }
}
