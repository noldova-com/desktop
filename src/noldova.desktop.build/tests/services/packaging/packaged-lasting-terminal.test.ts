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
import type { ILastingTerminalProbe } from "../../../src/interfaces/i-lasting-terminal-probe.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { PackagedLastingTerminal } from "../../../src/services/packaging/packaged-lasting-terminal.js";

const program = 30;
const host = 10;
const runtime = 20;
const replacement = 21;
const attached = JSON.stringify({ processId: program, replay: "ready\r\ngot:before\r\n", live: "got:after\r\n" });

class LastingTerminalProbeFixture implements ILastingTerminalProbe {
  private time: number = 0;
  private runtimeReads: number = 0;
  private hostReads: number = 0;

  public readonly limit: number = 2_000;
  public readonly answers: Map<string, ProcessResult> = new Map<string, ProcessResult>([
    ["clock.startProgram", new ProcessResult(0, JSON.stringify({ processId: program }), String.empty)],
    ["clock.attachProgram", new ProcessResult(0, attached, String.empty)],
    ["clock.stopProgram", new ProcessResult(0, "null", String.empty)]
  ]);
  public readonly running: Set<number> = new Set<number>([program, host, runtime, replacement]);
  public readonly commands: string[] = [];
  public readonly killed: number[] = [];
  public runtimeIds: readonly (number | null)[] = [runtime, replacement];
  public hostIds: readonly (number | null)[] = [host];
  public stopEnds: boolean = true;
  public pauses: number = 0;

  private static next(values: readonly (number | null)[], index: number): number | null {
    const value = values[Math.min(index, values.length - 1)];
    Assert.isDefined(value, "The test gave no discovered process.");
    return value;
  }

  public runAsync(commandArguments: readonly string[]): Promise<ProcessResult> {
    const command = commandArguments[1] ?? String.empty;
    this.commands.push(commandArguments.join(" "));
    if (command === "clock.stopProgram" && this.stopEnds)
      this.running.delete(program);
    const answer = this.answers.get(command);
    Assert.isDefined(answer, `The check ran ${command}, which the test has no answer for.`);
    return Promise.resolve(answer);
  }

  public readRuntimeIdAsync(): Promise<number | null> {
    return Promise.resolve(LastingTerminalProbeFixture.next(this.runtimeIds, this.runtimeReads++));
  }

  public readHostIdAsync(): Promise<number | null> {
    return Promise.resolve(LastingTerminalProbeFixture.next(this.hostIds, this.hostReads++));
  }

  public isRunning(processId: number): boolean {
    return this.running.has(processId);
  }

  public kill(processId: number): void {
    this.killed.push(processId);
    this.running.delete(processId);
  }

  public pauseAsync(): Promise<void> {
    this.pauses++;
    this.time += 500;
    return Promise.resolve();
  }

  public now(): number {
    return this.time;
  }
}

@TestClass
export class PackagedLastingTerminalTests {
  private static async failAsync(probe: LastingTerminalProbeFixture): Promise<string> {
    const error = await Assert.throwsAsync(() => PackagedLastingTerminal.verifyAsync(probe), BuildException);
    return error.message;
  }

  @TestMethod
  public async startsKillsTheRuntimeAttachesFromTheNewOneAndStopsTheProgram(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    const held = await PackagedLastingTerminal.verifyAsync(probe);
    Assert.areEqual("A lasting pseudo-terminal outlived its runtime: the program 30 in the terminal host 10 kept running when the runtime 20 was killed, the new runtime 21 attached to it in the same host with its kept and live output, and it ended once stopped.", held);
    Assert.areEqual("run clock.startProgram \"lasting\" --json|run clock.attachProgram --json|run clock.stopProgram --json", probe.commands.join("|"));
    Assert.areEqual(String(runtime), probe.killed.join("|"));
    Assert.areEqual(0, probe.pauses);
  }

  @TestMethod
  public async waitsForARunningReplacementThatIsNotTheKilledRuntime(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.runtimeIds = [runtime, null, runtime, 22, replacement];
    await PackagedLastingTerminal.verifyAsync(probe);
    Assert.areEqual(3, probe.pauses);
  }

  @TestMethod
  public async waitsForTheProgramToEndAfterTheStop(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.stopEnds = false;
    let reads = 0;
    probe.isRunning = (processId: number): boolean => processId === program && probe.commands.length === 3 ? reads++ < 2 : probe.running.has(processId);
    await PackagedLastingTerminal.verifyAsync(probe);
    Assert.areEqual(2, probe.pauses);
  }

  @TestMethod
  public async namesTheCommandItsExitAndItsOutputWhenACommandFails(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.answers.set("clock.startProgram", new ProcessResult(1, "out", "no node-pty"));
    Assert.areEqual("The lasting pseudo-terminal check's run clock.startProgram \"lasting\" --json exited with 1:\noutno node-pty", await PackagedLastingTerminalTests.failAsync(probe));
  }

