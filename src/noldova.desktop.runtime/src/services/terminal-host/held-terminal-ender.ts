/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";
import { inspect } from "node:util";

import "@noldova/context.core";

import type { IProcessEnder } from "../../interfaces/i-process-ender.js";
import { HeldProgram } from "../../models/held-program.js";
import { KeptProgram } from "../../models/kept-program.js";
import type { ProcessEnding } from "../../models/process-ending.js";
import { ProcessEndingText } from "../../models/process-ending-text.js";
import { ProcessRecord } from "../../models/process-record.js";
import type { ProcessSettings } from "../../models/process-settings.js";
import { RunningProcess } from "../../models/running-process.js";
import { Resources } from "../../resources.js";
import { PosixProcessApi } from "../process/posix-process-api.js";
import { ProcessClock } from "../process/process-clock.js";
import { ProcessEnderFactory } from "../process/process-ender-factory.js";
import { ProcessSignals } from "../process/process-signals.js";
import { WindowsProcessApi } from "../process/windows-process-api.js";
import type { HeldTerminal } from "./held-terminal.js";

export class HeldTerminalEnder {
  private readonly platform: string;
  private readonly settings: ProcessSettings;
  private readonly clock: ProcessClock;
  private readonly diagnostics: Writable;
  private readonly ender: IProcessEnder;
  private readonly programs: Map<HeldTerminal, HeldProgram> = new Map();
  private lastId: number = 0;

  public constructor(platform: string, settings: ProcessSettings, clock: ProcessClock, diagnostics: Writable, ender: IProcessEnder) {
    this.platform = platform;
    this.settings = settings;
    this.clock = clock;
    this.diagnostics = diagnostics;
    this.ender = ender;
  }

  public static create(platform: string, settings: ProcessSettings, diagnostics: Writable): HeldTerminalEnder {
    const clock = ProcessClock.create(process.platform);
    return new HeldTerminalEnder(platform, settings, clock, diagnostics,
      ProcessEnderFactory.create(platform, PosixProcessApi.create(platform), WindowsProcessApi.create(), settings, clock));
  }

  public now(): number {
    return this.clock.now();
  }

  public follow(terminal: HeldTerminal, requested: number): void {
    if (terminal.processId <= 0 || !terminal.isRunning)
      return;
    const created = this.clock.now();
    this.ender.adopt(terminal.processId, false);
    const record = new ProcessRecord(++this.lastId, terminal.name.moduleId, terminal.processId, terminal.program, terminal.program, this.clock.boot, requested, created,
      created, this.clock.offset());
    const program = new HeldProgram(record, terminal.exited.then(() => this.clock.now()));
    this.programs.set(terminal, program);
    try {
      this.ender.claim(record);
    }
    catch (error) {
      this.write(record, inspect(error));
    }
    void program.exitTime.then(t => {
      if (!program.isEnding)
        program.left = this.leaveAsync(terminal, record, t);
    });
  }

  public async endAsync(terminals: readonly HeldTerminal[]): Promise<readonly HeldTerminal[]> {
    const unended: HeldTerminal[] = [];
    const running: RunningProcess[] = [];
    const exited: HeldProgram[] = [];
    for (const terminal of terminals) {
      const program = this.programs.get(terminal);
      if (Object.isUndefined(program)) {
        if (!this.killUnfollowed(terminal))
          unended.push(terminal);
      }
      else if (terminal.isRunning) {
        program.isEnding = true;
        running.push(new RunningProcess(program.record, terminal.started, program.exitTime, Resources.hangupSignal, () => this.beginEnd(terminal, program.record)));
      }
      else
        exited.push(program);
    }
    const [stillRunning] = await Promise.all([this.stopAsync(running, []), ...exited.map(t => this.endLeftAsync(t))]);
    for (const terminal of terminals) {
      const program = this.programs.get(terminal);
      if (terminal.isRunning && !Object.isUndefined(program) && stillRunning.includes(program.record)) {
        program.isEnding = false;
        unended.push(terminal);
      }
      else
        this.programs.delete(terminal);
    }
    return unended;
  }

  private killUnfollowed(terminal: HeldTerminal): boolean {
    try {
      terminal.kill(null);
      return true;
    }
    catch (error) {
      this.diagnostics.write(Resources.formatFailureLine(inspect(error)));
      return false;
    }
  }

  private async endLeftAsync(program: HeldProgram): Promise<void> {
    await program.exitTime;
    const left = await program.left;
    if (!Object.isNull(left))
      await this.stopAsync([], [left]);
  }

  private async leaveAsync(terminal: HeldTerminal, record: ProcessRecord, exited: number): Promise<KeptProgram | null> {
    try {
      const ended = await this.ender.endAfterExitAsync(record, terminal.isClean, exited);
      if (ended instanceof KeptProgram)
        return ended;
      this.report(ended);
    }
    catch (error) {
      this.write(record, inspect(error));
    }
    return null;
  }

  private beginEnd(terminal: HeldTerminal, record: ProcessRecord): void {
    try {
      terminal.resume();
      if (this.platform === Resources.windowsPlatform)
        terminal.kill(null);
    }
    catch (error) {
      this.write(record, inspect(error));
    }
  }

  private async stopAsync(running: readonly RunningProcess[], kept: readonly KeptProgram[]): Promise<readonly ProcessRecord[]> {
    if (running.length === 0 && kept.length === 0)
      return [];
    let unended = [...running, ...kept].map(t => t.record);
    try {
      const endings = await this.ender.stopAsync(running, kept);
      this.report(endings);
      unended = endings.filter(t => !Object.isUndefined(t.failure) || t.remaining.includes(t.record.processId)).map(t => t.record);
    }
    catch (error) {
      for (const record of unended)
        this.write(record, inspect(error));
    }
    await Promise.all(running.map(t => ProcessSignals.waitForAsync(t.exitTime, this.settings.endMilliseconds)));
    return unended;
  }

  private report(endings: readonly ProcessEnding[]): void {
    for (const ending of endings)
      for (const text of ProcessEndingText.list(ending, Resources.formatProcessesForced(ending.forced)))
        this.write(ending.record, text);
  }

  private write(record: ProcessRecord, text: string): void {
    this.diagnostics.write(Resources.formatProcessDiagnostic(record.moduleId, record.program, record.processId, text));
  }
}
