/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";

import type { BuildDeadline } from "./build-deadline.ts";
import { Resources } from "./resources.ts";

export class BuildStep {
  private readonly deadline: BuildDeadline;
  private readonly report: (text: string) => void;
  private readonly platform: string;
  private readonly startTimer: (stop: () => void, milliseconds: number | undefined) => () => void;
  private readonly watchSignals: (forward: (signal: NodeJS.Signals) => void) => () => void;
  private signalled: NodeJS.Signals | null = null;

  public constructor(deadline: BuildDeadline, report: (text: string) => void, platform: string = process.platform,
    startTimer: (stop: () => void, milliseconds: number | undefined) => () => void = BuildStep.startTimer,
    watchSignals: (forward: (signal: NodeJS.Signals) => void) => () => void = BuildStep.watchSignals) {
    this.deadline = deadline;
    this.report = report;
    this.platform = platform;
    this.startTimer = startTimer;
    this.watchSignals = watchSignals;
  }

  public async runAsync(commandArguments: readonly string[], cwd: string): Promise<number> {
    const minutes = this.deadline.minutes;
    if (this.signalled !== null)
      return Resources.failedExitCode;
    if (minutes !== null && this.deadline.isPast())
      return this.outOfTime(minutes);
    const grouped = minutes !== null && !this.isWindows();
    const child = spawn(process.execPath, commandArguments, { cwd, stdio: Resources.buildStdio, detached: grouped });
    const closed = once(child, Resources.closeEvent);
    const unwatch = grouped ? this.watchSignals(signal => this.forward(child, signal)) : BuildStep.noTimer;
    let stopped = false;
    const cancel = minutes === null ? BuildStep.noTimer : this.startTimer(() => {
      stopped = true;
      this.stopTree(child);
    }, this.deadline.remaining());
    const [code] = await closed.catch(() => [null]);
    cancel();
    unwatch();
    if (this.signalled !== null) {
      this.report(Resources.formatBuildSignalled(this.signalled));
      return Resources.failedExitCode;
    }
    if (stopped && minutes !== null)
      return this.outOfTime(minutes);
    return Number.isInteger(code) ? Number(code) : Resources.failedExitCode;
  }

  private outOfTime(minutes: number): number {
    this.report(Resources.formatBuildOutOfTime(minutes));
    return Resources.failedExitCode;
  }

  private isWindows(): boolean {
    return this.platform === Resources.windowsPlatform;
  }

  private forward(child: ChildProcess, signal: NodeJS.Signals): void {
    this.signalled = signal;
    if (child.pid !== undefined)
      BuildStep.signalGroup(child.pid, signal);
  }

  private stopTree(child: ChildProcess): void {
    if (child.pid === undefined)
      return;
    if (this.isWindows())
      spawnSync(Resources.taskkillCommand, [...Resources.taskkillTreeArguments, String(child.pid)], { stdio: Resources.ignoreStdio, windowsHide: true });
    else
      BuildStep.signalGroup(child.pid, Resources.buildStopSignal);
  }

  private static startTimer(stop: () => void, milliseconds: number | undefined): () => void {
    const timer = setTimeout(stop, milliseconds);
    return () => clearTimeout(timer);
  }

  private static noTimer(): void {
    return;
  }

  private static watchSignals(forward: (signal: NodeJS.Signals) => void): () => void {
    for (const signal of Resources.buildForwardedSignals)
      process.on(signal, forward);
    return () => {
      for (const signal of Resources.buildForwardedSignals)
        process.off(signal, forward);
    };
  }

  private static signalGroup(groupId: number, signal: NodeJS.Signals): void {
    try {
      process.kill(-groupId, signal);
    }
    catch {
      return;
    }
  }
}
