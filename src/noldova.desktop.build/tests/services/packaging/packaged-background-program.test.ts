/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import type { IBackgroundProgramProbe } from "../../../src/interfaces/i-background-program-probe.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { PackagedBackgroundProgram } from "../../../src/services/packaging/packaged-background-program.js";
import { ProgramGate } from "../../../src/services/packaging/program-gate.js";
import { SmokeProcessFixture } from "../../fixtures/smoke-process.fixture.js";

class StuckProcessFixture extends SmokeProcessFixture {
  public override signal(name: NodeJS.Signals): void {
    this.signals.push(name);
  }
}

class BackgroundProgramProbeFixture implements IBackgroundProgramProbe {
  private asked: number = 0;

  public readonly polls: number = 3;
  public readonly limit: number = 1;
  public readonly runtime: SmokeProcessFixture;
  public readonly environments: (NodeJS.ProcessEnv | undefined)[] = [];
  public refusal: number = ProgramGate.REFUSED;
  public host: number = Resources.smokeBackgroundUsageExitCode;
  public answersAfter: number = 2;
  public failure: string | undefined = undefined;
  public started: string = String.empty;
  public pauses: number = 0;

  public constructor(runtime: SmokeProcessFixture = new SmokeProcessFixture(1, null, () => undefined)) {
    this.runtime = runtime;
  }

  public startAsync(programArguments: readonly string[]): Promise<SmokeProcessFixture> {
    this.started = programArguments.join(" ");
    return Promise.resolve(this.runtime);
  }

  public runAsync(programArguments: readonly string[], environment?: NodeJS.ProcessEnv): Promise<ProcessResult> {
    if (programArguments[0] === "terminal-host")
      return Promise.resolve(new ProcessResult(this.host, String.empty, "host"));
    if (programArguments.join(" ") !== "command-line status --json")
      return Promise.resolve(new ProcessResult(this.refusal, String.empty, "refused"));
    this.environments.push(environment);
    this.asked += 1;
    return Promise.resolve(this.asked < this.answersAfter ? new ProcessResult(3, String.empty, "no runtime") : new ProcessResult(0, "answer", String.empty));
  }

  public readTailAsync(): Promise<string> {
    return Promise.resolve("started");
  }

  public findAddonFailureAsync(): Promise<string | undefined> {
    return Promise.resolve(this.failure);
  }

  public pauseAsync(): Promise<void> {
    this.pauses += 1;
    return Promise.resolve();
  }
}

@TestClass
export class PackagedBackgroundProgramTests {
  @TestMethod
  public async returnsTheRuntimesAnswerAndEndsItAsync(): Promise<void> {
    const probe = new BackgroundProgramProbeFixture();

    const answer = await PackagedBackgroundProgram.verifyAsync(probe);

    Assert.areEqual("answer", answer);
    Assert.areEqual("runtime", probe.started);
    Assert.areEqual(1, probe.pauses);
    Assert.areEqual("SIGKILL", probe.runtime.signals.join());
    Assert.isTrue(probe.environments.every(t => t === Resources.smokeBackgroundEnvironment));
  }

  @TestMethod
  public async failsWhenAForeignArgumentIsTakenAsync(): Promise<void> {
    const probe = new BackgroundProgramProbeFixture();
    probe.refusal = 0;

    await PackagedBackgroundProgramTests.requireFailureAsync(probe, Resources.formatSmokeBackgroundNotRefused([], 0, "refused"));

    Assert.areEqual(String.empty, probe.started);
  }

  @TestMethod
  public async failsWhenTheTerminalHostDoesNotLoadAsync(): Promise<void> {
    const probe = new BackgroundProgramProbeFixture();
    probe.host = 1;

    await PackagedBackgroundProgramTests.requireFailureAsync(probe, Resources.formatSmokeBackgroundHostFailed(1, "host"));
  }

  @TestMethod
  public async failsWhenTheRuntimeGivesNoAnswerAsync(): Promise<void> {
    const silent = new BackgroundProgramProbeFixture();
    silent.answersAfter = Number.POSITIVE_INFINITY;
    const ended = new BackgroundProgramProbeFixture();
    ended.runtime.exit(1);

    await PackagedBackgroundProgramTests.requireFailureAsync(silent, Resources.formatSmokeBackgroundNoAnswer(3, "no runtime", "started"));
    await PackagedBackgroundProgramTests.requireFailureAsync(ended, Resources.formatSmokeBackgroundNoAnswer(3, "no runtime", "started"));

    Assert.areEqual(silent.polls, silent.pauses);
    Assert.areEqual(0, ended.pauses);
    Assert.areEqual("SIGKILL", silent.runtime.signals.join());
  }

  @TestMethod
  public async failsWhenANativePartDidNotLoadAsync(): Promise<void> {
    const probe = new BackgroundProgramProbeFixture();
    probe.failure = "AddonMissingException: posix-process.node";

    await PackagedBackgroundProgramTests.requireFailureAsync(probe, Resources.formatSmokeBackgroundAddonFailed(probe.failure));

    Assert.areEqual("SIGKILL", probe.runtime.signals.join());
  }

  @TestMethod
  public async failsWhenTheRuntimeStillRunsAfterTheKillAndKeepsAnEarlierFailureAsync(): Promise<void> {
    const answered = new BackgroundProgramProbeFixture(new StuckProcessFixture(77, null, () => undefined));
    const failed = new BackgroundProgramProbeFixture(new StuckProcessFixture(78, null, () => undefined));
    failed.failure = "AddonMissingException: posix-process.node";

    await PackagedBackgroundProgramTests.requireFailureAsync(answered, Resources.formatSmokeBackgroundStillRunning(77, 1));
    const both = await Assert.throwsAsync(() => PackagedBackgroundProgram.verifyAsync(failed), BuildException);

    Assert.areEqual("SIGKILL", answered.runtime.signals.join());
    Assert.areEqual("SIGKILL", failed.runtime.signals.join());
    Assert.isTrue(both.message.includes(Resources.formatSmokeBackgroundAddonFailed(failed.failure)), both.message);
    Assert.isTrue(both.message.endsWith(`\n${Resources.formatSmokeBackgroundStillRunning(78, 1)}`), both.message);
    Assert.isTrue(both.cause instanceof BuildException);
  }

  private static async requireFailureAsync(probe: BackgroundProgramProbeFixture, message: string): Promise<void> {
    Assert.areEqual(message, (await Assert.throwsAsync(() => PackagedBackgroundProgram.verifyAsync(probe), BuildException)).message);
  }
}
