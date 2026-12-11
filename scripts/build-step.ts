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

  public constructor(deadline: BuildDeadline, report: (text: string) => void, platform: string = process.platform,
    startTimer: (stop: () => void, milliseconds: number | undefined) => () => void = BuildStep.startTimer) {
    this.deadline = deadline;
    this.report = report;
    this.platform = platform;
    this.startTimer = startTimer;
  }

  public async runAsync(commandArguments: readonly string[], cwd: string): Promise<number> {
    const minutes = this.deadline.minutes;
    if (minutes !== null && this.deadline.isPast())
      return this.outOfTime(minutes);
    const child = spawn(process.execPath, commandArguments, { cwd, stdio: Resources.buildStdio, detached: minutes !== null && !this.isWindows() });
    const closed = once(child, Resources.closeEvent);
    let stopped = false;
    const cancel = minutes === null ? BuildStep.noTimer : this.startTimer(() => {
      stopped = true;
      this.stopTree(child);
    }, this.deadline.remaining());
    const [code] = await closed.catch(() => [null]);
    cancel();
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

  private stopTree(child: ChildProcess): void {
    if (child.pid === undefined)
      return;
    if (this.isWindows())
      spawnSync(Resources.taskkillCommand, [...Resources.taskkillTreeArguments, String(child.pid)], { stdio: Resources.ignoreStdio, windowsHide: true });
    else
      BuildStep.signalGroup(child.pid);
  }

  private static startTimer(stop: () => void, milliseconds: number | undefined): () => void {
    const timer = setTimeout(stop, milliseconds);
    return () => clearTimeout(timer);
  }

  private static noTimer(): void {
    return;
  }

  private static signalGroup(groupId: number): void {
    try {
      process.kill(-groupId, Resources.buildStopSignal);
    }
    catch {
      return;
    }
  }
}