  @TestMethod
  public async refusesAStartAnswerWithoutAProcessId(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.answers.set("clock.startProgram", new ProcessResult(0, "{\"pid\":30}", String.empty));
    const error = await Assert.throwsAsync(() => PackagedLastingTerminal.verifyAsync(probe), BuildException);
    Assert.areEqual("The lasting pseudo-terminal check could not read the clock's answer:\n{\"pid\":30}", error.message);
    Assert.isInstanceOf(error.cause, Error);
  }

  @TestMethod
  public async refusesAStartWithoutARunningHostAndProgram(): Promise<void> {
    const missing = new LastingTerminalProbeFixture();
    missing.hostIds = [null];
    Assert.areEqual("After the clock started its lasting program 30, the terminal host named in no discovery file and the program were not both running.", await PackagedLastingTerminalTests.failAsync(missing));
    const hostEnded = new LastingTerminalProbeFixture();
    hostEnded.running.delete(host);
    Assert.areEqual("After the clock started its lasting program 30, the terminal host 10 and the program were not both running.", await PackagedLastingTerminalTests.failAsync(hostEnded));
    const programEnded = new LastingTerminalProbeFixture();
    programEnded.running.delete(program);
    Assert.areEqual("After the clock started its lasting program 30, the terminal host 10 and the program were not both running.", await PackagedLastingTerminalTests.failAsync(programEnded));
    Assert.areEqual(0, missing.killed.length + hostEnded.killed.length + programEnded.killed.length);
  }

  @TestMethod
  public async refusesWhenNoRuntimeIsDiscovered(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.runtimeIds = [null];
    Assert.areEqual("The lasting pseudo-terminal check found no runtime in the discovery file to kill.", await PackagedLastingTerminalTests.failAsync(probe));
    Assert.areEqual(0, probe.killed.length);
  }

  @TestMethod
  public async refusesWhenNoNewRuntimeStartsWithinTheLimit(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.runtimeIds = [runtime];
    Assert.areEqual("The main process started no new runtime within 60000 ms after the runtime 20 was killed.", await PackagedLastingTerminalTests.failAsync(probe));
    Assert.areEqual(4, probe.pauses);
    Assert.areEqual("run clock.startProgram \"lasting\" --json", probe.commands.join("|"));
  }

  @TestMethod
  public async refusesAnAttachAnswerItCannotRead(): Promise<void> {
    for (const output of ["not json", JSON.stringify({ processId: program, replay: "got:before" }), JSON.stringify({ replay: "got:before", live: "got:after" })]) {
      const probe = new LastingTerminalProbeFixture();
      probe.answers.set("clock.attachProgram", new ProcessResult(0, output, String.empty));
      const error = await Assert.throwsAsync(() => PackagedLastingTerminal.verifyAsync(probe), BuildException);
      Assert.areEqual(`The lasting pseudo-terminal check could not read the clock's answer:\n${output}`, error.message);
      Assert.isInstanceOf(error.cause, Error);
    }
  }

  @TestMethod
  public async refusesAnAttachThatDidNotReachTheSameHostAndProgram(): Promise<void> {
    const otherHost = new LastingTerminalProbeFixture();
    otherHost.hostIds = [host, 11];
    Assert.areEqual(`The new runtime did not reach the lasting program 30 in the same terminal host 10 (now 11), with its kept and live output:\n${attached}`, await PackagedLastingTerminalTests.failAsync(otherHost));
    const noHost = new LastingTerminalProbeFixture();
    noHost.hostIds = [host, null];
    Assert.areEqual(`The new runtime did not reach the lasting program 30 in the same terminal host 10 (now none), with its kept and live output:\n${attached}`, await PackagedLastingTerminalTests.failAsync(noHost));
    const hostEnded = new LastingTerminalProbeFixture();
    hostEnded.isRunning = (processId: number): boolean => processId === host ? hostEnded.commands.length < 2 : hostEnded.running.has(processId);
    Assert.areEqual(`The new runtime did not reach the lasting program 30 in the same terminal host 10 (now 10), with its kept and live output:\n${attached}`, await PackagedLastingTerminalTests.failAsync(hostEnded));
    for (const output of [
      JSON.stringify({ processId: 31, replay: "got:before", live: "got:after" }),
      JSON.stringify({ processId: program, replay: "ready", live: "got:after" }),
      JSON.stringify({ processId: program, replay: "got:before", live: "got:before" })
    ]) {
      const probe = new LastingTerminalProbeFixture();
      probe.answers.set("clock.attachProgram", new ProcessResult(0, output, String.empty));
      Assert.areEqual(`The new runtime did not reach the lasting program 30 in the same terminal host 10 (now 10), with its kept and live output:\n${output}`, await PackagedLastingTerminalTests.failAsync(probe));
      Assert.areEqual(2, probe.commands.length);
    }
  }

  @TestMethod
  public async refusesAProgramThatOutlivesItsStop(): Promise<void> {
    const probe = new LastingTerminalProbeFixture();
    probe.stopEnds = false;
    Assert.areEqual("The lasting program 30 still ran 60000 ms after the clock stopped it.", await PackagedLastingTerminalTests.failAsync(probe));
    Assert.areEqual(4, probe.pauses);
  }
}
